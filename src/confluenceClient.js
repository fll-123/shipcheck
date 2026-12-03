/**
 * Confluence Cloud REST API access, via Forge `api.asUser()`.
 *
 * Only supported endpoints are used:
 * - GET  /wiki/rest/api/search?cql=...   (v1 search; v2 has no search endpoint)
 * - GET  /wiki/rest/api/space            (list spaces, for the publish target)
 * - POST /wiki/rest/api/content          (create a page, storage format)
 *
 * Every function degrades to a clearly-marked "unavailable" result instead of
 * throwing, so a site without Confluence (or without permission) still gets a
 * working Jira assessment — the docs signal simply reports "unknown".
 */
import api, { route } from '@forge/api';

async function confluenceGet(routeObj) {
  const response = await api.asUser().requestConfluence(routeObj, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Confluence request failed: ${response.status} ${response.statusText} ${body}`.trim());
  }
  return response.json();
}

/**
 * Search Confluence pages whose text mentions the version name.
 * @returns {{status: 'found'|'missing'|'unknown', pages: Array}}
 */
export async function findDocsForVersion(versionName) {
  try {
    const cql = `type=page AND text ~ "${versionName.replace(/"/g, '\\"')}"`;
    const data = await confluenceGet(
      route`/wiki/rest/api/search?cql=${cql}&limit=5`,
    );
    const pages = (data.results || []).map((r) => ({
      title: r.content?.title || '(untitled)',
      url: r.content?._links?.webui || '',
      lastModified: r.lastModified || r.content?.version?.when || '',
    }));
    return { status: pages.length > 0 ? 'found' : 'missing', pages };
  } catch (err) {
    console.log(`ShipCheck docs check unavailable: ${err.message}`);
    return { status: 'unknown', pages: [] };
  }
}

export async function listSpaces() {
  try {
    const data = await confluenceGet(route`/wiki/rest/api/space?limit=50`);
    return (data.results || []).map((s) => ({ key: s.key, name: s.name }));
  } catch (err) {
    console.log(`ShipCheck space list unavailable: ${err.message}`);
    return [];
  }
}

/**
 * Create a Confluence page holding the release summary.
 * @returns {{pageId: string, url: string}}
 */
export async function createSummaryPage({ spaceKey, title, storageHtml }) {
  const response = await api.asUser().requestConfluence(route`/wiki/rest/api/content`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'page',
      title,
      space: { key: spaceKey },
      body: { storage: { value: storageHtml, representation: 'storage' } },
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Could not create the Confluence page: ${response.status} ${response.statusText} ${body}`.trim(),
    );
  }
  const page = await response.json();
  return { pageId: page.id, url: page._links?.webui || '' };
}
