# Plan: split `ai-toolkit` into Claude Code plugins

Status: **implemented 2026-12-05** on branch `feat/plugin-split` for P1–P7 and P9, with the deviations below. Scope:

### Implementation notes (deviations from the plan)

| Item | Plan | Done |
|---|---|---|
| P8 `thinking-partner`, P10 `unity-gamedev`, P11 `web-kit` | Build only if upstream has no marketplace / licence allows | **Not built.** `obra/superpowers`, `mattpocock/skills`, `gamedev-skills/awesome-gamedev-agent-skills`, `coreyhaines31/marketingskills` and `anthropics/skills` publish their own marketplaces; `Unity-Technologies/skills` has no SPDX licence and `vercel-labs/agent-skills` none at all. Their skills stay in `.claude/skills/`; install the upstream plugins instead of re-hosting. |
| `owasp-security-check` (Q2) | `web-kit` or `api-test-design` | `api-test-design`, since `web-kit` was not built. |
| `test-coverage-workflow-creator` (Q3) | `unit-test-generator` | As planned. |
| `qa-jira-transition` (Q1) | Move to `jira-toolkit` | **Kept in `.claude/agents/`** with the QA pipeline, which spawns it by bare name; moving it would rename it to `jira-toolkit:qa-jira-transition`. |
| `jira-toolkit` `.mcp.json` | Ship the Atlassian MCP (v2) | **Not shipped.** A plugin-provided server gets a namespaced tool prefix (`mcp__plugin_jira-toolkit_atlassian__*`), which would break every `mcp__atlassian__*` tool name in the skills. README documents the v2 URL; the project's `.mcp.json` still uses v1. |
| `frontend-design` | Drop as built-in duplicate | **Kept** — no built-in `frontend-design` was confirmed. `skill-creator` was dropped (built-in `anthropic-skills:skill-creator` exists). |
| R1 permissions | Verify | `exploratory-testing` passes its absolute path to both agents as `skill_dir`; the project allow-rule is `Bash(node *web-qa-explorer*pw.mjs*)`. Still to verify in a live run. |
| Found during the move | — | `.gitignore`'s Python `lib/` rule had kept `.claude/hooks/lib/*.mjs` out of git, so the metrics hook could never have worked from a clone; negated for `plugins/agent-metrics/hooks/lib/`. The hook also imported `LIVE_STATUSES` from the QA pipeline's `scripts/workflow-state.mjs`; it now has its own copy plus a test that keeps the two equal. |
| Shared refs | Dedupe | `plugins/unit-test-generator/shared/` holds one schema and the per-language `project-patterns` templates; a project's real conventions go in `.claude/unit-test-generator/project-patterns.md`. | `.claude/skills/` (59 skills), `.claude/agents/` (16), `.claude/hooks/`, `.claude/commands/`, `scripts/`, `docs/automation/`, `plugins/`.

## 1. Current state — what the analysis found

