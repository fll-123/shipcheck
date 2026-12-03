/**
 * Rovo action handlers — direct named exports (no Resolver class; that
 * pattern is for UI modules only).
 *
 * Handler input shape: Forge passes the action's declared inputs as the first
 * argument. Older examples show `request.payload.arguments`; the normaliser
 * below accepts the direct shape, the `{ payload }` wrapper, and the legacy
 * `{ payload: { arguments } }` shape, so the action keeps working if the
 * platform's calling convention differs between environments.
 *
 * All three actions are read-only (actionVerb GET) and deterministic — they
 * return the same numbers the project-page dashboard shows.
 */
import { runAssessment, runBlockerList, runDocsCheck } from './assessment.js';
import { buildTextSummary } from './summary.js';

function extractArgs(input) {
  if (!input || typeof input !== 'object') return {};
  if (typeof input.projectKey === 'string' || typeof input.versionName === 'string') {
    return input;
  }
  if (input.payload && typeof input.payload === 'object') {
    const inner = input.payload.arguments || input.payload;
    if (inner && typeof inner === 'object') return inner;
  }
  return {};
}

function toErrorResult(err) {
  return { error: err && err.message ? err.message : 'ShipCheck could not complete this request.' };
}

export async function getReleaseConfidence(input) {
  try {
    const assessment = await runAssessment(extractArgs(input));
    return {
      projectKey: assessment.projectKey,
      versionName: assessment.versionName,
      score: assessment.score,
      band: assessment.band,
      completion: `${assessment.done}/${assessment.total} issues done (${assessment.completionRate}%)`,
      deductions: assessment.signals
        .filter((s) => s.deduction > 0)
        .map((s) => ({ signal: s.label, pointsLost: s.deduction, detail: s.detail })),
      summary: buildTextSummary(assessment),
    };
  } catch (err) {
    return toErrorResult(err);
  }
}

export async function listReleaseBlockers(input) {
  try {
    return await runBlockerList(extractArgs(input));
  } catch (err) {
    return toErrorResult(err);
  }
}

export async function checkReleaseDocs(input) {
  try {
    return await runDocsCheck(extractArgs(input));
  } catch (err) {
    return toErrorResult(err);
  }
}
