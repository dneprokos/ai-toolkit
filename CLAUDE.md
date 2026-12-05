# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Communication style

Always use caveman mode (full level). Drop articles, filler words, pleasantries, and hedging. Fragments OK. Technical terms exact. Code blocks unchanged. Behave as if `/caveman` was invoked at session start.

## What this repository is

A collection of reusable AI tooling — agent skills, sub-agents, hooks, and Claude Code plugins — for GitHub Copilot, Cursor, and Claude Code (repository: `dneprokos/ai-toolkit`). Each skill is a self-contained folder with a `SKILL.md` at its root. There is no build system, package manager, or test runner — skills are pure Markdown workflows with optional helper scripts.

## Skill locations

| Path | Purpose |
|---|---|
| `plugins/<plugin>/` | **Primary** location for Claude Code skills, agents and hooks that belong to a plugin (see Plugins below) |
| `.claude/skills/` | Claude Code skills not in any plugin (personal, repo tools, third-party, QA pipeline) |
| `.github/skills/` | Legacy copies for GitHub Copilot — frozen, not kept in sync |
| `.cursor/skills/` | Legacy copies for Cursor Agent Skills — frozen, not kept in sync |
| `.agents/skills/` | External skills pulled via `skills-lock.json` (do not edit manually) |
| `.github/agents/` | Orchestrator agents that coordinate multiple skills |
| `.claude/agents/` | QA pipeline sub-agents (`qa-*`, `aqa-*`) — not mirrored |
| `.claude/hooks/` | Repo-maintenance hooks: `plugin-version-bump.mjs` |
| `docs/examples/hooks/` | Unwired Stop-hook examples (`prompted-by.mjs`, `codex-review.mjs`) |
| `.claude-plugin/marketplace.json` | Plugin marketplace named `ai-toolkit`, one entry per `plugins/*` folder |

**Do not mirror skills.** The owner works mainly in Claude Code. Add or modify skills in their plugin, or in `.claude/skills/` when they belong to none; do not copy changes to `.github/skills/` or `.cursor/skills/` unless explicitly asked. Existing copies there may drift out of date — that is expected. If a sync is requested, use the `skill-copier` skill (`-DryRun` to preview):

```powershell
pwsh .github/skills/skill-copier/scripts/Copy-Skills.ps1 -Source .claude -Destination .github -DryRun
```

Historical differences between folders (from when they were mirrored):
- `brainstorming`, `unit-test-generator`, `qa-workflow`, `qa-ship-tests` — exist only in `.claude/skills/` (Claude Code specific, they spawn sub-agents)
- `exploratory-testing` — mirrored to all three folders, but only works in Claude Code: it spawns the Claude-only `et-sitemapper` / `et-explorer` agents and its `pw.mjs` permission rule is wired in `.claude/settings.json` only
- `hello-world`, `slack-markdown-generator-workspace` — exist only in `.cursor/skills/`
- `jira-story-reviewer` — `.claude/skills/` copy adds a `model:` frontmatter key and table formatting; do not overwrite it blindly

## Plugins

| Plugin | Skills | Agents / hooks |
|---|---|---|
| `git-workflow` | `git-branch-creator`, `git-commit-creator`, `git-push-creator`, `git-pr-creator`, `git-workflow-orchestrator`, `windows-secretmanagement-setup` | `git-change-analyst` |
| `unit-test-generator` | `unit-test-generator`, `ut-analyst`, `ut-architect`, `ut-coder`, `test-coverage-workflow-creator` | `ut-analyst`, `ut-architect`, `ut-coder` |
| `web-qa-explorer` | `exploratory-testing`, `web-user-guide` | `et-sitemapper`, `et-explorer` |
| `jira-toolkit` | `jira-issue-creator/-searcher/-updater`, `jira-bug-creator`, `jira-story-reviewer`, `bug-report-formatter`, `jira-metrics-bug-leakage`, `jira-metrics-sprint-health` | — |
| `api-test-design` | `api-test-scenario-rtm-generator/-updater/-backfill`, `requirements-reviewer`, `rest-api-design`, `owasp-security-check` | — |
| `agent-metrics` | `agent-metrics-report` | hooks `agent-metrics.mjs` (`hooks/hooks.json`) |
| `skill-authoring` | `skill-validator`, `agentic-workflow-review` | — |
| `docs-and-comms` | `readme-polisher`, `meeting-notes-summarizer`, `slack-markdown-generator` | — |
| `slack-bug-triage` | `slack-bug-triage` | five `triage-*` agents |

