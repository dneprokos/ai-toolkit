'use strict';

/**
 * Compute sprint health from a Jira export and write the report.
 *
 * Reads `.sprint-health/issues.json` (and `.sprint-health/changelogs.json` when
 * present) — both produced by the agent over MCP — and writes:
 *   .sprint-health/metrics.json              every number, for the dashboard
 *   .sprint-health/sprint-health-report.md   the written report
 * and prints a terminal summary.
 *
 * Nothing here contacts Jira; the export is the input.
 */

const {
  loadConfig,
  read,
  rel,
  writeOut,
  computeMetrics,
  changelogKeys,
  exportJql,
  exportFields,
  pct,
  bar,
  fmtUnit,
} = require('./lib');

const USAGE = `
Usage: node "${__filename}" [options]

  --issues <file>      export to read (default: <outDir>/issues.json)
  --changelogs <file>  changelog export (default: <outDir>/changelogs.json, optional)
  --sprint <id|name>   sprint to report on (default: the active sprint, else the last closed)
  --as-of <iso>        fix the clock, so progress and ageing are reproducible
  --jql                print the JQL and fields to fetch, then stop
  --changelog-keys     print the issue keys whose changelog makes the report exact, then stop
  --json               print metrics.json to stdout instead of the report
  --help

Typical run:
  1. node scripts/sprint-health.js --jql              # what to fetch
  2. <agent runs the JQL over MCP and writes issues.json>
  3. node scripts/sprint-health.js --changelog-keys   # optional: exact mode
  4. <agent runs getJiraIssue expand=changelog per key and writes changelogs.json>
  5. node scripts/sprint-health.js                    # report
`;

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return v;
    };
    switch (arg) {
      case '--issues': opts.issues = next(); break;
      case '--changelogs': opts.changelogs = next(); break;
      case '--sprint': opts.sprint = next(); break;
      case '--as-of': opts.asOf = next(); break;
      case '--jql': opts.jqlOnly = true; break;
      case '--changelog-keys': opts.keysOnly = true; break;
      case '--json': opts.json = true; break;
      case '--help': case '-h': opts.help = true; break;
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

/* ------------------------------------------------------------------ *
 * Markdown report
 * ------------------------------------------------------------------ */

const approxMark = (s) => (s.mode === 'approx' ? ' ≈' : '');

function renderReport(m) {
  const s = m.sprint;
  const u = s.unit;
  const L = [];
  const p = (x = '') => L.push(x);
  const isClosed = s.state === 'closed';

  p(`# Sprint health — ${s.name}`);
  p();
  p(`Project **${m.meta.project}**, sprint **${s.name}** (${s.state}), `
    + `${(s.startDate || '').slice(0, 10)} → ${(s.completeDate || s.endDate || '').slice(0, 10)}. `
    + `Measured in **${u === 'points' ? 'story points' : 'issue count'}**, as of ${m.meta.asOf.slice(0, 10)}.`);
  if (s.goal) {
    p();
    p(`> **Goal:** ${s.goal}`);
  }
  p();

  p(s.mode === 'exact'
    ? `**Mode: exact.** Every issue's changelog was read (${s.changelogCoverage.have}/${s.changelogCoverage.need}).`
    : `**Mode: approximate** (fields only, changelog for ${s.changelogCoverage.have}/${s.changelogCoverage.need} issues). `
      + 'Figures marked ≈ are estimates: commitment counts every issue created before the sprint started, '
      + 'added scope is a lower bound, removed scope is unknown, cycle time is lead time.');
  p();

  p('## Headline');
  p();
  p('| Metric | Value |');
  p('|---|---|');
  if (isClosed) {
    p(`| **Say/do** | **${pct(s.sayDo)}**${approxMark(s)} — ${fmtUnit(s.completedFromCommitment[u], u)} of ${fmtUnit(s.committed[u], u)} committed — **${s.status}** (target ${pct(m.meta.targets.sayDo)}) |`);
  } else {
    p(`| **Progress** | **${pct(s.progress.doneShare)}** done with ${pct(s.progress.elapsed)} of the time gone — **${s.status}**`
      + `${s.progress.daysLeft !== null ? `, ${s.progress.daysLeft} day(s) left` : ''} |`);
  }
  p(`| Committed | ${fmtUnit(s.committed[u], u)}${approxMark(s)} |`);
  p(`| Completed | ${fmtUnit(s.completed[u], u)} (${fmtUnit(s.completedFromCommitment[u], u)} of it committed) |`);
  p(`| Added after start | ${fmtUnit(s.added[u], u)}${s.mode === 'approx' ? ' ≈ (lower bound)' : ''} |`);
  p(`| Removed after start | ${s.mode === 'exact' ? fmtUnit(s.removed[u], u) : 'unknown without changelog'} |`);
  p(`| Scope change | ${pct(s.scopeChange)}${approxMark(s)} of commitment (target ≤ ${pct(m.meta.targets.scopeChange)}) |`);
  if (isClosed) p(`| Carried out | ${fmtUnit(s.carriedOut[u], u)} — ${pct(s.carryoverRate)} of final scope (target ≤ ${pct(m.meta.targets.carryover)}) |`);
  p(`| Carried in from earlier sprints | ${fmtUnit(s.carriedIn[u], u)} |`);
  p(`| Cycle time | median ${s.cycleTime.medianDays ?? '—'} d, 85th percentile ${s.cycleTime.p85Days ?? '—'} d (${s.cycleTime.method}, ${s.cycleTime.n} issue(s)) |`);
  p();

  if (s.goal && isClosed) {
    p('_Say/do measures the plan, not the goal. Whether the goal was met is for the team to say._');
    p();
  }

  if (!isClosed && s.progress.atRisk.length) {
    p('## At risk');
    p();
    p('Open items that are flagged, blocked, or not started with half the sprint gone.');
    p();
    p('| Key | Reason | Status | Points | Summary |');
    p('|---|---|---|---:|---|');
    for (const i of s.progress.atRisk) p(`| ${i.key} | ${i.reason} | ${i.status} | ${i.points ?? '—'} | ${i.summary} |`);
    p();
  }

  if (s.blocked.length && isClosed) {
    p('## Blocked at the end');
    p();
    for (const i of s.blocked) p(`- ${i.key} (${i.reason}) — ${i.summary}`);
    p();
  }

  p('## By type');
  p();
  p('| Type | Done | Total | Points |');
  p('|---|---:|---:|---:|');
  for (const t of s.byType) p(`| ${t.name} | ${t.done} | ${t.total} | ${t.points} |`);
  p();

  p('## Trend');
  p();
  if (!m.trend.enough) {
    p(`_${m.trend.rows.length} closed sprint(s) in the export; a trend needs ${m.trend.minSprints}._`);
  } else {
    p(`Last ${m.trend.rows.length} closed sprints, ${m.trend.method}, in ${m.trend.unit}. `
      + `Average velocity ${m.trend.averageVelocity}, median say/do ${pct(m.trend.medianSayDo)}.`);
    p();
    p('| Sprint | Committed | Completed | Say/do | Added | Carried out |');
    p('|---|---:|---:|---:|---:|---:|');
    for (const r of m.trend.rows) {
      p(`| ${r.name} | ${r.committed} | ${r.completed} | ${pct(r.sayDo)} | ${r.added} | ${r.carriedOut} |`);
    }
  }
  p();

  p('## Every issue');
  p();
  p('| Key | Type | Status | Points | Tags | Summary |');
  p('|---|---|---|---:|---|---|');
  for (const i of s.issues) p(`| ${i.key} | ${i.type} | ${i.status} | ${i.points ?? '—'} | ${i.tags.join(', ')} | ${i.summary} |`);
  p();

  const dq = s.dataQuality;
  if (dq.unestimated.length || dq.unassigned.length) {
    p('## Data quality');
    p();
    if (dq.unestimated.length) {
      p(`- **${dq.unestimated.length} unestimated** (${pct(1 - s.estimatedShare)} of scope): ${dq.unestimated.join(', ')}. `
        + (u === 'points' ? 'They add nothing to any points figure above.' : 'Too few estimates for points, so this report counts issues.'));
    }
    if (dq.unassigned.length) p(`- **${dq.unassigned.length} open and unassigned:** ${dq.unassigned.join(', ')}.`);
    p();
  }

  p('## How to read this');
  p();
  p('- This measures how the plan held, not how well people worked. Never rank individuals or compare teams on it.');
  p('- A high say/do can come from removing scope mid-sprint. Read it beside scope removed — known only in exact mode.');
  p('- Points are estimates, not value. Velocity is comparable only within one team, over time.');
  p('- Sub-tasks are excluded, as in Jira\'s own sprint report.');
  p();
  p(`Source: \`${m.meta.jql || 'unknown JQL'}\`${m.meta.fetchedAt ? `, fetched ${m.meta.fetchedAt}` : ''}.`);

  return L.join('\n');
}

/* ------------------------------------------------------------------ *
 * Terminal summary
 * ------------------------------------------------------------------ */

function renderTerminal(m) {
  const s = m.sprint;
  const u = s.unit;
  const L = [];
  const p = (x = '') => L.push(x);
  const pad = (x, n) => String(x).padEnd(n);

  p('');
  p(`  SPRINT HEALTH — ${m.meta.project} · ${s.name} (${s.state})`);
  p('  ' + '─'.repeat(58));
  p(`  Mode         ${s.mode}${s.mode === 'approx' ? ' (≈ fields only)' : ''} · unit ${u}`);
  p('');
  if (s.state === 'closed') {
    p(`  Say/do       ${pct(s.sayDo)}  — ${s.status}`);
    p(`  ${bar(s.sayDo)}`);
  } else {
    p(`  Done         ${pct(s.progress.doneShare)}  — ${s.status}`);
    p(`  ${bar(s.progress.doneShare)}`);
    p(`  Time gone    ${pct(s.progress.elapsed)}${s.progress.daysLeft !== null ? `  (${s.progress.daysLeft}d left)` : ''}`);
    p(`  ${bar(s.progress.elapsed)}`);
  }
  p('');
  p(`  Committed    ${fmtUnit(s.committed[u], u)}`);
  p(`  Completed    ${fmtUnit(s.completed[u], u)}`);
  p(`  Added        ${fmtUnit(s.added[u], u)}${s.mode === 'approx' ? ' (lower bound)' : ''}`);
  p(`  Removed      ${s.mode === 'exact' ? fmtUnit(s.removed[u], u) : 'unknown'}`);
  if (s.state === 'closed') p(`  Carried out  ${fmtUnit(s.carriedOut[u], u)}`);
  p(`  Cycle time   median ${s.cycleTime.medianDays ?? '—'}d · p85 ${s.cycleTime.p85Days ?? '—'}d`);
  p('');

  if (s.progress && s.progress.atRisk.length) {
    p(`  At risk: ${s.progress.atRisk.length}`);
    for (const i of s.progress.atRisk.slice(0, 5)) p(`    ${pad(i.key, 11)} ${pad(i.reason.slice(0, 24), 25)} ${i.summary.slice(0, 36)}`);
    p('');
  }

  if (m.trend.enough) {
    p(`  Trend (${m.trend.unit}) — avg velocity ${m.trend.averageVelocity}, median say/do ${pct(m.trend.medianSayDo)}`);
    for (const r of m.trend.rows) p(`    ${pad(r.name.slice(0, 18), 19)} ${bar(r.sayDo, 12)} ${pad(pct(r.sayDo), 5)} ${r.completed}/${r.committed}`);
    p('');
  }

  if (s.dataQuality.unestimated.length) {
    p(`  ⚠ ${s.dataQuality.unestimated.length} issue(s) unestimated.`);
    p('');
  }
  if (s.mode === 'approx') {
    p('  ⓘ Approximate. Run --changelog-keys and fetch changelogs for exact scope change.');
    p('');
  }
  return L.join('\n');
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

function loadJson(file, what, required) {
  const raw = read(file);
  if (!raw) {
    if (required) throw new Error(`No ${what} at ${file}. Run with --jql to get the query, fetch it over MCP, and write the result there.`);
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`${rel(file)} is not valid JSON: ${err.message}`);
  }
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const config = loadConfig();

  if (opts.jqlOnly) {
    process.stdout.write(
      `Run this over MCP (searchJiraIssuesUsingJql, maxResults 100, page with nextPageToken), then write the result to ${config.paths.issues}:\n\n`
      + `  cloudId: ${config.cloudId}\n`
      + `  jql:     ${exportJql(config, opts)}\n`
      + `  fields:  ${JSON.stringify(exportFields(config))}\n\n`
      + 'Write it as {"fetchedAt": "<iso>", "jql": "<jql>", "issues": [ ...every page\'s issues... ]}.\n'
    );
    return 0;
  }

  const payload = loadJson(opts.issues || config.paths.issues, 'export', true);
  const issues = Array.isArray(payload) ? payload : payload.issues;
  if (!Array.isArray(issues)) throw new Error('The export has no "issues" array.');
  if (!issues.length) throw new Error('The export contains no issues — nothing to measure.');

  if (opts.keysOnly) {
    const k = changelogKeys(issues, config, opts);
    if (k.overCap) {
      process.stdout.write(
        `${k.sprint.name} has ${k.total} issues, over the changelog cap of ${k.cap}. `
        + 'The report stays approximate; raise changelogCap in the config to fetch them anyway.\n'
      );
      return 0;
    }
    process.stdout.write(
      `For exact mode on ${k.sprint.name}, run getJiraIssue with expand "changelog" and fields ["summary"] for each of these ${k.total} keys:\n\n`
      + `  ${k.keys.join(' ')}\n\n`
      + `Write ${config.paths.changelogs} as {"fetchedAt": "<iso>", "issues": [ {"key": "...", "changelog": {"histories": [...]}} ]}.\n`
    );
    return 0;
  }

  const changelogs = loadJson(opts.changelogs || config.paths.changelogs, 'changelogs', false);
  const metrics = computeMetrics(issues, config, {
    asOf: opts.asOf,
    sprint: opts.sprint,
    changelogs,
    jql: payload.jql,
    fetchedAt: payload.fetchedAt,
  });

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n`);
    return 0;
  }

  const metricsPath = writeOut(config, 'metrics.json', metrics);
  const reportPath = writeOut(config, 'sprint-health-report.md', renderReport(metrics));
  process.stdout.write(`${renderTerminal(metrics)}\n`);
  process.stdout.write(`  Report  ${reportPath}\n  Metrics ${metricsPath}\n`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { parseArgs, renderReport, renderTerminal, main };
