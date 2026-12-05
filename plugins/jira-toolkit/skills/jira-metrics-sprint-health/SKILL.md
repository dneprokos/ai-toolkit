---
name: jira-metrics-sprint-health
description: Measure how a Jira sprint plan held — committed vs completed (say/do), scope added and removed after the start, carry-over, cycle time, blocked and at-risk work, and a velocity / say-do trend over recent sprints — in story points and issue count. Produces a terminal summary, a markdown report and a shareable dashboard; exact when issue changelogs are fetched, clearly labelled approximate when not. Use when asked for "sprint health", "sprint report", "say/do ratio", "commitment vs completed", "scope creep this sprint", "carry-over", "velocity trend", "are we on track this sprint", "sprint retro numbers", or for an agile metrics review.
argument-hint: "[sprint id or name] [--exact]"
---

# Sprint Health

How the sprint **plan** held: what was committed at the start, what got done,
what moved in and out along the way, and how long work took. One sprint in
detail (the active one by default) plus a trend over the last closed sprints.

`say/do = committed work completed ÷ committed work` — work added mid-sprint
cannot inflate it.

Scripts do the maths and the rendering; the Jira reads are MCP calls **you**
make. No credentials live in a tracked script.

## Two modes

| Mode | Needs | Commitment | Added / removed | Cycle time |
|---|---|---|---|---|
| **approx** (default) | one JQL search | issues created before the start | added = created after the start (lower bound); removed unknown | created → done (lead time) |
| **exact** | plus one `getJiraIssue` call per issue of the sprint | membership at the start, from the sprint-field history | from the history | first move out of to-do → done |

The bulk search cannot return changelogs, so exact mode costs one MCP call per
issue, capped by `changelogCap` (80). Offer it when the user asks for exact
numbers, mentions scope creep, or passes `--exact`; otherwise run approx and
say that exact is available. Every approximate figure is marked `≈`.

The trend is always computed from fields only, so every sprint in it is
measured the same way.

## The flow

```
sprint-health.js --jql             →  searchJiraIssuesUsingJql (MCP)  →  issues.json
[exact] sprint-health.js --changelog-keys
                                   →  getJiraIssue expand=changelog    →  changelogs.json
sprint-health.js                   →  report + terminal + metrics.json
build-dashboard.js                 →  dashboard.html → Artifact
```

### 1. Get the query

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js" --jql
```

Prints the cloud id, the JQL and the field list. The query takes every open
sprint plus closed sprints updated inside the trend window
(`(trendSprints + 1) × sprintLengthDays` days); a numeric `--sprint <id>` adds
that sprint explicitly, for an older one.

### 2. Fetch and save

Run `mcp__atlassian__searchJiraIssuesUsingJql` with those arguments and
`maxResults: 100`, page with `nextPageToken`, concatenate, and write
`.sprint-health/issues.json`:

```json
{ "fetchedAt": "<iso>", "jql": "<the query>", "issues": [ … ] }
```

Paste the raw `{key, fields}` issues through unchanged.

### 3. Exact mode (optional)

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js" --changelog-keys [--sprint <id|name>]
```

Prints the keys of the selected sprint. For each, call
`mcp__atlassian__getJiraIssue` with `expand: "changelog"` and
`fields: ["summary"]`, then write `.sprint-health/changelogs.json`:

```json
{ "fetchedAt": "<iso>", "issues": [ { "key": "SCRUM-12", "changelog": { "histories": [ … ] } } ] }
```

If it reports the sprint is over the cap, stay in approx mode and tell the user.
A changelog that misses even one issue leaves the sprint approximate — the
report shows the coverage.

### 4. Report

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js"                       # active sprint, else last closed
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js" --sprint "Sprint 14"   # a named sprint
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js" --as-of 2026-11-19T09:00:00Z
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.js" --json
```

Writes `.sprint-health/metrics.json` and `.sprint-health/sprint-health-report.md`
(gitignored). Two active sprints in the export (several boards) is an error:
pass `--sprint` or set `boardId` in the config.

### 5. Dashboard

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/build-dashboard.js"
```