Rules for anything inside `plugins/`:

- Paths to the plugin's own files are `${CLAUDE_PLUGIN_ROOT}/…`. Never `.claude/skills/…` or `.github/skills/…`. Scripts locate themselves with `__dirname` / `import.meta.url` / `$PSScriptRoot`, and the project with `CLAUDE_PROJECT_DIR` or the working directory.
- Agents may not get `${CLAUDE_PLUGIN_ROOT}` expanded: the spawning skill passes the path in the prompt (`skill_dir`, `Plugin root:`).
- Skills and agents of another plugin are named `<plugin>:<name>`; cross-plugin links are soft (text only).
- Per-project settings live in the project (`.claude/jira-toolkit/`, `.claude/unit-test-generator/project-patterns.md`), never in the plugin folder: the plugin cache is replaced on update.
- A plugin cannot add permission rules; the project's `.claude/settings.json` allow-lists `pwsh -NoProfile -File *git-workflow*` and `node *web-qa-explorer*pw.mjs*`, and enables the plugins via `enabledPlugins` / `extraKnownMarketplaces`.
- New plugin: `plugins/<name>/.claude-plugin/plugin.json` + `README.md`, an entry in `.claude-plugin/marketplace.json`, then `claude plugin validate plugins/<name>` and `claude plugin validate .`.
- **Versions bump themselves.** `.claude/hooks/plugin-version-bump.mjs` runs on `PostToolUse` (`Edit|Write|MultiEdit`, the edited plugin) and on `Stop` (all plugins, catching Bash edits). Against `git merge-base HEAD main` it bumps `plugin.json` once per branch: **minor** when a `skills/*/SKILL.md`, `agents/*.md`, `commands/*.md`, `hooks/hooks.json` or `.mcp.json` was added or removed, **patch** otherwise; never major (set by hand — a higher version is left alone). Tests, fixtures and `plugin.json` itself do not count; a plugin absent at the merge base keeps its initial version. A marketplace entry with a `version` is kept equal. Do not bump versions by hand unless it is a major. Preview: `node .claude/hooks/plugin-version-bump.mjs --check`. Tests: `scripts/__tests__/plugin-version-bump.test.mjs`.
- Local install while developing: `/plugin marketplace add ./`, then `/plugin install <name>@ai-toolkit`.

## SKILL.md format

Every skill starts with YAML frontmatter:

```yaml
---
name: skill-id
description: >-
  One-sentence summary. Trigger phrases that activate this skill.
argument-hint: "optional hint shown to the user"
tools: [read, search, edit]   # only if specific tools are required
---
```

The body contains the workflow: when to use it, step-by-step instructions, hard rules, and examples. Keep it markdown-only — no code execution, no MCP dependency (except the `jira-*` skills).

## Typical skill layout

```
.github/skills/{skill-name}/
├── SKILL.md          # required — agent instructions
├── README.md         # optional — human-facing summary and example prompts
├── references/       # optional — supporting .md guidance files
├── scripts/          # optional — PowerShell helper scripts
├── templates/        # optional — output templates
├── config/           # optional — configuration files
└── evals/            # optional — evaluation scenarios
```

## Unit test pipeline architecture

The `ut-analyst`, `ut-architect`, and `ut-coder` skills form a strict three-phase pipeline (plugin `unit-test-generator`), coordinated in Claude Code by the `unit-test-generator` skill, which spawns one agent per phase, and in Copilot by `.github/agents/unit-test-generator.agent.md`:

- **Phase 1 — Analyst** (`ut-analyst`): classifies dependencies, detects non-determinism, enumerates test cases using EP/BVA/DT/ST, emits a JSON test plan
- **Phase 2 — Architect** (`ut-architect`): assigns mock/real strategy per dependency, resolves assertion style, specifies non-determinism abstractions
- **Phase 3 — Coder** (`ut-coder`): generates the complete compilable test file (AAA pattern, parameterized tests, null-guards, mocks, setup/teardown)

