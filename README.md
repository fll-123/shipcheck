# ShipCheck — Jira release-confidence dashboard + Rovo agent

**Codegeist 2026** · Category: **Apps for Software Teams** · Also entered for the
**Best Agents** bonus prize (Rovo agent) and the **Best app with Atlassian MCP**
bonus prize (`rovo:mcp` — the same three read-only actions as MCP tools).

ShipCheck answers one question for software teams: **"Can we ship this
version?"** It reads a Jira project's fix version, checks six release-readiness
signals, and computes a transparent **confidence score (0–100)** — shown on a
Jira project-page tab, and available in chat through a Rovo agent that uses
the exact same numbers.

> **Cost: $0 by design.** No Forge LLM, no paid service, no external egress,
> no stored data. See [Why this costs nothing](#why-this-costs-nothing).

## What it does

### 1. Project-page dashboard (`jira:projectPage`, UI Kit)

Open any Jira project → **ShipCheck** tab:

- **Version picker** — defaults to the first unreleased fix version.
- **Confidence score** — big number + progress bar + lozenge:
  `≥85 Ready to ship` · `60–84 Ship with caution` · `<60 Not ready`.
- **Deduction breakdown** — every signal with its point loss and the issues
  behind it, so the score is explainable, not a black box.
- **Open blockers table** — Blocker-priority / `"blocker"`-labelled issues still
  open, with status and assignee.
- **Release-docs coverage** — Confluence pages mentioning the version (or a
  warning when none exist).
- **Generate release summary** — one click builds a deterministic summary
  (score, top deductions, blockers, docs) and shows it in-app; **Publish to
  Confluence** creates the summary as a page in a space you choose.

### 2. Rovo agent — "ShipCheck Copilot" (`rovo:agent` + 3 `action`s)

Chat in Jira/Confluence, e.g. *"Can we ship version 1.2.0?"* The agent calls
three read-only, deterministic actions — it never invents a number:

| Action | What it returns |
|---|---|
| `get-release-confidence` | Score + band + every deduction + full text summary |
| `list-release-blockers` | Open blockers (key, summary, assignee, last update) |
| `check-release-docs` | Confluence pages mentioning the version |

The agent prompt instructs it to say "unknown" when a signal is unavailable
instead of guessing, and to keep answers short and structured.

### 3. MCP server — the same three actions, from any MCP client (`rovo:mcp`)

The `rovo:mcp` module exposes the exact same three read-only actions as MCP
tools, so an external AI client (Claude Desktop, Cursor, any MCP-compatible
client) or a custom agent in Rovo Studio can ask the same "can we ship it?"
questions without opening Jira:

| Tool | What it returns |
|---|---|
| `get-release-confidence` | Score + band + every deduction + full text summary |
| `list-release-blockers` | Open blockers (key, summary, assignee, last update) |
| `check-release-docs` | Confluence pages mentioning the version |

- **No new code, no new scopes, no new cost.** The tools are the actions
  already declared under `action:`; the module is a few lines in
  `manifest.yml`. Tool invocations are ordinary Forge function calls inside
  the free compute allowance.
- **Read-only by construction.** All three tools are `actionVerb: GET` and
  the handlers only read Jira/Confluence. No write tool is exposed over MCP.
- **Endpoint.** Each install exposes its tools at
  `https://mcp.atlassian.com/forge/<appId>` (`<appId>` is the UUID part of
  `app.id`). Add that URL as a remote MCP server in the client; connecting
  opens an OAuth 2.1 consent screen (read + search scopes only).
- **Exposure is opt-in per install (admin).** External MCP access is disabled
  by default: an admin must enable it in Atlassian Administration → Apps →
  Sites → *site* → Connected apps → ShipCheck → turn on the tools. Judges
  need this step to try the MCP tools from an external client.
- **Dev vs production names.** Tool names from a development deployment carry
  a `_development` suffix; production names are unsuffixed.
- **`app.rovo` metadata** (`tag: shipchk`, description, keywords) is declared
  in `manifest.yml` — required from 2027-01-05 for apps defining `rovo:mcp`,
  so deployments after that date are not blocked.

## The scoring model (deterministic, public)

Start at 100, subtract:

| Signal | Rule | Deduction |
|---|---|---|
| Completion | Share of version issues Done | 0–15 (scaled) |
| Open blockers | Blocker priority OR `blocker` label, not Done | −10 each, cap −30 |
| Stale open work | Open, untouched > 14 days | −3 each, cap −15 |
| Unassigned open work | Open, no assignee | −2 each, cap −10 |
| Sitting in review | Open, in a `*review*` status | −2 each, cap −10 |
| Missing release docs | No Confluence page mentions the version | −10 or 0 |

Caps mean no single signal can zero the score. All weights live in
`src/scoring.js` (`WEIGHTS`) — change them there and the UI and agent follow.

**Deliberately not scored: live Bitbucket/GitHub PR state.** Atlassian
exposes no supported API for it: `/rest/dev-status/...` is an internal,
unsupported endpoint (see JRACLOUD-92947) that does not work with Forge/OAuth
tokens. The "sitting in review" signal is the supported proxy. If Atlassian
ships a supported PR API, the scorer has a documented place to add it.

## Why this costs nothing

Verified against the official Forge pricing page
(`developer.atlassian.com/platform/forge/forge-platform-pricing/`, read
2026-12-03):

- **Forge LLM: 0 free credits — so we do not use it.** No `llm` module, no
  `@forge/llm` calls anywhere. Every "intelligence" in ShipCheck is rules +
  aggregation in `src/scoring.js`.
- **Rovo agent AI cost is paid by the installing site**, from its pooled Rovo
  credits — not by the developer. The developer only pays Forge compute for
  action invocations, inside the free monthly allowance (200,000 GB-seconds).
  Our actions are tiny read-only functions (a few JQL searches); judging
  traffic is nowhere near the allowance.
- **No other billable usage**: the app keeps no persistent state (no KVS/SQL/
  object store), makes no external network calls (no egress), and writes logs
  only on errors.
- **MCP adds no billable usage**: the `rovo:mcp` tools are the same three
  Forge functions the Rovo agent already calls; external exposure is an admin
  toggle, not a paid feature. The calling client's own AI cost is theirs.
- **No paid third-party services** anywhere in the dependency tree
  (`@forge/api`, `@forge/react`, `@forge/resolver`, `@forge/bridge` only).

### ⚠️ One open billing question — read before registering

The same pricing FAQ says: *"Once pricing takes effect, you'll need to
provide billing details to continue using Forge… ensure you add a payment
method."* Billing started 1 January 2026. In practice the developer console
may ask for a payment method at registration **even if usage stays inside the
free allowance**. That is the one place the "no card" constraint could bite.
If the console demands a card, stop and decide with the account owner whether
to proceed — do not enter card details without an explicit decision.

## Teamwork Graph: evaluated, not added (honest call)

The "Best apps with Teamwork Graph integration" bonus ($1,500 × 6) was
evaluated against the official docs
(`developer.atlassian.com/platform/forge/call-the-teamwork-graph-api/`,
`.../teamwork-graph/curated-queries/`, read 2026-12-03) and **not pursued**,
for three concrete reasons:

1. **The feature that would fit ShipCheck — cross-project dependencies
   ("this version is blocked by work in another project") — cannot be built
   with the supported API.** The curated-query catalogue has no
   issue-to-issue dependency traversal (no "blocks" hop). Custom Cypher must
   be registered as a persisted query through the TWG Labs Query Builder
   against the Forge app ("raw `cypherQuery` is unavailable to new apps"),
   which needs a live site and contributor access — and the returned
   `queryKey` could not be obtained or validated without the Atlassian
   account. Shipping an untestable query that silently returns nothing was
   worse than not claiming the bonus.
2. **What the curated queries *can* return needs graph data a fresh demo
   site does not have.** Linked pull requests / deployments
   (`jiraWorkItemLinkedExternalPullRequests`,
   `jiraWorkItemLinkedExternalDeployments`), goals, and team membership all
   require Bitbucket links, goals, or teams to exist on the site; the demo
   data (one Jira project + one Confluence page) populates none of them, so
   the panels would film empty.
3. **The remaining value overlaps the competitor angle.** Linked-PR evidence
   is what the Bitbucket-PR-heavy entries already do; ShipCheck's edge is
   the release-confidence score, and a thin PR panel would dilute it.
   (Writing data *into* the graph via a `graph:connector` was also rejected:
   that module ingests *external* data; Jira issues and Confluence pages are
   already native graph objects, so there is nothing to ingest.)

The MCP bonus was chosen instead: same verified code, no new data
dependencies, demonstrable with the existing demo data.

## Architecture

```
manifest.yml                  jira:projectPage + rovo:agent + rovo:mcp + 3 actions + 4 functions
src/
  scoring.js                  pure deterministic scorer (no Forge imports)
  summary.js                  deterministic release-summary text + Confluence HTML
  jiraClient.js               Jira REST v3: versions, POST /search/jql (paged, capped at 500)
  confluenceClient.js         Confluence REST: CQL search, list spaces, create page
  assessment.js               single entry point: Jira + Confluence -> assessRelease()
  resolvers.js                UI Kit resolver (getVersions, getAssessment, ...)
  actions.js                  Rovo action handlers (direct named exports)
  frontend/index.jsx          UI Kit dashboard (project key from useProductContext)
test/scoring.test.js          7 unit tests for the scorer + summary (plain Node)
```

The dashboard and the Rovo agent both call `runAssessment()` — the two
surfaces can never disagree about a score.

## Local checks already done (no account needed)

```bash
npm install            # @forge/api 8.5.1, @forge/react 12.6.0, @forge/resolver 2.0.2, @forge/bridge 7.4.0
npm run test:scoring   # 7/7 pass — scoring + summary, no network, no Forge runtime
node --check src/*.js  # all backend files parse
npx esbuild src/frontend/index.jsx --loader:.jsx=jsx --outfile=/dev/null  # JSX parses
```

Manifest cross-checks were verified with a script (YAML parses; all 4
function handlers resolve to real exports; agent actions ⊆ declared actions;
all actions GET; agent name 17 chars ≤ 30; project-page resolver + resource
valid; every frontend `invoke()` has a matching resolver definition).

**Not yet possible without an Atlassian account:** `forge lint`, `forge
deploy`, `forge install`, and any live test against a real Jira site. The
installed CLI (16.0.0) refuses `forge lint` until logged in.

## Deploy & test (needs the Atlassian account — not done here)

Prerequisites: Node 22+, Forge CLI (`npm install -g @forge/cli`), a free
Atlassian account + developer site. Use a **demo site** for Rovo testing
(`forge site provision` provisions a 90-day demo site with Enterprise
Jira/Confluence and Rovo credits) so the agent can be tried without touching
a production site.

```bash
cd shipcheck
forge login                       # or FORGE_EMAIL / FORGE_API_TOKEN
forge register                    # replaces the placeholder app.id in manifest.yml
forge deploy                      # deploy to development
forge install --demo-site         # install on the demo site (or: forge install, pick site)
forge tunnel                      # optional: live-reload UI while iterating
```

### Demo data (5 minutes, makes the video)

1. In the demo Jira site, create a project, e.g. key `WEB`.
2. Create a fix version `1.2.0`.
3. Create ~8 issues with fixVersion `1.2.0`:
   - 5 Done (various types);
   - 1 open, priority **Blocker**, unassigned, untouched (set its Updated date
     back by editing nothing for 14 days — or just leave it; staleness is
     date-based, so for the video use a Blocker + unassigned + in-review mix);
   - 1 open, status **In Review**;
   - 1 open, no assignee.
4. In Confluence, create a page titled `Release notes 1.2.0` (or create none
   to demo the "missing docs −10" warning).
5. Open the project → ShipCheck tab → pick `1.2.0` → score, blockers, docs,
   then **Generate release summary** → **Publish to Confluence**.

Expected result on that data: blockers −10, unassigned −2/−4, review −2,
completion −~6, docs 0 or −10 → a mid-60s–70s "Ship with caution" score —
a good demo because every panel has something to show.

## Submitting to Codegeist 2026 (Devpost)

Deadline: **2026-12-22 12:00 PT**. Still needed at submission time:

1. **Installation link** — in the developer console, generate the install link
   for the production environment after `forge deploy -e production` and
   `forge install` on a test site; paste it into the Devpost submission.
   (Confirm the exact console location when you are in it; the CLI-side
   commands above are the verified part.)
2. **Public YouTube demo video, ≤ 5 minutes** — script in `DEMO.md`.
3. **Public GitHub repo** with this code (README + `manifest.yml` at root).
4. Devpost write-up: problem → score model → dashboard + agent → $0 cost note.
5. **MCP bonus write-up** — in the Devpost form, claim "Best app with
   Atlassian MCP" and note the endpoint
   `https://mcp.atlassian.com/forge/<appId>` plus the admin step to enable
   external tool exposure (Atlassian Administration → Apps → Sites → site →
   Connected apps → ShipCheck). The demo video shows the MCP beat (DEMO.md).

## Known limitations (honest list)

- Live PR review state is not scored (no supported API; see scoring table).
- `forge lint` / deploy / live testing still need the Atlassian account.
- The placeholder `app.id` in `manifest.yml` must be replaced by
  `forge register` before deploying.
- The Confluence docs check reports "unknown" (not scored) when Confluence
  is not installed on the site — by design, not a bug.
- JQL search is capped at 500 issues per assessment to bound compute/time.
- The Forge billing-details question above (see "Why this costs nothing").
```

## File map

| Path | What it is |
|---|---|
| `manifest.yml` | Modules, Rovo agent + prompt, actions, functions, scopes |
| `package.json` | `@forge/*` deps (installed versions recorded) |
| `src/scoring.js` | Deterministic scorer + weights + bands |
| `src/summary.js` | Release-summary text + Confluence storage HTML |
| `src/jiraClient.js` | Jira REST v3 client |
| `src/confluenceClient.js` | Confluence REST client |
| `src/assessment.js` | Shared assessment entry point |
| `src/resolvers.js` | UI Kit resolver |
| `src/actions.js` | Rovo action handlers |
| `src/frontend/index.jsx` | Project-page dashboard |
| `test/scoring.test.js` | 7 unit tests |
| `static/shipcheck-icon.svg` | App icon (repo/Devpost use; not referenced in manifest) |
| `DEMO.md` | 5-minute demo video script |

## Privacy

ShipCheck runs entirely inside the installing Atlassian site. It reads Jira
issue and version data (and Confluence pages, when Confluence is installed)
through Atlassian's own APIs to compute a release-readiness score, and it
stores nothing: no database, no external service calls, no cookies, no
analytics, no tracking. No personal data leaves the Atlassian site. The app's
source code is public in this repository.

Vendor: Lulu Studio. Support contact: 1877126836@qq.com.