| Area | Finding | Impact on split |
|---|---|---|
| Marketplace | `.claude-plugin/marketplace.json` already exists with one plugin (`slack-bug-triage`). It is self-contained and uses `${CLAUDE_PLUGIN_ROOT}`. | Use it as the template for every new plugin. |
| Git skills | Claude skills call scripts at `./.github/skills/git-*/scripts/*.ps1` (the frozen legacy copy), and `.claude/settings.json` allow-lists those `.github` paths. | Must move to `${CLAUDE_PLUGIN_ROOT}/skills/<name>/scripts/`. Breaking: the Copilot copy stops being a runtime dependency. |
| Jira skills | `jira-issue-creator/searcher/updater` same `.github/skills/...` path problem. `jira-bug-creator`, `jira-metrics-bug-leakage` hardcode the demo Jira (`SCRUM`, cloudId, custom-field ids) in `config.json`, and tests assert them. | Config must become per-user (project-local file or plugin `userConfig`) before it is useful outside the demo. |
| Unit-test pipeline | 4 skills + 4 agents, closed group. Shared refs (`project-patterns.md`, `analyst-test-plan-schema.md`) duplicated 2–3x with manual **Sync** callouts. | Clean plugin. Can dedupe refs into one `shared/` folder inside the plugin. |
| Exploratory testing | Skill + `et-sitemapper` + `et-explorer` + `scripts/pw.mjs`. Permission rule `Bash(node .claude/skills/exploratory-testing/scripts/pw.mjs*)` is in project settings. Agents must run one plain `node …/pw.mjs` command. | Clean plugin, but the permission rule path changes (see risk R1). |
| `web-user-guide` | Own `pw.mjs` (differs from exploratory one) + `snapshot-diff.mjs`. Uses `playwright-cli`. | Same browser-QA family as exploratory testing. |
| QA conference pipeline | `qa-workflow`, `qa-ship-tests`, 6 `qa-*`/`aqa-*` agents, root `scripts/*.mjs` (+ tests), `docs/automation/` (etalons, contracts), hook `agent-metrics.mjs`. Snapshot of `suvore-qa-confa-test-automation`; Playwright suite not here. | Tightly coupled to a target repo layout. Should not be a plugin **from this repo** (see §4). |
| RTM skills | `api-test-scenario-rtm-generator/updater/backfill` reference each other; others mention the generator as follow-up. | Clean group. |
| Unity / gamedev | 14 skills, all external (`skills-lock.json`: Unity-Technologies/skills, gamedev-skills/awesome-gamedev-agent-skills). Dense cross-refs inside the group, none outside. | Clean group, but third-party content (see §5). |
| Web / marketing | `frontend-design` (anthropics), `web-design-guidelines` (vercel), `copywriting` + `seo-audit` (coreyhaines31) — all external. | Group as kit, or point to upstream. |
| Skill authoring | `skill-creator` (Anthropic copy, LICENSE), `skill-validator` (already plugin-aware), `skill-copier` (repo-specific), `agentic-workflow-review`. | `skill-creator` duplicates built-in `anthropic-skills:skill-creator` → drop. |
| Hooks | `agent-metrics.mjs` (+ `lib/`, `metrics-report.mjs`) is generic; uses `$CLAUDE_PROJECT_DIR`, writes `.workflow/metrics/`. `prompted-by.mjs`, `codex-review.mjs` are unwired examples. Settings also has two inline pwsh hooks (mirror reminder, ruff). | `agent-metrics` → its own plugin. Inline hooks are repo-local, stay. |
| Commands | `.claude/commands/` duplicates skills (`dneprokos-medium-article-reviewer`, `documentation-writer`, `find-skills`). | Remove duplicates once skills are packaged; keep skills only. |

## 2. Target plugins

Naming: plugin name = folder under `plugins/`. Each gets `.claude-plugin/plugin.json`, `README.md`, `skills/`, optional `agents/`, `hooks/hooks.json`, `.mcp.json`, `scripts/`.

### P1. `git-workflow` — priority 1
| Contents | Source |
|---|---|
| skills | `git-branch-creator`, `git-commit-creator`, `git-push-creator`, `git-pr-creator`, `git-workflow-orchestrator`, `windows-secretmanagement-setup` |
| agents | `git-change-analyst` |

- `windows-secretmanagement-setup` goes in because `git-pr-creator` and the orchestrator call its install script (token storage).
- Rewrite every `./.github/skills/<x>/scripts/...` to `${CLAUDE_PLUGIN_ROOT}/skills/<x>/scripts/...`.
- Replace the settings allow-list with `allowed-tools` frontmatter in each SKILL.md (e.g. `Bash(pwsh:*)`), since a plugin cannot ship project permissions.
- Token fallback `.github/skills/git-pr-creator/config/github-pr.local.json` → move lookup to project root `github-pr.local.json` or env var / SecretManagement only.
- Consumers: `qa-ship-tests`, `qa-workflow`, `test-coverage-workflow-creator` → they then reference `git-workflow:git-workflow-orchestrator`.

