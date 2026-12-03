/**
 * ShipCheck scoring — deterministic, no LLM, no network, no Forge imports.
 *
 * The model is deliberately transparent: start at 100, subtract points for
 * six signals that are all computed from supported Jira / Confluence APIs.
 * Every deduction is capped so one bad signal can never zero the score alone.
 *
 * Signals (weights are public so a team can argue with them):
 *   1. completion    — share of version issues Done.        deduction 0..15
 *   2. open blockers — Blocker priority OR "blocker" label, not Done.
 *                                                          deduction 0..30
 *   3. stale work    — open issues untouched for >14 days.  deduction 0..15
 *   4. unassigned    — open issues with no assignee.         deduction 0..10
 *   5. review pile   — open issues sitting in a *review* status.
 *                                                          deduction 0..10
 *   6. missing docs  — no Confluence page mentions the version.
 *                                                          deduction 0 or 10
 *
 * Deliberately NOT scored: live Bitbucket/GitHub PR state. Atlassian exposes
 * no supported API for it — `/rest/dev-status/...` is an internal, unsupported
 * endpoint (see JRACLOUD-92947) that does not work with Forge/OAuth tokens.
 * The "review pile" signal is the supported proxy: work that reached a review
 * status but is still open.
 */

// ---------------------------------------------------------------------------
// Tunables (documented; change them here and the UI + agent follow along)
// ---------------------------------------------------------------------------
export const WEIGHTS = {
  completionMax: 15, // points lost when 0% of the version is done
  blockerEach: 10,
  blockerCap: 30,
  staleEach: 3,
  staleCap: 15,
  staleDays: 14,
  unassignedEach: 2,
  unassignedCap: 10,
  reviewEach: 2,
  reviewCap: 10,
  missingDocs: 10,
};

export const BANDS = [
  { min: 85, label: 'Ready to ship', lozenge: 'success' },
  { min: 60, label: 'Ship with caution', lozenge: 'warning' },
  { min: 0, label: 'Not ready', lozenge: 'danger' },
];

export function scoreBand(score) {
  for (const band of BANDS) {
    if (score >= band.min) return band;
  }
  return BANDS[BANDS.length - 1];
}

// ---------------------------------------------------------------------------
// Issue normalisation. The Jira client maps raw API issues into this shape;
// the scorer only ever sees this shape, which keeps it unit-testable.
// ---------------------------------------------------------------------------
/**
 * @typedef {Object} ScoredIssue
 * @property {string} key            e.g. "WEB-123"
 * @property {string} summary
 * @property {string} statusName     e.g. "In Progress"
 * @property {string} statusCategory "To Do" | "In Progress" | "Done"
 * @property {string} priorityName   e.g. "Blocker", "High", "Medium"
 * @property {string[]} labels
 * @property {string|null} assigneeName
 * @property {string} updated        ISO date string
 */

/**
 * @typedef {Object} DocsSignal
 * @property {'found'|'missing'|'unknown'} status
 *   'found'   — at least one Confluence page mentions the version
 *   'missing' — search ran and found nothing
 *   'unknown' — Confluence is not installed / search failed; do not penalise
 * @property {Array<{title: string, url: string, lastModified: string}>} pages
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function isDone(issue) {
  return issue.statusCategory === 'Done';
}

function isBlocker(issue) {
  if (isDone(issue)) return false;
  if ((issue.priorityName || '').toLowerCase() === 'blocker') return true;
  return (issue.labels || []).some((l) => String(l).toLowerCase() === 'blocker');
}

function isStale(issue, nowMs) {
  if (isDone(issue)) return false;
  const updatedMs = Date.parse(issue.updated || '');
  if (Number.isNaN(updatedMs)) return false;
  return nowMs - updatedMs > WEIGHTS.staleDays * DAY_MS;
}

function isInReview(issue) {
  if (isDone(issue)) return false;
  return (issue.statusName || '').toLowerCase().includes('review');
}

/**
 * Score one version.
 *
 * @param {Object} input
 * @param {string} input.projectKey
 * @param {string} input.versionName
 * @param {ScoredIssue[]} input.issues  — all issues with this fixVersion
 * @param {DocsSignal} input.docs
 * @param {number} [input.nowMs]         — injectable clock for tests
 * @returns {Object} full assessment (JSON-safe, returned to UI and to Rovo)
 */
