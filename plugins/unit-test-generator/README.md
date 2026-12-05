# unit-test-generator

Three-phase unit test generation for C#, Java, Python and TypeScript: an Analyst (test plan via EP/BVA/decision tables/state transitions), an Architect (mock/real strategy, assertions) and a Coder (compilable AAA test file), each a sub-agent on its own model. Plus a generator for a nightly GitHub Agentic Workflow that raises coverage one file at a time.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install unit-test-generator@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `unit-test-generator:test-coverage-workflow-creator` | Interview the user and generate a GitHub Agentic Workflow (gh-aw) that raises test coverage one small step per night: setup steps fetch the latest coverage report, a bundled script ranks uncovered files, and an AI agent adds unit tests for one of them and opens a draft PR limited to test files. |
| skill | `unit-test-generator:unit-test-generator` | Generate unit tests via a 3-phase pipeline with per-phase model selection: Analyst (opus, test plan) → Architect (opus, mock strategy) → Coder (sonnet, test file). |
| skill | `unit-test-generator:ut-analyst` | Analyze a class or function and produce a structured JSON test plan. |
| skill | `unit-test-generator:ut-architect` | Define the mocking strategy and assertion style for a unit test plan. |
| skill | `unit-test-generator:ut-coder` | Generate a complete, compilable unit test file from an Analyst test plan and Architect strategy. |
| agent | `unit-test-generator:ut-analyst` | Phase 1 of the unit test pipeline. |
| agent | `unit-test-generator:ut-architect` | Phase 2 of the unit test pipeline. |
| agent | `unit-test-generator:ut-coder` | Phase 3 of the unit test pipeline. |

## Usage

`/unit-test-generator:unit-test-generator <path-to-class>` runs the three phases, pausing for review after each
(say `skipReview` to run straight through). Each phase is a sub-agent: `ut-analyst` and `ut-architect` on Opus,
`ut-coder` on Sonnet.

## Project conventions

Put your project's frameworks, test layout and assertion style in `.claude/unit-test-generator/project-patterns.md`
in the project. Start from a template in this plugin's `shared/` folder
(`project-patterns-{csharp,java,python,typescript}-example.md`). Without it, the skills infer the conventions
from the codebase. `shared/analyst-test-plan-schema.md` is the one copy of the plan schema all phases read.

## Also included

`test-coverage-workflow-creator` generates a GitHub Agentic Workflow (gh-aw) that adds unit tests for one
uncovered file per night.

## Tests

```bash
node --test plugins/unit-test-generator/skills/test-coverage-workflow-creator/scripts/select-coverage-candidates.test.mjs
```