**Hard rule:** never combine responsibilities across phases. The Analyst never generates code; the Coder never classifies dependencies.

Supported languages: C#, Java, Python, TypeScript. Language-specific examples live in `plugins/unit-test-generator/skills/ut-coder/references/examples-{lang}.md`.

Shared reference files live once, in `plugins/unit-test-generator/shared/` (`analyst-test-plan-schema.md`, `project-patterns-{lang}-example.md`). A project's real conventions go in its own `.claude/unit-test-generator/project-patterns.md`. The `.github/skills/` and `.cursor/skills/` copies still carry the old duplicated files with **Sync** callouts; they are frozen.

## Conference reference set (QA workflow, hooks, plugin)

Copied from `dneprokos/suvore-qa-confa-test-automation` as reference. Edit there first when the source is the owner; this repo holds a snapshot.

- **QA pipeline** — `.claude/skills/qa-workflow/` (orchestrator, canonical for routing and state) and `.claude/skills/qa-ship-tests/` drive the `qa-*` and `aqa-*` sub-agents. They read `docs/automation/` (etalons, contracts, references) and call `scripts/*.mjs`. Paths are kept identical to the source so cross-references resolve. The Playwright suite the agents write into (`tests/`, `pages/`, `fixtures/`) is **not** here, so the pipeline does not run end to end in this repo.
- **Rules inherited from the source:** no file under `docs/automation/` names an agent; a `qa-workflow` reference file never names a sibling agent — the registry in its `SKILL.md` is the only place two agent names appear together.
- **Hooks** — `agent-metrics.mjs` ships in the `agent-metrics` plugin (`hooks/hooks.json`: `PreToolUse` / `PostToolUse` / `PostToolUseFailure` on `Task|Agent`), enabled for this repo in `.claude/settings.json`. It writes to `.workflow/metrics/` (gitignored). Its `LIVE_STATUSES` copy in `hooks/lib/workflow-statuses.mjs` must equal the one in `scripts/workflow-state.mjs` (a test checks). `prompted-by.mjs` and `codex-review.mjs` are unwired Stop-hook examples in `docs/examples/hooks/`.
- **Plugin dependencies** — `qa-ship-tests` runs `git-workflow:git-workflow-orchestrator`; `qa-workflow` reads metrics via `plugins/agent-metrics/hooks/metrics-report.mjs`. `qa-jira-transition` stays in `.claude/agents/` with the pipeline.
- **Plugin** — `plugins/slack-bug-triage/` is self-contained (skill, five `triage-*` agents, scripts, tests). Its paths use `${CLAUDE_PLUGIN_ROOT}`. Do not copy any plugin's skills or agents into `.claude/` — they would load twice.
- **Jira config** — `jira-bug-creator`, `jira-metrics-bug-leakage` and `jira-metrics-sprint-health` (plugin `jira-toolkit`) read `$JIRA_TOOLKIT_CONFIG_DIR/<skill>.json`, then `.claude/jira-toolkit/<skill>.json` in the project, then the bundled demo `config.json` (`SCRUM`, site, `cloudId`, custom field ids), which their tests assert. `slack-bug-triage` still hardcodes the demo values in its own `config.json`.

```bash
node --test "scripts/__tests__/*.test.mjs"                         # pipeline scripts (1 known fail: spec-lint lints the source repo's specs)
node --test "plugins/agent-metrics/scripts/__tests__/*.test.mjs"   # metrics hooks
node --test plugins/jira-toolkit/skills/jira-bug-creator/scripts/bug.test.js
node --test plugins/jira-toolkit/skills/jira-metrics-bug-leakage/scripts/leakage.test.js
node --test plugins/jira-toolkit/skills/jira-metrics-sprint-health/scripts/sprint-health.test.js
```

`scripts/__fixtures__/**`, `scripts/__tests__/**` and the plugins' `scripts/__tests__/**` / `__fixtures__/**` are pinned to LF in `.gitattributes`; tests compare bytes.