export function assessRelease({ projectKey, versionName, issues, docs, nowMs = Date.now() }) {
  const all = Array.isArray(issues) ? issues : [];
  const total = all.length;
  const done = all.filter(isDone).length;
  const open = all.filter((i) => !isDone(i));

  const blockers = all.filter(isBlocker);
  const stale = all.filter((i) => isStale(i, nowMs));
  const unassigned = open.filter((i) => !i.assigneeName);
  const inReview = all.filter(isInReview);

  const completionRate = total === 0 ? 1 : done / total;
  const completionDeduction = Math.round((1 - completionRate) * WEIGHTS.completionMax);
  const blockerDeduction = Math.min(blockers.length * WEIGHTS.blockerEach, WEIGHTS.blockerCap);
  const staleDeduction = Math.min(stale.length * WEIGHTS.staleEach, WEIGHTS.staleCap);
  const unassignedDeduction = Math.min(
    unassigned.length * WEIGHTS.unassignedEach,
    WEIGHTS.unassignedCap,
  );
  const reviewDeduction = Math.min(inReview.length * WEIGHTS.reviewEach, WEIGHTS.reviewCap);
  const docsDeduction = docs && docs.status === 'missing' ? WEIGHTS.missingDocs : 0;

  const signals = [
    {
      id: 'completion',
      label: 'Completion',
      detail:
        total === 0
          ? 'No issues carry this fix version.'
          : `${done} of ${total} issues done (${Math.round(completionRate * 100)}%).`,
      count: total === 0 ? 0 : total - done,
      deduction: completionDeduction,
      items: [],
    },
    {
      id: 'blockers',
      label: 'Open blockers',
      detail:
        blockers.length === 0
          ? 'No open Blocker-priority or "blocker"-labelled issues.'
          : `${blockers.length} open blocker${blockers.length === 1 ? '' : 's'} (Blocker priority or "blocker" label).`,
      count: blockers.length,
      deduction: blockerDeduction,
      items: blockers.slice(0, 10).map((i) => pick(i)),
    },
    {
      id: 'stale',
      label: `Stale open work (>${WEIGHTS.staleDays}d untouched)`,
      detail:
        stale.length === 0
          ? `Nothing open has been untouched for over ${WEIGHTS.staleDays} days.`
          : `${stale.length} open issue${stale.length === 1 ? '' : 's'} untouched for over ${WEIGHTS.staleDays} days.`,
      count: stale.length,
      deduction: staleDeduction,
      items: stale.slice(0, 10).map((i) => pick(i)),
    },
    {
      id: 'unassigned',
      label: 'Unassigned open work',
      detail:
        unassigned.length === 0
          ? 'Every open issue has an assignee.'
          : `${unassigned.length} open issue${unassigned.length === 1 ? '' : 's'} with no assignee.`,
      count: unassigned.length,
      deduction: unassignedDeduction,
      items: unassigned.slice(0, 10).map((i) => pick(i)),
    },
    {
      id: 'review',
      label: 'Sitting in review',
      detail:
        inReview.length === 0
          ? 'Nothing is waiting in a review status.'
          : `${inReview.length} issue${inReview.length === 1 ? '' : 's'} open in a review status.`,
      count: inReview.length,
      deduction: reviewDeduction,
      items: inReview.slice(0, 10).map((i) => pick(i)),
    },
    {
      id: 'docs',
      label: 'Release documentation',
      detail:
        !docs || docs.status === 'unknown'
          ? 'Confluence check unavailable — docs were not scored.'
          : docs.status === 'found'
            ? `${docs.pages.length} Confluence page${docs.pages.length === 1 ? '' : 's'} mention${docs.pages.length === 1 ? 's' : ''} this version.`
            : 'No Confluence page mentions this version.',
      count: docs && docs.status === 'missing' ? 1 : 0,
      deduction: docsDeduction,
      items: [],
    },
  ];

  const totalDeduction = signals.reduce((sum, s) => sum + s.deduction, 0);
  const score = Math.max(0, 100 - totalDeduction);
  const band = scoreBand(score);

  return {
    projectKey,
    versionName,
    score,
    band: band.label,
    bandAppearance: band.lozenge,
    total,
    done,
    open: open.length,
    completionRate: Math.round(completionRate * 100),
    signals,
    blockers: blockers.map((i) => pick(i)),
    docs: docs || { status: 'unknown', pages: [] },
    assessedAt: new Date(nowMs).toISOString(),
  };
}

function pick(issue) {
  return {
    key: issue.key,
    summary: issue.summary,
    statusName: issue.statusName,
    assigneeName: issue.assigneeName || 'Unassigned',
    updated: issue.updated,
  };
}
