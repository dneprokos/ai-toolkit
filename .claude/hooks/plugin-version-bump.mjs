#!/usr/bin/env node
/**
 * Bumps a plugin's `version` in `plugins/<name>/.claude-plugin/plugin.json` when its files changed.
 *
 *   node .claude/hooks/plugin-version-bump.mjs --edit   # PostToolUse (Edit|Write|MultiEdit): the edited plugin only
 *   node .claude/hooks/plugin-version-bump.mjs --sweep  # Stop: every plugin (catches changes made through Bash)
 *   node .claude/hooks/plugin-version-bump.mjs --check  # print what would change, write nothing
 *
 * THE BASELINE is the branch point: `git merge-base HEAD <main|develop>` (falling back to HEAD). A plugin
 * gets at most one bump per branch, so a pull request ships one version step however many edits it
 * took. The hook is idempotent: once the version is ahead of the baseline's, nothing happens again
 * unless the level must rise (a patch bump becomes minor when a component is later added).
 *
 * THE LEVEL. `minor` when a component file was added or removed — a skill's SKILL.md, an agent, a
 * command, hooks/hooks.json, .mcp.json. `patch` for every other change. Never `major`: a breaking
 * change is a human decision, so set it by hand and the hook leaves a higher version alone.
 *
 * IGNORED: plugin.json itself, tests (`__tests__/`, `__fixtures__/`, `*.test.*`). A plugin that did not
 * exist at the baseline is new, and keeps the version it was created with.
 *
 * A marketplace entry (`.claude-plugin/marketplace.json`) that carries a `version` is kept equal.
 * The hook never fails the tool call or the stop: any error is reported and exit is 0.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ---------- pure logic (exported for tests) ----------

export function parseSemver(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(v ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareSemver(a, b) {
  const x = parseSemver(a);
  const y = parseSemver(b);
  if (!x || !y) return NaN;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

export function bumpSemver(v, level) {
  const p = parseSemver(v);
  if (!p) return null;
  if (level === "major") return `${p[0] + 1}.0.0`;
  if (level === "minor") return `${p[0]}.${p[1] + 1}.0`;
  return `${p[0]}.${p[1]}.${p[2] + 1}`;
}

/** Paths are relative to the plugin root, with forward slashes. */
export function isIgnored(path) {
  return (
    path === ".claude-plugin/plugin.json" ||
    /(^|\/)__tests__\//.test(path) ||
    /(^|\/)__fixtures__\//.test(path) ||
    /\.test\.[cm]?[jt]s$/.test(path)
  );
}

export function isComponent(path) {
  return (
    /^skills\/[^/]+\/SKILL\.md$/.test(path) ||
    /^agents\/[^/]+\.md$/.test(path) ||
    /^commands\/[^/]+\.md$/.test(path) ||
    path === "hooks/hooks.json" ||
    path === ".mcp.json"
  );
}

/**
 * changes: [{ status: "A"|"M"|"D"|"R"|..., path }] relative to the plugin root.
 * Returns null when nothing counts, else "minor" or "patch".
 */
export function classifyChanges(changes) {
  const counted = changes.filter((c) => !isIgnored(c.path));
  if (counted.length === 0) return null;
  const structural = counted.some((c) => (c.status === "A" || c.status === "D") && isComponent(c.path));
  return structural ? "minor" : "patch";
}

/**
 * Decide the new version. Returns { action: "bump", to } or { action: "none", reason }.
 */
export function decide({ baseVersion, currentVersion, level }) {
  if (!level) return { action: "none", reason: "no counted changes" };
  if (baseVersion == null) return { action: "none", reason: "new plugin" };
  const target = bumpSemver(baseVersion, level);
  if (!target) return { action: "none", reason: `baseline version not semver: ${baseVersion}` };
  if (!parseSemver(currentVersion)) return { action: "bump", to: target };
  if (compareSemver(currentVersion, target) >= 0) return { action: "none", reason: "already bumped" };
  return { action: "bump", to: target };
}

