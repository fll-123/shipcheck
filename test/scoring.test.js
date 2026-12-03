/**
 * Unit tests for the deterministic core (scoring + summary).
 * Run with: npm run test:scoring   (plain Node, no Forge runtime, no network)
 *
 * The "now" clock is injected so stale-work tests are stable.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRelease, scoreBand } from '../src/scoring.js';
import { buildTextSummary, buildConfluenceStorage } from '../src/summary.js';

const NOW = Date.parse('2026-12-03T10:00:00.000Z');
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

function issue(overrides) {
  return {
    key: 'WEB-1',
    summary: 'Something',
    statusName: 'In Progress',
    statusCategory: 'In Progress',
    priorityName: 'Medium',
    labels: [],
    assigneeName: 'Ada',
    updated: daysAgo(1),
    ...overrides,
  };
}

test('perfect release scores 100 and reads "Ready to ship"', () => {
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '1.2.0',
    issues: [issue({ key: 'WEB-1', statusCategory: 'Done', statusName: 'Done' })],
    docs: { status: 'found', pages: [{ title: 'Release notes 1.2.0', url: '', lastModified: '' }] },
    nowMs: NOW,
  });
  assert.equal(a.score, 100);
  assert.equal(a.band, 'Ready to ship');
  assert.equal(a.completionRate, 100);
  assert.ok(a.signals.every((s) => s.deduction === 0));
});

test('blockers, stale, unassigned, review and missing docs all deduct', () => {
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '1.2.0',
    issues: [
      issue({ key: 'WEB-1', statusCategory: 'Done', statusName: 'Done' }),
      // open blocker, stale (20d), unassigned
      issue({
        key: 'WEB-2',
        priorityName: 'Blocker',
        assigneeName: null,
        updated: daysAgo(20),
      }),
      // open, in review, fresh
      issue({ key: 'WEB-3', statusName: 'In Review', updated: daysAgo(1) }),
    ],
    docs: { status: 'missing', pages: [] },
    nowMs: NOW,
  });
  // completion 1/3 -> -(2/3*15) = -10; blocker -10; stale -3; unassigned -2; review -2; docs -10
  assert.equal(a.score, 100 - 10 - 10 - 3 - 2 - 2 - 10);
  assert.equal(a.band, 'Ship with caution');
  const byId = Object.fromEntries(a.signals.map((s) => [s.id, s.deduction]));
  assert.deepEqual(byId, {
    completion: 10,
    blockers: 10,
    stale: 3,
    unassigned: 2,
    review: 2,
    docs: 10,
  });
  assert.equal(a.blockers.length, 1);
  assert.equal(a.blockers[0].key, 'WEB-2');
});

test('deduction caps hold: many blockers cannot zero the score alone', () => {
  const issues = Array.from({ length: 10 }, (_, i) =>
    issue({ key: `WEB-${i + 1}`, priorityName: 'Blocker', updated: daysAgo(1) }),
  );
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '2.0.0',
    issues,
    docs: { status: 'found', pages: [{ title: 'Notes', url: '', lastModified: '' }] },
    nowMs: NOW,
  });
  const byId = Object.fromEntries(a.signals.map((s) => [s.id, s.deduction]));
  assert.equal(byId.blockers, 30); // capped, not 100
  assert.equal(byId.completion, 15); // 0% done
  assert.equal(a.score, 100 - 30 - 15);
});

test('docs "unknown" is not penalised', () => {
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '1.2.0',
    issues: [issue({ statusCategory: 'Done', statusName: 'Done' })],
    docs: { status: 'unknown', pages: [] },
    nowMs: NOW,
  });
  assert.equal(a.score, 100);
  assert.equal(a.signals.find((s) => s.id === 'docs').deduction, 0);
});

test('empty version: no issues, docs found -> 100 with a clear note', () => {
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '3.0.0',
    issues: [],
    docs: { status: 'found', pages: [{ title: 'Notes', url: '', lastModified: '' }] },
    nowMs: NOW,
  });
  assert.equal(a.score, 100);
  assert.match(a.signals.find((s) => s.id === 'completion').detail, /No issues/);
});

test('score bands', () => {
  assert.equal(scoreBand(100).label, 'Ready to ship');
  assert.equal(scoreBand(85).label, 'Ready to ship');
  assert.equal(scoreBand(84).label, 'Ship with caution');
  assert.equal(scoreBand(60).label, 'Ship with caution');
  assert.equal(scoreBand(59).label, 'Not ready');
  assert.equal(scoreBand(0).label, 'Not ready');
});

test('summary text contains the score, band and blocker keys', () => {
  const a = assessRelease({
    projectKey: 'WEB',
    versionName: '1.2.0',
    issues: [
      issue({ key: 'WEB-9', priorityName: 'Blocker', summary: 'Login is down' }),
      issue({ key: 'WEB-10', statusCategory: 'Done', statusName: 'Done' }),
    ],
    docs: { status: 'missing', pages: [] },
    nowMs: NOW,
  });
  const text = buildTextSummary(a);
  assert.match(text, /Confidence: \d+\/100/);
  assert.match(text, /WEB-9 — Login is down/);
  assert.match(text, /MISSING/);
  const html = buildConfluenceStorage(a);
  assert.match(html, /<h1>ShipCheck release summary/);
  assert.match(html, /WEB-9/);
  assert.doesNotMatch(html, /<script/);
});
