---
name: agent-metrics-report
description: >-
  Print the cost table of the sub-agent runs the agent-metrics hook recorded for one ticket or run key:
  one row per agent run with duration, tokens and cost priced from each agent's transcript, then a total.
  Use when asked "how much did the agents cost", "show agent metrics for <TICKET-ID>", "run cost report",
  "token usage per agent", or "/agent-metrics-report <TICKET-ID>".
argument-hint: "<TICKET-ID> [--detail | --json | --last <agent> | --no-reconcile]"
allowed-tools: Bash(node:*), Read, Glob
---

# Agent metrics report

The `agent-metrics` plugin's hooks write one JSON line per sub-agent run to
`.workflow/metrics/<TICKET-ID>.jsonl` in the project. This skill renders that log.

## Steps

1. Take the ticket id from the arguments. If none was given, `Glob` `.workflow/metrics/*.jsonl` and ask
   which one; with exactly one file, use it.
2. Run, from the project root, writing the plugin path out in full:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/hooks/metrics-report.mjs" <TICKET-ID> [flags]
   ```

   | Flag | Output |
   |---|---|
   | none | markdown table, one row per run, then the total |
   | `--detail` | adds the input / output / cache split |
   | `--json` | aggregate plus one entry per run |
   | `--last <agent>` | one `AGENT_RUN_METRICS` line for that agent's latest run |
   | `--no-reconcile` | read only; do not promote pending launches or price rows from transcripts |

3. Print the output verbatim. Do not recompute, round or re-price any number. Footnotes about
   interrupted or unpriced runs are part of the answer.

## Rules

- Without `--no-reconcile` the script may rewrite the log (atomically) to fold in pending launches.
  That is expected.
- An empty or missing log means no sub-agent ran under that key, or the plugin's hooks were not
  enabled at the time. Say so; do not guess numbers.
