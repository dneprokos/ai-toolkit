# docs-and-comms

Writing helpers: polish a repository README from verified project facts, turn meeting notes into a shareable recap with decisions and action items, and convert any content into Slack Block Kit markdown payloads.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install docs-and-comms@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `docs-and-comms:meeting-notes-summarizer` | Turn raw meeting transcripts, messy notes, or unstructured bullet points into a clean, structured summary for Microsoft Teams or email. |
| skill | `docs-and-comms:readme-polisher` | Create or improve a repository README using verified project details. |
| skill | `docs-and-comms:slack-markdown-generator` | Generate or convert any content into a Slack Block Kit JSON payload using markdown blocks, ready to paste into the Slack API or a webhook. |

## Notes

`readme-polisher` runs `scripts/scan_project.ps1` (PowerShell 7) to collect verified project facts before
writing.