export function setVersionInJsonText(text, version) {
  const re = /("version"\s*:\s*")[^"]*(")/;
  if (re.test(text)) return text.replace(re, `$1${version}$2`);
  // No version key yet: add it after "name".
  return text.replace(/("name"\s*:\s*"[^"]*")(\s*,)/, `$1,\n  "version": "${version}"$2`);
}

// ---------- git and file system ----------

function git(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  return r.status === 0 ? r.stdout : null;
}

function repoRoot(start) {
  const out = git(start, ["rev-parse", "--show-toplevel"]);
  return out ? resolve(out.trim()) : null;
}

function baseRef(root) {
  for (const b of ["main", "origin/main", "develop", "origin/develop"]) {
    if (git(root, ["rev-parse", "--verify", "--quiet", b]) === null) continue;
    const mb = git(root, ["merge-base", "HEAD", b]);
    if (mb) return mb.trim();
  }
  return git(root, ["rev-parse", "--verify", "--quiet", "HEAD"]) ? "HEAD" : null;
}

function changesFor(root, base, plugin) {
  const dir = `plugins/${plugin}`;
  const out = [];
  const diff = git(root, ["diff", "--name-status", "--no-renames", base, "--", dir]) ?? "";
  for (const line of diff.split("\n")) {
    const [status, path] = line.split("\t");
    if (status && path) out.push({ status: status[0], path: path.slice(dir.length + 1) });
  }
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard", "--", dir]) ?? "";
  for (const path of untracked.split("\n")) if (path) out.push({ status: "A", path: path.slice(dir.length + 1) });
  return out;
}

function baseVersionOf(root, base, plugin) {
  const text = git(root, ["show", `${base}:plugins/${plugin}/.claude-plugin/plugin.json`]);
  if (text == null) return null;
  try {
    return JSON.parse(text).version ?? "0.0.0";
  } catch {
    return null;
  }
}

function syncMarketplace(root, plugin, version) {
  const p = join(root, ".claude-plugin", "marketplace.json");
  if (!existsSync(p)) return false;
  const text = readFileSync(p, "utf8");
  const data = JSON.parse(text);
  const entry = (data.plugins ?? []).find((e) => e.name === plugin);
  if (!entry || entry.version === undefined || entry.version === version) return false;
  entry.version = version;
  writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
  return true;
}

export function run({ root, plugins, write }) {
  const base = baseRef(root);
  if (!base) return [];
  const results = [];
  for (const plugin of plugins) {
    const manifest = join(root, "plugins", plugin, ".claude-plugin", "plugin.json");
    if (!existsSync(manifest)) continue;
    const text = readFileSync(manifest, "utf8");
    let current;
    try {
      current = JSON.parse(text).version;
    } catch {
      results.push({ plugin, error: "plugin.json is not valid JSON" });
      continue;
    }
    const level = classifyChanges(changesFor(root, base, plugin));
    const d = decide({ baseVersion: baseVersionOf(root, base, plugin), currentVersion: current, level });
    if (d.action !== "bump") continue;
    if (write) {
      writeFileSync(manifest, setVersionInJsonText(text, d.to));
      syncMarketplace(root, plugin, d.to);
    }
    results.push({ plugin, from: current, to: d.to, level });
  }
  return results;
}

function allPlugins(root) {
  const dir = join(root, "plugins");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, ".claude-plugin", "plugin.json")))
    .map((e) => e.name);
}

function pluginOfPath(root, filePath) {
  if (!filePath) return null;
  const rel = relative(root, resolve(root, filePath)).split(sep).join("/");
  const m = /^plugins\/([^/]+)\//.exec(rel);
  return m ? m[1] : null;
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function main() {
  const mode = process.argv[2] ?? "--sweep";
  let payload = {};
  if (mode !== "--check") {
    try {
      payload = JSON.parse(readStdin() || "{}");
    } catch {
      payload = {};
    }
  }
  const root = repoRoot(process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd());
  if (!root) return;

  let plugins;
  if (mode === "--edit") {
    const p = pluginOfPath(root, payload.tool_input?.file_path ?? payload.tool_input?.notebook_path);
    if (!p) return;
    plugins = [p];
  } else {
    plugins = allPlugins(root);
  }

  const results = run({ root, plugins, write: mode !== "--check" });
  if (results.length === 0) return;
  const lines = results.map((r) =>
    r.error ? `${r.plugin}: ${r.error}` : `${r.plugin} ${r.from} -> ${r.to} (${r.level})`,
  );
  const msg = `Plugin version ${mode === "--check" ? "would bump" : "bumped"}: ${lines.join("; ")}`;

  if (mode === "--check") {
    process.stdout.write(msg + "\n");
  } else if (mode === "--edit") {
    process.stdout.write(
      JSON.stringify({
        systemMessage: msg,
        hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `${msg}. plugin.json was updated by a hook; do not bump it again.` },
      }),
    );
  } else {
    process.stdout.write(JSON.stringify({ systemMessage: msg }));
  }
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    main();
  } catch (err) {
    process.stdout.write(JSON.stringify({ systemMessage: `plugin-version-bump failed: ${err.message}` }));
  }
  process.exit(0);
}
