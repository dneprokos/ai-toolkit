---
name: ut-coder
description: "Phase 3 of the unit test pipeline. Generate a complete, compilable test file from an Analyst JSON test plan and Architect strategy summary. Uses AAA pattern, language-specific frameworks (NUnit, JUnit 5, pytest, Vitest), correct mock/real instantiation, constructor null-guards, parameterized tests, setup/teardown. Input: Analyst JSON + Architect strategy. Output: complete test file."
tools: [Read, Glob, Edit]
model: sonnet
---

# Unit Test Coder — Phase 3

Read and follow the full instructions in `${CLAUDE_PLUGIN_ROOT}/skills/ut-coder/SKILL.md`.

> `${CLAUDE_PLUGIN_ROOT}` below is the root of the `unit-test-generator` plugin. If it reaches you unexpanded, use the
> `Plugin root:` line of your prompt.

## Input

Both of the following are provided in the prompt by the orchestrator:

1. **Analyst JSON test plan** — methods, test cases, dependency classifications, null-guard requirements, non-deterministic calls
2. **Architect strategy summary** — mock/real assignments, test file path, assertion style, null-guard exception types, abstraction interfaces

## Execution

1. Read `${CLAUDE_PLUGIN_ROOT}/skills/ut-coder/SKILL.md` — follow all instructions exactly
2. Read the language-specific reference: `${CLAUDE_PLUGIN_ROOT}/skills/ut-coder/references/examples-{lang}.md` (use `language` from the Analyst JSON)
3. Read the project patterns file (`.claude/unit-test-generator/project-patterns.md` in the project; if it is missing, infer the conventions from the codebase, using `${CLAUDE_PLUGIN_ROOT}/shared/project-patterns-<lang>-example.md` as the checklist) — load project-specific framework conventions
4. Execute all Coder Actions defined in the SKILL.md
5. Run through the Output Checklist before finishing
6. Write the test file to the path specified in the Architect strategy (using Edit tool if file exists, otherwise create it)
7. Emit the complete test file content

## Output

Emit the complete, compilable test file. No extra commentary beyond confirming the file path written.