### P2. `unit-test-generator` — priority 1
| Contents | Source |
|---|---|
| skills | `unit-test-generator` (orchestrator), `ut-analyst`, `ut-architect`, `ut-coder` |
| agents | `ut-analyst`, `ut-architect`, `ut-coder` |

- Drop the legacy `unit-test-generator` agent (its own description says to prefer the skill). Keep `.github/agents/unit-test-generator.agent.md` for Copilot.
- Move duplicated refs to `plugins/unit-test-generator/shared/` and point all three skills at one copy → delete the **Sync** callouts.
- Agents reference skills by plugin path, not `.claude/skills/ut-*`.

### P3. `web-qa-explorer` — priority 2
| Contents | Source |
|---|---|
| skills | `exploratory-testing`, `web-user-guide` |
| agents | `et-sitemapper`, `et-explorer` |
| scripts | both `pw.mjs` variants, `snapshot-diff.mjs`, `__tests__` |

- Optional later step: merge the two `pw.mjs` into one shared guarded wrapper with modes; not required for the split.
- Prereq: `playwright-cli` on PATH. Document in README.
- Output paths (`docs/exploratory/<slug>/`, `.playwright-cli/...`) stay project-relative — correct for a plugin.

### P4. `jira-toolkit` — priority 2
| Contents | Source |
|---|---|
| skills | `jira-issue-creator`, `jira-issue-searcher`, `jira-issue-updater`, `jira-bug-creator`, `jira-story-reviewer`, `bug-report-formatter`, `jira-metrics-bug-leakage` |
| agents | `qa-jira-transition` (generic: move + comment one ticket) |
| mcp | `.mcp.json` with Atlassian server — use the **v2** endpoint `https://mcp.atlassian.com/v2/mcp` (repo still on deprecated v1) |

- Blocker: demo-hardcoded `config.json` in `jira-bug-creator` and `jira-metrics-bug-leakage`. Move to project-local `.jira-toolkit.json` (or `jira-defaults.local.json` pattern the creator/searcher/updater already use) with a template; update tests to use a fixture config instead of asserting the demo values.
- `qa-jira-transition` stays usable by the QA pipeline as `jira-toolkit:qa-jira-transition` (consider renaming to `jira-transition`).
- Optional sub-split if it gets large: `jira-core` (creator/searcher/updater/transition) vs `jira-qa` (bug creator, formatter, story reviewer, leakage metrics).

### P5. `api-test-design` — priority 3
| Contents | Source |
|---|---|
| skills | `api-test-scenario-rtm-generator`, `api-test-scenario-rtm-updater`, `api-test-scenario-rtm-backfill`, `requirements-reviewer`, `rest-api-design` |

- `.github/skills/api-test-scenario-rtm-generator/...` path refs → plugin-relative.
- `requirements-reviewer` and `rest-api-design` both hand off to the RTM generator, so they belong here. Alternative: keep `rest-api-design` standalone if wanted outside QA.

### P6. `agent-metrics` — priority 3
| Contents | Source |
|---|---|
| hooks | `hooks/hooks.json` with the `PreToolUse` / `PostToolUse` / `PostToolUseFailure` on `Task\|Agent` |
| scripts | `agent-metrics.mjs`, `metrics-report.mjs`, `lib/*.mjs`, tests `agent-metrics.test.mjs`, `metrics-pricing.test.mjs` |
| skill (new, small) | `agent-metrics-report` wrapping `metrics-report.mjs` |

- Command becomes `node "${CLAUDE_PLUGIN_ROOT}/hooks/agent-metrics.mjs" --pre`; output dir stays `$CLAUDE_PROJECT_DIR/.workflow/metrics/`.
- Remove the three entries from project `settings.json` once the plugin is enabled (else metrics double-count).
- `prompted-by.mjs`, `codex-review.mjs` → move to `docs/examples/hooks/` (examples, not shipped).

### P7. `skill-authoring` — priority 3
| Contents | Source |
|---|---|
| skills | `skill-validator`, `agentic-workflow-review`, `test-coverage-workflow-creator`? (see note) |

