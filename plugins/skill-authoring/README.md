# skill-authoring

Tools for people who build agent skills and plugins: a security and structure validator for skills, agents, plugins and settings, and a senior-architect critique of any agentic workflow with a scored report and Keep/Remove/Merge/Split/Redesign verdicts.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install skill-authoring@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `skill-authoring:agentic-workflow-review` | Critically reviews an agentic workflow — a skill, orchestrator, agent, directory or workflow node — as a Senior Software Architect and AI Workflow Critic, and writes a structured Markdown report with a score, maturity level, strengths, weaknesses with Keep/Remove/Merge/Split/Redesign verdicts, context-efficiency and shared-reference reuse analysis, prioritized recommendations and an Approve / Approve-with-changes / Reject decision. |
| skill | `skill-authoring:skill-validator` | Security and structural validation for skills, agents, plugins, and Claude Code settings and hooks in the workspace. |

## Usage

- `skill-validator` (Python 3.8+):
  `python "<plugin root>/skills/skill-validator/scripts/validate_skill.py" .claude/skills/*/ .claude/agents/*.md plugins/*/ .claude/settings.json`
- `agentic-workflow-review <startPoint>` writes a scored review report for a skill, agent, orchestrator or folder.

To create skills, use Anthropic's built-in `skill-creator`.
