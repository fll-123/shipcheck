# ShipCheck — demo video script (≤ 5 minutes, public YouTube)

Target: under 5:00. Record the screen + voiceover. Use the demo data from
README ("Deploy & test" → "Demo data"): project `WEB`, version `1.2.0`,
8 issues (5 Done, 1 open Blocker unassigned, 1 In Review, 1 open unassigned),
and a Confluence page "Release notes 1.2.0" (film the docs-found state; then
optionally delete the page and re-run to show the −10 warning — 20 extra
seconds, only if time allows).

## 0:00–0:30 — The problem

- "Release day. The manager asks: can we ship 1.2.0? Today the answer lives
  in five browser tabs and someone's memory."
- Show a Jira board briefly. "ShipCheck answers it with one number — and
  shows its work."

## 0:30–1:45 — The dashboard

- Open the project → **ShipCheck** tab. Pick version `1.2.0`.
- Point at the score: "72 out of 100 — Ship with caution."
- Walk the deduction list top to bottom: open blocker −10, unassigned −4,
  in review −2, completion −6, docs 0. "Every point lost names the issue
  behind it — nothing is a black box."
- Scroll to the blockers table. "One Blocker still open, unassigned.
  That's the first thing Monday morning needs."

## 1:45–2:45 — One-click release summary

- Click **Generate release summary**. Read two lines aloud.
- Pick a Confluence space → **Publish page**. Switch to Confluence, show the
  created page. "The release notes draft writes itself — from the same
  numbers, not from someone's memory."

## 2:45–3:30 — The Rovo agent

- Open Rovo Chat. Ask: "Can we ship version 1.2.0?"
- Let the agent answer (it calls `get-release-confidence` — show the action
  call if the UI surfaces it). "Same score, same reasons — in chat."
- Follow up: "What is blocking the release?" → agent lists the blocker.
  "Is the release documentation ready?" → agent names the Confluence page.
- Say: "The agent never invents a number. If a signal is unavailable it
  says so."

## 3:30–4:00 — The same tools, outside Atlassian too (MCP)

- Switch to Claude Desktop / Cursor with the ShipCheck MCP server connected
  (`https://mcp.atlassian.com/forge/<appId>` — the production install).
  Ask: "Can we ship version 1.2.0?"
- Show the client calling the `get-release-confidence` tool and reading back
  the same score: "72 — Ship with caution. Same number, same reasons — now
  any AI assistant can ask, not just Rovo Chat."
- One line: "Three read-only tools, no writes exposed over MCP."

## 4:00–4:30 — How it works (30 seconds, one diagram or code scroll)

- Show `src/scoring.js` weights briefly. "Six rules, all public. No LLM —
  Forge LLM has no free tier, so the score is arithmetic, not a guess.
  The Rovo agent's AI cost is paid by the site that installs it, not by us.
  Total running cost: zero."
- Mention the honest limit: "Live pull-request state isn't scored — Atlassian
  has no supported API for it — so review pile-up is the proxy."

## 4:30–5:00 — Close

- "ShipCheck: one number, six reasons, zero cost — in Jira, in Rovo Chat,
  and over MCP. Built with Forge for Codegeist 2026 — Apps for Software Teams."
- End card: GitHub repo URL + installation link (add as YouTube description
  links too).

## Recording checklist

- [ ] Demo site has the data above; clock shows a recent date (staleness is
      date-based — don't let the "stale" signal surprise you).
- [ ] Confluence page "Release notes 1.2.0" exists before filming.
- [ ] Rovo Chat is enabled on the demo site; the agent appears under agents.
- [ ] External MCP exposure is enabled for the demo site (Atlassian Admin →
      Apps → Sites → site → Connected apps → ShipCheck → turn on tools);
      the MCP client is connected to
      `https://mcp.atlassian.com/forge/<appId>` before filming. (Dev installs
      show a `_development` suffix on tool names — film the production
      install if you want clean names.)
- [ ] Hide personal data: use the demo site only, no real names/issues.
- [ ] Captions on; video Public; title contains "ShipCheck" + "Codegeist 2026".
- [ ] Total runtime ≤ 5:00 — cut the optional docs-missing re-run first if over.
