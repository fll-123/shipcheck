/**
 * ShipCheck assessment orchestration — the single entry point used by both
 * the project-page resolver and the Rovo actions, so the dashboard and the
 * agent can never disagree about a score.
 */
import { assessRelease } from './scoring.js';
import { listIssuesInVersion } from './jiraClient.js';
import { findDocsForVersion } from './confluenceClient.js';

function cleanProjectKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]+$/.test(key)) {
    throw new Error('Provide a valid Jira project key, for example "WEB".');
  }
  return key;
}

function cleanVersionName(value) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 100) {
    throw new Error('Provide a version name exactly as it appears in Jira, for example "1.2.0".');
  }
  return name;
}

/**
 * Full assessment: Jira issues + Confluence docs -> deterministic score.
 */
export async function runAssessment({ projectKey, versionName }) {
  const key = cleanProjectKey(projectKey);
  const version = cleanVersionName(versionName);
  const [issues, docs] = await Promise.all([
    listIssuesInVersion(key, version),
    findDocsForVersion(version),
  ]);
  return assessRelease({ projectKey: key, versionName: version, issues, docs });
}

/** Open blockers only (for the Rovo "what is blocking us?" action). */
export async function runBlockerList({ projectKey, versionName }) {
  const assessment = await runAssessment({ projectKey, versionName });
  return {
    projectKey: assessment.projectKey,
    versionName: assessment.versionName,
    blockerCount: assessment.blockers.length,
    blockers: assessment.blockers,
    score: assessment.score,
    band: assessment.band,
  };
}

/** Docs coverage only (for the Rovo "are the docs ready?" action). */
export async function runDocsCheck({ projectKey, versionName }) {
  const version = cleanVersionName(versionName);
  const docs = await findDocsForVersion(version);
  return {
    projectKey: cleanProjectKey(projectKey),
    versionName: version,
    docsStatus: docs.status,
    pages: docs.pages,
    deduction: docs.status === 'missing' ? 10 : 0,
  };
}