Renders `.sprint-health/dashboard.html` from `metrics.json`, so it can never
disagree with the report. Publish it with the Artifact tool, title
`"<PROJECT> Sprint Health — <sprint>"`, a one-sentence description naming the
say/do or progress figure. Artifacts start private; give the user the link and
let them decide who sees it.

## What it computes

| Metric | Closed sprint | Active sprint |
|---|---|---|
| **Say/do** | committed done ÷ committed — the headline, against `targets.sayDo` | — |
| **Progress** | — | done ÷ current scope vs share of time gone; *on track* / *slightly behind* / *behind* |
| Committed, completed | ✓ | ✓ |
| Added / removed after start | ✓ (removed: exact only) | ✓ |
| Scope change | (added + removed) ÷ committed | ✓ |
| Carried out | unfinished at close, and where it went | — |
| Carried in | already in an earlier sprint | ✓ |
| At risk | blocked at the end | flagged, blocked, or not started past half-time |
| Cycle time | median and 85th percentile, in days | ✓ |
| By type | done vs total per issue type | ✓ |
| Data quality | unestimated, open and unassigned | ✓ |
| Trend | say/do, velocity, added and carry-over over the last `trendSprints` closed sprints; hidden below `minSprintsForTrend` | ✓ |

**Unit.** Story points when at least `minEstimatedShare` (60%) of the scope is
estimated, else issue count. Both are in `metrics.json`; the report states which
it uses.

Sub-tasks are excluded (`excludeIssueTypes`), as in Jira's own sprint report.
Definitions and edge cases: `references/metrics.md`.

## Reading it honestly

Say these when you present the numbers — they are in the report and the
dashboard because leaving them out makes the metrics misleading:

- **It measures the plan, not the people.** Never rank individuals or compare
  teams on velocity or say/do; points mean different things to different teams.
- **A high say/do can be bought by removing scope.** Read it beside scope
  removed — which only exact mode knows, and even then only for removed issues
  still in the export (see `references/metrics.md`).
- **Approximate mode undercounts scope change.** An old backlog item pulled in
  on day three looks committed. Say "at least" for added scope.
- **Points are estimates, not value.** The unestimated count shows how much the
  points figures leave out.
- **Small trends are anecdotes.** Below three closed sprints the trend is hidden.

## Configuration

The config holds everything project-specific: cloud id, project key, optional
`boardId`, the sprint / story-points / flagged field ids, excluded issue types,
the to-do statuses (where cycle time starts), the blocker link type, the
commitment grace (`commitGraceMinutes`, 60), the trend window, the changelog
cap, and the targets (`sayDo` 80%, `warnAt` 70%, `scopeChange` 15%,
`carryover` 20%).

The scripts take the first config that exists:

1. `$JIRA_TOOLKIT_CONFIG_DIR/jira-metrics-sprint-health.json`
2. `.claude/jira-toolkit/jira-metrics-sprint-health.json` in the project root
3. the bundled `config.json` — the demo project (**SCRUM**), which the tests use

The field ids default to Jira Cloud's usual ones (`customfield_10020` sprint,
`customfield_10016` story point estimate, `customfield_10021` flagged). Company-
managed projects often use another story-points field: check with
`mcp__atlassian__getJiraIssueTypeMetaWithFields` and copy the bundled config to
option 2 before editing. Never edit the bundled file: the plugin cache replaces
it on every update.

## Tests

```bash
node --test ${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/sprint-health.test.js
```

Node built-in runner, no dependency, a hand-built four-sprint export with a
pinned clock — never the live project.

## Troubleshooting

**"No export at .sprint-health/issues.json"** — step 2 has not run.

**"No active or closed sprint in the export"** — the sprint field id is wrong
(every issue looks sprint-less) or the board has never started a sprint.

**Every points figure is 0 / unit is count** — the story-points field id is
wrong, or the team does not estimate. Check the unestimated list.

**Committed looks too big in approx mode** — old backlog items pulled in after
the start count as committed. Run exact mode.

**A trend sprint is missing** — it started before the fetch window. Raise
`trendSprints` or `sprintLengthDays`, re-run `--jql` and fetch again.
