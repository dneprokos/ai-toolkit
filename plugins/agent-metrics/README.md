# agent-metrics

Hooks that measure every sub-agent run — start, end, failure, tokens and cost priced from each agent's own transcript — into .workflow/metrics/, plus a report skill that prints the per-run cost table.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install agent-metrics@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `agent-metrics:agent-metrics-report` | Print the cost table of the sub-agent runs the agent-metrics hook recorded for one ticket or run key: one row per agent run with duration, tokens and cost priced from each agent's transcript, then a total. |
| hooks | `hooks/hooks.json` | Run `agent-metrics.mjs` before, after and on failure of every `Task` / `Agent` call. |

## What it records

Hooks on `PreToolUse`, `PostToolUse` and `PostToolUseFailure` for the `Task|Agent` tools write one JSON line
per sub-agent run to `<project>/.workflow/metrics/<KEY>.jsonl` (keep `.workflow/` out of git). Tokens and
cost come from each agent's own transcript under `~/.claude/projects/`, priced at the list rates in
`hooks/lib/pricing.mjs`.

## Report

`/agent-metrics:agent-metrics-report <KEY>`, or directly:

```bash
node "<plugin root>/hooks/metrics-report.mjs" <KEY> [--detail | --json | --last <agent> | --no-reconcile]
```

## Notes

- If a project's own `.claude/settings.json` still registers `agent-metrics.mjs`, remove those entries —
  otherwise every run is counted twice.
- `hooks/lib/workflow-statuses.mjs` copies `LIVE_STATUSES` from the QA pipeline's `scripts/workflow-state.mjs`;
  a test in this repository keeps the two equal.

## Tests

```bash
node --test "plugins/agent-metrics/scripts/__tests__/*.test.mjs"
```
