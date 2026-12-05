# jira-toolkit

Jira Cloud through the Atlassian MCP: create, search and update issues; file well-formed bugs from Playwright failures or descriptions with duplicate checks; format messy bug reports; review stories; and measure defect leakage and sprint health with shareable dashboards. Project settings live in the project, not the plugin.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install jira-toolkit@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `jira-toolkit:bug-report-formatter` | Format messy bug reports, error logs, stack traces, or casual defect descriptions into a structured, Jira-ready bug report. |
| skill | `jira-toolkit:jira-bug-creator` | File a well-formed bug in the configured Jira project from a failed Playwright test, a static-defect-scan finding, or a plain description. |
| skill | `jira-toolkit:jira-issue-creator` | Create new Jira Cloud issues via the Atlassian MCP: bugs, tasks, stories, sub-tasks. |
| skill | `jira-toolkit:jira-issue-searcher` | Search and browse Jira Cloud issues via the Atlassian MCP. |
| skill | `jira-toolkit:jira-issue-updater` | Update existing Jira Cloud issues via the Atlassian MCP: transition statuses, add comments, edit fields (priority, labels, fix version, summary), and link issues. |
| skill | `jira-toolkit:jira-metrics-bug-leakage` | Measure defect leakage — the share of bugs found in production rather than before release — from the Defect Detection Phase field in Jira. |
| skill | `jira-toolkit:jira-metrics-sprint-health` | Measure how a sprint plan held — say/do, scope added and removed, carry-over, cycle time, at-risk work — with a velocity trend over recent sprints. |
| skill | `jira-toolkit:jira-story-reviewer` | Fetch a Jira story by ticket ID via the Atlassian MCP and review its description and acceptance criteria against the 8 Key Characteristics of Good Requirements. |

## Prerequisites

An Atlassian MCP server named `atlassian`, so the tools are `mcp__atlassian__*` — for example in the project's
`.mcp.json`:

```json
{ "mcpServers": { "atlassian": { "type": "http", "url": "https://mcp.atlassian.com/v2/mcp" } } }
```

The plugin does not ship the server itself: a server provided by a plugin gets a namespaced tool prefix, which
would break the tool names the skills call.

## Configuration (in the project, never in the plugin cache)

| Skill | File | Start from |
|---|---|---|
| `jira-issue-creator`, `-searcher`, `-updater` | `.claude/jira-toolkit/jira-defaults.local.json` | `skills/jira-issue-creator/config/jira-defaults.local.example.json` |
| `jira-bug-creator` | `.claude/jira-toolkit/jira-bug-creator.json` | `skills/jira-bug-creator/config.json` |
| `jira-metrics-bug-leakage` | `.claude/jira-toolkit/jira-metrics-bug-leakage.json` | `skills/jira-metrics-bug-leakage/config.json` |
| `jira-metrics-sprint-health` | `.claude/jira-toolkit/jira-metrics-sprint-health.json` | `skills/jira-metrics-sprint-health/config.json` |

`JIRA_TOOLKIT_CONFIG_DIR` overrides the folder for the last three. The bundled `config.json` files describe the
demo project (`SCRUM`) and are what the tests assert against. Keep `.claude/jira-toolkit/*.local.json` out of git.

## Tests

```bash
node --test plugins/jira-toolkit/skills/jira-bug-creator/scripts/bug.test.js
node --test plugins/jira-toolkit/skills/jira-metrics-bug-leakage/scripts/leakage.test.js
node --test plugins/jira-toolkit/skills/jira-metrics-sprint-health/scripts/sprint-health.test.js
```
