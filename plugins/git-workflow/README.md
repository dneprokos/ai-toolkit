# git-workflow

Phased git workflow for Claude Code: create a branch from main/develop, commit with a Conventional Commits message, push, and open a GitHub pull request — each phase scripted in PowerShell with preview and dry-run modes. Includes a read-only change-analyst sub-agent and a SecretManagement setup for the GitHub token.

## Install

```text
/plugin marketplace add dneprokos/ai-toolkit
/plugin install git-workflow@ai-toolkit
```

From a local clone, run `/plugin marketplace add ./` in the repository root instead of the first line.

## Contents

| Kind | Name | What it does |
|---|---|---|
| skill | `git-workflow:git-branch-creator` | Create a new Git branch from the latest core branch (`main` or `develop`, whichever is available). |
| skill | `git-workflow:git-commit-creator` | Create a commit on the current Git branch from the collected repository changes. |
| skill | `git-workflow:git-pr-creator` | Create a pull request from the current branch to the core branch (`main` or `develop`, whichever exists on `origin`). |
| skill | `git-workflow:git-push-creator` | Push the current local branch to `origin` using the same branch name on the remote. |
| skill | `git-workflow:git-workflow-orchestrator` | Run a phased git workflow: create branch (optional), commit, push, and open a GitHub pull request. |
| skill | `git-workflow:windows-secretmanagement-setup` | Install and configure Windows Credential Manager style secret storage for PowerShell using SecretManagement and SecretStore. |
| agent | `git-workflow:git-change-analyst` | Reads the current Git working tree in an isolated context and returns a proposed Conventional Commits message plus the facts behind it — branch, base, the staged, unstaged and untracked file lists, and a secret-file warning — without staging, committing, pushing or opening anything. |

## Prerequisites

- PowerShell 7 (`pwsh`), `git`, and the GitHub CLI (`gh`) for pull requests.
- A GitHub token, resolved in this order: `GITHUB_TOKEN` / `GH_TOKEN`, SecretManagement secret `GitHubToken`
  (install with the `windows-secretmanagement-setup` skill), then `github-pr.local.json` at the project root
  (never commit it).

## Permissions

A plugin cannot add allow rules. To skip a prompt on every script call, allow them in your project's
`.claude/settings.json`:

```json
"allow": ["Bash(pwsh -NoProfile -File *git-workflow*)"]
```

## Notes

- `git-workflow-orchestrator` finds the other skills' scripts from its own location, so the plugin runs from
  the plugin cache.
- The `.github/skills/git-*` copies in this repository are the frozen Copilot versions; Claude Code uses this plugin.