## Exploratory testing workflow

`exploratory-testing` (plugin `web-qa-explorer`; skill, main thread) asks for mode / base_url / repo / optional admin credentials / time budget, runs a preflight, then spawns two stateless sub-agents (`web-qa-explorer:et-sitemapper`, `web-qa-explorer:et-explorer`, each given the skill's absolute path as `skill_dir`) that hand off through files under `docs/exploratory/<slug>/`:

- **`et-sitemapper`** — read-only; never receives credentials. Crawls live (`live`), reads the router config (`source`: React Router, Next.js `app/` + `pages/`), or merges (`both`). Writes `site-map.md` (schema: `references/site-map-schema.md`).
- **`et-explorer`** — walks the map once under a deadline. Writes no file: returns the findings document between `=== FINDINGS BEGIN/END ===` markers and the skill saves it as `findings.md` (template: `references/findings-template.md`; checks: `references/heuristics.md`). Findings are unverified candidates.

Both drive the browser only through `plugins/web-qa-explorer/skills/exploratory-testing/scripts/pw.mjs`, which enforces the limits in code: same origin, one visit per normalized URL, deadline, a destructive-control deny list, a command allow-list, and credential redaction (credentials arrive as flags on every call and are never stored). Pure logic is exported from `pw.mjs` and unit-tested:

```bash
node --test "plugins/web-qa-explorer/skills/exploratory-testing/scripts/__tests__/*.test.mjs"
```

`pw.mjs` is the only entry in `.claude/settings.json` for this workflow: `Bash(node *web-qa-explorer*pw.mjs*)` (it matches the installed plugin path). Agents must therefore write each call as one plain `node …/pw.mjs …` command (no variables, pipes or chaining). Scratch state lives in `.playwright-cli/exploratory-testing/<session>/` (gitignored).

## External skills (`skills-lock.json`)

`skills-lock.json` tracks remotely-sourced skills. Local skills (authored in this repo) are not listed there. External skills are stored under `.agents/skills/` after being pulled. Currently tracked: `documentation-writer` (from `github/awesome-copilot`) and `find-skills` (from `vercel-labs/skills`). The `hello-world` and `dneprokos-medium-article-reviewer` folders under `.agents/skills/` are present locally but not tracked in the lock file.

## Git workflow skills

The five git skills (`git-branch-creator`, `git-commit-creator`, `git-pr-creator`, `git-push-creator`, `git-workflow-orchestrator`, plugin `git-workflow`) use PowerShell helper scripts under their `scripts/` folders; the orchestrator finds its siblings via `$PSScriptRoot`. Scripts support `-PreviewOnly` / `-DryRun` flags. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) format.

These scripts are pre-approved in `.claude/settings.json` (`Bash(pwsh -NoProfile -File *git-workflow*)`) and run without a permission prompt in Claude Code. Other `pwsh` invocations require user approval. The `.github/skills/git-*` copies are Copilot's and are no longer used by Claude Code.

## Secrets and local config

Files that must never be committed:
- `github-pr.local.json` — GitHub API token for the pr-creator skill
- `.claude/jira-toolkit/jira-defaults.local.json` (and legacy `**/skills/jira-issue-*/config/jira-defaults.local.json`) — Jira site and project defaults for the creator, searcher and updater skills

Use the `.example.json` counterparts as templates.

## Token prediction demo

`token_prediction_example.py` is a standalone script that streams Claude's response token-by-token as a demonstration. It has no relation to skills — it's an independent educational example.

```bash
pip install anthropic python-dotenv
cp .env.example .env   # then fill in ANTHROPIC_API_KEY
python token_prediction_example.py
```

Type any prompt at the REPL; type `quit` or Ctrl+C to exit.

## Contributing a new skill

1. Create `.claude/skills/{skill-name}/SKILL.md` with correct YAML frontmatter.
2. Do not mirror it to `.github/skills/` or `.cursor/skills/` unless asked.
3. Keep the skill focused on one workflow domain.
4. If the skill coordinates sub-agents, put the agents under `.claude/agents/`.
