# web-qa-explorer

Browser-driven QA for web apps through a guarded Playwright wrapper: time-boxed exploratory testing along a generated site map (same origin, one visit per page, deadline, no destructive actions, credentials redacted) that returns candidate bugs, and end-user guides with screenshots written from a plain-language scenario.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install web-qa-explorer@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `web-qa-explorer:exploratory-testing` | Explore a website and return a Markdown file of potential bugs. |
| skill | `web-qa-explorer:web-user-guide` | Writes an end-user guide for a web page as a Markdown file with screenshots, by driving the real page with playwright-cli through a scenario described in plain words. |
| agent | `web-qa-explorer:et-explorer` | Runs time-boxed exploratory testing of a website by following a site map once. |
| agent | `web-qa-explorer:et-sitemapper` | Builds the site map for an exploratory-testing run. |

## Prerequisites

- Node.js 18+ and `playwright-cli` on `PATH`.

## Permissions

The sub-agents drive the browser only through `skills/exploratory-testing/scripts/pw.mjs`, one plain
`node "<path>/pw.mjs" …` command per call. A plugin cannot add allow rules, so add one to your project's
`.claude/settings.json` to avoid a prompt on every browser step:

```json
"allow": ["Bash(node *web-qa-explorer*pw.mjs*)"]
```

## Output

- `exploratory-testing` writes `docs/exploratory/<slug>/site-map.md` and `findings.md` (unverified candidates;
  turn a reproduced one into a ticket with `jira-toolkit:bug-report-formatter`).
- `web-user-guide` writes a Markdown guide plus screenshots.
- Scratch state: `.playwright-cli/` (add it to `.gitignore`).

## Tests

```bash
node --test "plugins/web-qa-explorer/skills/exploratory-testing/scripts/__tests__/*.test.mjs"
node --test "plugins/web-qa-explorer/skills/web-user-guide/scripts/__tests__/*.test.mjs"
```