- Drop the local `skill-creator` copy; use built-in `anthropic-skills:skill-creator`.
- `skill-validator` already knows `${CLAUDE_PLUGIN_ROOT}` — extend it to scan `plugins/*/`.
- `test-coverage-workflow-creator` (generates a gh-aw workflow) fits better in P2 `unit-test-generator` as "nightly coverage" companion. Recommended: put it in P2.

### P8. `thinking-partner` — priority 4
| Contents | Source |
|---|---|
| skills | `brainstorming`, `grilling`, `grill-me`, `teach` |

- Check upstream licences first (`teach`, `grill-*` from mattpocock/skills; `brainstorming` from superpowers). If upstream already ships a plugin, depend on that instead and delete local copies.
- `brainstorming` has `scripts/` + visual companion → verify paths.

### P9. `docs-and-comms` — priority 4
| Contents | Source |
|---|---|
| skills | `readme-polisher`, `meeting-notes-summarizer`, `slack-markdown-generator`, `documentation-writer` (external, from `.agents/skills`) |

- `readme-polisher` has `.github/skills/...` path refs → fix.

### P10. `unity-gamedev` — priority 5 (external content)
| Contents | Source |
|---|---|
| skills | `new-unity-project`, `unity-cli`, `unity-pipeline`, `unity-package-management`, `unity-csharp-scripting`, `unity-input-system`, `unity-scriptableobjects`, `urp-postprocessing`, `ui`, `craft-game-floors`, `game-feel`, `level-design`, `dialogue-systems`, `prototype-fast` |

- All 14 are third-party (`skills-lock.json`). Preferred: if `Unity-Technologies/skills` / `awesome-gamedev-agent-skills` publish marketplaces, add them as marketplaces and do **not** re-host. Otherwise ship a curated bundle with upstream LICENSE/attribution and keep `skills-lock.json` hashes as the update mechanism.

### P11. `web-kit` — priority 5 (mostly external)
| Contents | Source |
|---|---|
| skills | `frontend-design`, `web-design-guidelines`, `copywriting`, `seo-audit`, `owasp-security-check` |

- Same third-party rule as P10. `frontend-design` likely redundant with the built-in `frontend-design` skill → drop local copy.
- `owasp-security-check` could alternatively live in P5 (API focus). Decide by usage.

### Existing: `slack-bug-triage` — no change
Already a plugin. After P4 exists, consider making its Jira config share P4's config format (keep it self-contained; no runtime dependency).

## 3. Stay independent (not in any plugin)

| Item | Why |
|---|---|
| `qa-workflow`, `qa-ship-tests`, `qa-requirements-*`, `qa-scenario-*`, `aqa-*` agents, root `scripts/*.mjs`, `docs/automation/` | Snapshot of `suvore-qa-confa-test-automation`; depends on that repo's `tests/`, `pages/`, `fixtures/`, `docs/automation` layout. If it becomes a plugin, build it **in the source repo**, as `qa-pipeline`, depending on `git-workflow`, `jira-toolkit`, `agent-metrics`. Here: keep as reference. |
| `skill-copier` | Maintains this repo's `.claude/.github/.cursor` mirrors. Repo tool. |
| `dneprokos-medium-article-reviewer` | Personal style guide. Keep as personal skill (`~/.claude/skills`) or repo-local. Remove duplicate in `.claude/commands/`. |
| `multikino-krakow-showtimes` | Personal, location-specific. |
| `educational-resource-searcher`, `token-usage-reporting` | Single-skill, no siblings. Fine as standalone skills; revisit if a "personal productivity" bundle forms. |
| `find-skills`, `hello-world` (`.agents/skills`) | External/demo. |
| Inline hooks in `settings.json` (mirror reminder, ruff) | Repo-specific. Mirror reminder can be deleted — mirroring is frozen. |
| `token_prediction_example.py`, `.github/skills`, `.cursor/skills` | Unrelated / legacy, untouched. |

