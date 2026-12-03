/**
 * ShipCheck project page (UI Kit, @forge/react).
 *
 * What the user sees on the "ShipCheck" tab of a Jira project page:
 *   1. Version picker (defaults to the first unreleased version).
 *   2. Confidence score 0-100 with a progress bar and a Ready / Caution /
 *      Not-ready lozenge, plus the deduction breakdown per signal.
 *   3. Open blockers table.
 *   4. Release-docs coverage (Confluence search).
 *   5. One-click release summary, with an optional "Publish to Confluence".
 *
 * The page never computes a score itself — it calls the resolver, which runs
 * the same deterministic assessment the Rovo agent uses.
 */
import { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  CodeBlock,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

function optionValue(option) {
  if (!option) return '';
  return typeof option === 'object' ? option.value : option;
}

function App() {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key || '';

  const [versions, setVersions] = useState([]);
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [loadingAssessment, setLoadingAssessment] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [generating, setGenerating] = useState(false);
  const [spaces, setSpaces] = useState([]);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [publishState, setPublishState] = useState(null); // {ok, title, pageId} | {ok:false, message}
  const [publishing, setPublishing] = useState(false);

  async function loadVersions() {
    if (!projectKey) return;
    setLoadingVersions(true);
    setError('');
    try {
      const list = await invoke('getVersions', { projectKey });
      setVersions(list || []);
      const firstOpen = (list || []).find((v) => !v.released) || (list || [])[0];
      if (firstOpen) {
        setSelectedVersion({ label: firstOpen.name, value: firstOpen.name });
      }
    } catch (err) {
      setError(err.message || 'Could not load versions for this project.');
    } finally {
      setLoadingVersions(false);
    }
  }

  async function loadAssessment(versionName) {
    if (!projectKey || !versionName) return;
    setLoadingAssessment(true);
    setError('');
    setSummary('');
    setPublishState(null);
    try {
      const result = await invoke('getAssessment', { projectKey, versionName });
      setAssessment(result);
    } catch (err) {
      setError(err.message || 'Could not assess this version.');
      setAssessment(null);
    } finally {
      setLoadingAssessment(false);
    }
  }

  useEffect(() => {
    loadVersions();
  }, [projectKey]);

  useEffect(() => {
    if (selectedVersion) loadAssessment(selectedVersion.value);
  }, [selectedVersion]);

  async function onRefresh() {
    if (selectedVersion) await loadAssessment(selectedVersion.value);
  }

  async function onGenerateSummary() {
    if (!selectedVersion) return;
    setGenerating(true);
    setError('');
    try {
      const result = await invoke('generateSummary', {
        projectKey,
        versionName: selectedVersion.value,
      });
      setSummary(result.text || '');
      const spaceList = await invoke('getSpaces', {});
      setSpaces(spaceList || []);
    } catch (err) {
      setError(err.message || 'Could not generate the release summary.');
    } finally {
      setGenerating(false);
    }
  }

  async function onPublish() {
    if (!selectedVersion || !selectedSpace) return;
    setPublishing(true);
    setPublishState(null);
    try {
      const result = await invoke('publishSummary', {
        projectKey,
        versionName: selectedVersion.value,
        spaceKey: optionValue(selectedSpace),
      });
      setPublishState({ ok: true, title: result.title, pageId: result.pageId });
    } catch (err) {
      setPublishState({ ok: false, message: err.message || 'Publishing failed.' });
    } finally {
      setPublishing(false);
    }
  }

  const versionOptions = versions.map((v) => ({
    label: v.released ? `${v.name} (released)` : v.name,
    value: v.name,
  }));

  return (
    <Stack space="space.300">
      <Heading size="large">ShipCheck — release confidence</Heading>
      <Text>
        Project {projectKey || '…'} · Deterministic score from open blockers, stale work,
        unassigned work, review pile-up, completion, and release-doc coverage. No AI
        judgement — the same numbers the ShipCheck Copilot agent reports.
      </Text>

      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {loadingVersions ? (
        <Spinner size="medium" label="Loading versions" />
      ) : versions.length === 0 ? (
        <EmptyState
          header="No versions yet"
          description="Create a fix version in this project and assign issues to it, then ShipCheck can score its release readiness."
        />
      ) : (
        <Inline space="space.200" alignBlock="center">
          <Text weight="semibold">Version</Text>
          <Select
            options={versionOptions}
            value={selectedVersion}
            onChange={(option) => setSelectedVersion(option)}
            placeholder="Choose a version"
          />
          <Button appearance="default" onClick={onRefresh} isDisabled={loadingAssessment}>
            Refresh
          </Button>
        </Inline>
      )}

      {loadingAssessment && <Spinner size="medium" label="Assessing release readiness" />}

      {assessment && !loadingAssessment && (
        <Stack space="space.300">
          <Box backgroundColor="color.background.neutral" padding="space.300">
            <Stack space="space.200">
              <Inline space="space.200" alignBlock="center">
                <Heading size="medium">
                  {assessment.score}/100
                </Heading>
                <Lozenge appearance={assessment.bandAppearance}>{assessment.band}</Lozenge>
                <Text>
                  {assessment.done}/{assessment.total} issues done ({assessment.completionRate}%)
                </Text>
              </Inline>
              <ProgressBar value={assessment.score / 100} ariaLabel="Release confidence score" />
              <Text size="small" color="color.text.subtle">
                Assessed {assessment.assessedAt} · {assessment.versionName}
              </Text>
            </Stack>
          </Box>

          <Heading size="medium">What is holding the release back</Heading>
          <Stack space="space.100">
            {assessment.signals.map((signal) => (
              <Inline key={signal.id} space="space.200" alignBlock="center" spread>
                <Stack space="space.050">
                  <Text weight="semibold">{signal.label}</Text>
                  <Text size="small">{signal.detail}</Text>
                </Stack>
                <Badge appearance={signal.deduction > 0 ? 'important' : 'default'}>
                  {signal.deduction > 0 ? `-${signal.deduction}` : '0'}
                </Badge>
              </Inline>
            ))}
          </Stack>

          {assessment.docs.status === 'unknown' && (
            <SectionMessage appearance="information" title="Docs check unavailable">
              <Text>
                Confluence could not be reached from this site, so documentation was not
                scored. The rest of the assessment is unaffected.
              </Text>
            </SectionMessage>
          )}
          {assessment.docs.status === 'missing' && (
            <SectionMessage appearance="warning" title="Release documentation missing">
              <Text>
                No Confluence page mentions {assessment.versionName}. That costs 10 points —
                write the release notes or runbook before shipping.
              </Text>
            </SectionMessage>
          )}
          {assessment.docs.status === 'found' && (
            <Stack space="space.100">
              <Text weight="semibold">Release docs found in Confluence</Text>
              {assessment.docs.pages.map((page) => (
                <Text key={page.title}>• {page.title}</Text>
              ))}
            </Stack>
          )}

          <Heading size="medium">Open blockers ({assessment.blockers.length})</Heading>
          <DynamicTable
            caption={`Open blockers in ${assessment.versionName}`}
            head={{
              cells: [
                { key: 'key', content: 'Issue' },
                { key: 'summary', content: 'Summary' },
                { key: 'status', content: 'Status' },
                { key: 'assignee', content: 'Assignee' },
              ],
            }}
            rows={assessment.blockers.map((b) => ({
              key: b.key,
              cells: [
                { key: 'key', content: b.key },
                { key: 'summary', content: b.summary },
                { key: 'status', content: b.statusName },
                { key: 'assignee', content: b.assigneeName },
              ],
            }))}
            rowsPerPage={5}
            emptyView={
              <EmptyState
                header="No open blockers"
                description="Nothing with Blocker priority or a blocker label is still open in this version."
              />
            }
          />

          <Inline space="space.200">
            <Button appearance="primary" onClick={onGenerateSummary} isDisabled={generating}>
              {generating ? 'Generating…' : 'Generate release summary'}
            </Button>
          </Inline>

          {summary && (
            <Stack space="space.200">
              <Heading size="medium">Release summary</Heading>
              <CodeBlock text={summary} language="text" />
              {spaces.length > 0 && (
                <Inline space="space.200" alignBlock="center">
                  <Text weight="semibold">Publish to Confluence</Text>
                  <Select
                    options={spaces.map((s) => ({ label: s.name, value: s.key }))}
                    value={selectedSpace}
                    onChange={(option) => setSelectedSpace(option)}
                    placeholder="Choose a space"
                  />
                  <Button
                    appearance="default"
                    onClick={onPublish}
                    isDisabled={!selectedSpace || publishing}
                  >
                    {publishing ? 'Publishing…' : 'Publish page'}
                  </Button>
                </Inline>
              )}
              {publishState && publishState.ok && (
                <SectionMessage appearance="success" title="Published to Confluence">
                  <Text>
                    “{publishState.title}” created (page id {publishState.pageId}).
                  </Text>
                </SectionMessage>
              )}
              {publishState && !publishState.ok && (
                <SectionMessage appearance="error" title="Publishing failed">
                  <Text>{publishState.message}</Text>
                </SectionMessage>
              )}
            </Stack>
          )}
        </Stack>
      )}

      <Text size="small" color="color.text.subtle">
        Scoring weights: completion up to −15, open blockers −10 each (cap −30), stale
        work −3 each (cap −15), unassigned −2 each (cap −10), in review −2 each
        (cap −10), missing release docs −10. Live pull-request state is not scored:
        Atlassian exposes no supported API for it (dev-status is internal-only).
      </Text>
    </Stack>
  );
}

ForgeReconciler.render(<App />);
