/**
 * Jira Cloud REST API v3 access, via Forge `api.asUser()`.
 *
 * Only supported endpoints are used:
 * - GET  /rest/api/3/project/{key}/versions        (fix versions)
 * - POST /rest/api/3/search/jql                    (enhanced JQL search)
 *
 * The legacy GET /rest/api/3/search endpoint was removed from Jira Cloud;
 * the enhanced search needs an explicit `fields` list (it defaults to `id`
 * only) and paginates with `nextPageToken` (no startAt, no total).
 *
 * A hard cap (MAX_ISSUES) bounds how much data one assessment can pull, so a
 * huge version cannot blow the Forge function timeout or the free compute
 * allowance.
 */
import api, { route } from '@forge/api';

export const MAX_ISSUES = 500;
const PAGE_SIZE = 100;

const FIELDS = [
  'summary',
  'status',
  'priority',
  'labels',
  'assignee',
  'updated',
  'fixVersions',
  'issuetype',
];

async function jiraJson(routeObj, options = {}) {
  const response = await api.asUser().requestJira(routeObj, {
    headers: { Accept: 'application/json' },
    ...options,
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Jira request failed: ${response.status} ${response.statusText} ${body}`.trim());
  }
  return response.json();
}

async function jiraPostJson(routeObj, body) {
  const response = await api.asUser().requestJira(routeObj, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Jira request failed: ${response.status} ${response.statusText} ${text}`.trim());
  }
  return response.json();
}

export async function listVersions(projectKey) {
  const versions = await jiraJson(route`/rest/api/3/project/${projectKey}/versions`);
  return (Array.isArray(versions) ? versions : [])
    .map((v) => ({
      id: v.id,
      name: v.name,
      released: Boolean(v.released),
      releaseDate: v.releaseDate || null,
    }))
    .sort((a, b) => {
      // Unreleased first, then by name.
      if (a.released !== b.released) return a.released ? 1 : -1;
      return String(a.name).localeCompare(String(b.name));
    });
}

/**
 * Fetch every issue carrying the given fix version (paged, capped).
 * Returns issues in the normalised shape the scorer consumes.
 */
export async function listIssuesInVersion(projectKey, versionName) {
  const jql = `project = "${projectKey.replace(/"/g, '\\"')}" AND fixVersion = "${versionName.replace(/"/g, '\\"')}" ORDER BY updated DESC`;
  const issues = [];
  let nextPageToken;
  do {
    const body = { jql, fields: FIELDS, maxResults: PAGE_SIZE };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const page = await jiraPostJson(route`/rest/api/3/search/jql`, body);
    for (const issue of page.issues || []) {
      issues.push(normaliseIssue(issue));
      if (issues.length >= MAX_ISSUES) return issues;
    }
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return issues;
}

export function normaliseIssue(issue) {
  const f = issue.fields || {};
  return {
    key: issue.key,
    summary: f.summary || '',
    statusName: f.status?.name || '',
    statusCategory: f.status?.statusCategory?.name || '',
    priorityName: f.priority?.name || '',
    labels: Array.isArray(f.labels) ? f.labels : [],
    assigneeName: f.assignee?.displayName || null,
    updated: f.updated || '',
  };
}