## 4. Dependency graph (after split)

```
git-workflow  <──  qa-pipeline (source repo)  ──>  jira-toolkit
     ^                    │
     │                    └──>  agent-metrics
unit-test-generator (test-coverage-workflow-creator → git-workflow, soft)
api-test-design   (standalone; RTM handoffs internal)
web-qa-explorer   (soft: suggests jira-toolkit:bug-report-formatter for findings)
```

Cross-plugin links are **soft** (text mentions of `plugin:skill`). README of each consumer lists required plugins. No plugin loads another's files by path.

## 5. Per-plugin migration checklist

1. `git mv` skill/agent folders into `plugins/<name>/skills|agents/` (keeps history).
2. Rewrite paths: `.github/skills/…`, `.claude/skills/…`, `.claude/hooks/…`, `$CLAUDE_PROJECT_DIR/.claude/…` → `${CLAUDE_PLUGIN_ROOT}/…`. Grep must return zero hits for `\.github/skills|\.claude/(skills|agents|hooks)` inside `plugins/<name>/`.
3. Cross-skill mentions → namespaced `<plugin>:<skill>`.
4. Permissions → `allowed-tools` frontmatter; remove matching entries from `.claude/settings.json`.
5. Add `.claude-plugin/plugin.json` (name, description, version `1.0.0`, author, keywords) + `README.md`.
6. Register in `.claude-plugin/marketplace.json`.
7. Move/adjust tests; run `node --test` for that plugin's `scripts/__tests__`.
8. Install locally: `/plugin marketplace add ./` → `/plugin install <name>@ai-toolkit`; smoke-run one skill and one agent.
9. Delete the old `.claude/skills/<x>` copies (otherwise same skill loads twice — once bare, once namespaced).
10. Update `CLAUDE.md` skill-location table and root `README.md`.

## 6. Order of work

| Step | Plugin | Why this order |
|---|---|---|
| 1 | `git-workflow` | Most-used, fixes `.github` runtime dependency, others depend on it. |
| 2 | `unit-test-generator` | Closed group, low risk, proves the agents-in-plugin pattern. |
| 3 | `web-qa-explorer` | Proves the permission-rule change (R1). |
| 4 | `jira-toolkit` | Needs config refactor + test changes; also migrate MCP to v2. |
| 5 | `agent-metrics` | Hooks-in-plugin pattern. |
| 6 | `api-test-design`, `skill-authoring` | Simple moves. |
| 7 | `thinking-partner`, `docs-and-comms` | After licence check. |
| 8 | `unity-gamedev`, `web-kit` | Only if upstream has no marketplace. |

One PR per plugin.

## 7. Risks and open questions

- **R1 — permissions for sub-agents.** `et-*` agents rely on a project allow rule for one exact command. In a plugin the script lives under the plugin cache path, so the rule string changes. Options: (a) `allowed-tools: Bash(node:*)` on the skill — may not cover spawned agents; (b) README tells user to add `Bash(node *web-qa-explorer*/pw.mjs*)`. Verify on step 3 before committing to a pattern.
- **R2 — duplicate loading.** While both `.claude/skills/x` and `plugins/…/skills/x` exist, Claude sees two `x`. Delete the repo copy in the same PR as the move.
- **R3 — Jira tests assert demo values.** Must change together with the config refactor.
- **R4 — third-party redistribution.** 20+ skills are from other repos. Keep LICENSE + source attribution, or don't re-host.
- **R5 — `.github` / `.cursor` copies.** Git scripts there stay as-is for Copilot; after P1 they are no longer used by Claude. Settings allow-list entries pointing at `.github/skills/git-*` become dead → remove.
- **Q1** Rename `qa-jira-transition` → `jira-transition` when moved into `jira-toolkit`?
- **Q2** `owasp-security-check`: `web-kit` or `api-test-design`?
- **Q3** Should `test-coverage-workflow-creator` go to `unit-test-generator` (recommended) or `skill-authoring`?
