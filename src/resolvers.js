/**
 * UI Kit resolver — backend for the ShipCheck project page.
 * Every handler is a thin wrapper: validate input, call the shared
 * assessment / Confluence helpers, return JSON-safe data.
 */
import Resolver from '@forge/resolver';
import { runAssessment } from './assessment.js';
import { listVersions } from './jiraClient.js';
import { listSpaces, createSummaryPage } from './confluenceClient.js';
import { buildTextSummary, buildConfluenceStorage } from './summary.js';

const resolver = new Resolver();

resolver.define('getVersions', async (req) => {
  console.log('ShipCheck getVersions invoked', JSON.stringify(req.payload || {}));
  const { projectKey } = req.payload || {};
  if (!projectKey) throw new Error('Select a project first.');
  return listVersions(String(projectKey));
});

resolver.define('getAssessment', async (req) => {
  console.log('ShipCheck getAssessment invoked', JSON.stringify(req.payload || {}));
  const { projectKey, versionName } = req.payload || {};
  return runAssessment({ projectKey, versionName });
});

resolver.define('generateSummary', async (req) => {
  const { projectKey, versionName } = req.payload || {};
  const assessment = await runAssessment({ projectKey, versionName });
  return { assessment, text: buildTextSummary(assessment) };
});

resolver.define('getSpaces', async () => {
  return listSpaces();
});

resolver.define('publishSummary', async (req) => {
  const { projectKey, versionName, spaceKey } = req.payload || {};
  if (!spaceKey) throw new Error('Choose a Confluence space first.');
  const assessment = await runAssessment({ projectKey, versionName });
  const title = `ShipCheck release summary — ${assessment.projectKey} ${assessment.versionName}`;
  const page = await createSummaryPage({
    spaceKey: String(spaceKey),
    title,
    storageHtml: buildConfluenceStorage(assessment),
  });
  return { ...page, title };
});

export const handler = resolver.getDefinitions();
