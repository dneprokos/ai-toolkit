/**
 * Tests for .claude/hooks/plugin-version-bump.mjs: the pure version logic, then the whole hook
 * against a throwaway git repository.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import {
  bumpSemver,
  classifyChanges,
  compareSemver,
  decide,
  setVersionInJsonText,
} from "../../.claude/hooks/plugin-version-bump.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const hook = resolve(here, "..", "..", ".claude", "hooks", "plugin-version-bump.mjs");

// ---------- pure logic ----------

test("bumpSemver steps each level and resets the lower parts", () => {
  assert.equal(bumpSemver("1.2.3", "patch"), "1.2.4");
  assert.equal(bumpSemver("1.2.3", "minor"), "1.3.0");
  assert.equal(bumpSemver("1.2.3", "major"), "2.0.0");
  assert.equal(bumpSemver("nope", "patch"), null);
});

test("compareSemver orders numerically, not as text", () => {
  assert.equal(compareSemver("1.10.0", "1.9.9"), 1);
  assert.equal(compareSemver("1.0.0", "1.0.0"), 0);
  assert.equal(compareSemver("0.9.0", "1.0.0"), -1);
});

test("classifyChanges ignores plugin.json and tests", () => {
  assert.equal(
    classifyChanges([
      { status: "M", path: ".claude-plugin/plugin.json" },
      { status: "M", path: "scripts/__tests__/a.test.mjs" },
      { status: "A", path: "scripts/__fixtures__/x.md" },
      { status: "M", path: "skills/s/scripts/bug.test.js" },
    ]),
    null,
  );
});

test("classifyChanges: edits are patch, an added or removed component is minor", () => {
  assert.equal(classifyChanges([{ status: "M", path: "skills/s/SKILL.md" }]), "patch");
  assert.equal(classifyChanges([{ status: "A", path: "skills/s/references/r.md" }]), "patch");
  assert.equal(classifyChanges([{ status: "A", path: "skills/new/SKILL.md" }]), "minor");
  assert.equal(classifyChanges([{ status: "D", path: "agents/old.md" }]), "minor");
  assert.equal(classifyChanges([{ status: "A", path: "hooks/hooks.json" }]), "minor");
});

test("decide bumps once, upgrades patch to minor, and leaves a hand-set higher version", () => {
  assert.deepEqual(decide({ baseVersion: "1.0.0", currentVersion: "1.0.0", level: "patch" }), { action: "bump", to: "1.0.1" });
  assert.equal(decide({ baseVersion: "1.0.0", currentVersion: "1.0.1", level: "patch" }).action, "none");
  assert.deepEqual(decide({ baseVersion: "1.0.0", currentVersion: "1.0.1", level: "minor" }), { action: "bump", to: "1.1.0" });
  assert.equal(decide({ baseVersion: "1.0.0", currentVersion: "2.0.0", level: "minor" }).action, "none");
  assert.equal(decide({ baseVersion: null, currentVersion: "1.0.0", level: "minor" }).reason, "new plugin");
  assert.equal(decide({ baseVersion: "1.0.0", currentVersion: "1.0.0", level: null }).action, "none");
});

test("setVersionInJsonText changes only the version and keeps the formatting", () => {
  const text = '{\n  "name": "p",\n  "version": "1.0.0",\n  "keywords": ["a"]\n}\n';
  assert.equal(setVersionInJsonText(text, "1.0.1"), text.replace("1.0.0", "1.0.1"));
  const noVersion = '{\n  "name": "p",\n  "description": "d"\n}\n';
  assert.equal(JSON.parse(setVersionInJsonText(noVersion, "0.1.0")).version, "0.1.0");
});

// ---------- the hook end to end ----------

function sh(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "pvb-"));
  sh(dir, "init", "-q", "-b", "main");
  sh(dir, "config", "user.email", "t@example.invalid");
  sh(dir, "config", "user.name", "t");
  sh(dir, "config", "core.autocrlf", "false");
  mkdirSync(join(dir, "plugins", "demo", ".claude-plugin"), { recursive: true });
  mkdirSync(join(dir, "plugins", "demo", "skills", "one"), { recursive: true });
  mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(join(dir, "plugins/demo/.claude-plugin/plugin.json"), '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n');
  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "---\nname: one\n---\nv1\n");
  writeFileSync(
    join(dir, ".claude-plugin/marketplace.json"),
    JSON.stringify({ name: "m", plugins: [{ name: "demo", source: "./plugins/demo", version: "1.0.0" }] }, null, 2) + "\n",
  );
  sh(dir, "add", "-A");
  sh(dir, "commit", "-q", "-m", "init");
  sh(dir, "checkout", "-q", "-b", "feature");
  return dir;
}

function fire(dir, mode, payload = {}) {
  const r = spawnSync("node", [hook, mode], {
    cwd: dir,
    input: JSON.stringify({ cwd: dir, ...payload }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

const version = (dir) => JSON.parse(readFileSync(join(dir, "plugins/demo/.claude-plugin/plugin.json"), "utf8")).version;
const marketVersion = (dir) => JSON.parse(readFileSync(join(dir, ".claude-plugin/marketplace.json"), "utf8")).plugins[0].version;

test("an edit to a skill bumps the patch once, and the marketplace entry follows", () => {
  const dir = repo();
  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "---\nname: one\n---\nv2\n");
  const out = fire(dir, "--edit", { tool_input: { file_path: join(dir, "plugins/demo/skills/one/SKILL.md") } });
  assert.match(JSON.parse(out).systemMessage, /demo 1\.0\.0 -> 1\.0\.1 \(patch\)/);
  assert.equal(version(dir), "1.0.1");
  assert.equal(marketVersion(dir), "1.0.1");

  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "---\nname: one\n---\nv3\n");
  assert.equal(fire(dir, "--edit", { tool_input: { file_path: join(dir, "plugins/demo/skills/one/SKILL.md") } }), "");
  assert.equal(version(dir), "1.0.1");
});

test("the Stop sweep catches an added skill (made outside Edit) as a minor bump", () => {
  const dir = repo();
  mkdirSync(join(dir, "plugins/demo/skills/two"), { recursive: true });
  writeFileSync(join(dir, "plugins/demo/skills/two/SKILL.md"), "---\nname: two\n---\n");
  fire(dir, "--sweep");
  assert.equal(version(dir), "1.1.0");
});

test("a committed bump on the branch is not bumped again", () => {
  const dir = repo();
  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "changed\n");
  fire(dir, "--sweep");
  sh(dir, "commit", "-qam", "change");
  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "changed again\n");
  fire(dir, "--sweep");
  assert.equal(version(dir), "1.0.1");
});

test("edits outside plugins, to tests only, or to a new plugin change nothing", () => {
  const dir = repo();
  writeFileSync(join(dir, "README.md"), "x\n");
  assert.equal(fire(dir, "--edit", { tool_input: { file_path: join(dir, "README.md") } }), "");
  mkdirSync(join(dir, "plugins/demo/scripts/__tests__"), { recursive: true });
  writeFileSync(join(dir, "plugins/demo/scripts/__tests__/a.test.mjs"), "x\n");
  mkdirSync(join(dir, "plugins/fresh/.claude-plugin"), { recursive: true });
  writeFileSync(join(dir, "plugins/fresh/.claude-plugin/plugin.json"), '{ "name": "fresh", "version": "0.1.0" }\n');
  assert.equal(fire(dir, "--sweep"), "");
  assert.equal(version(dir), "1.0.0");
});

test("--check reports without writing", () => {
  const dir = repo();
  writeFileSync(join(dir, "plugins/demo/skills/one/SKILL.md"), "changed\n");
  const r = spawnSync("node", [hook, "--check"], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  assert.match(r.stdout, /would bump: demo 1\.0\.0 -> 1\.0\.1/);
  assert.equal(version(dir), "1.0.0");
});
