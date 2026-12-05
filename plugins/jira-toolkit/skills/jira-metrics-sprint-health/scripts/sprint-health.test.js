'use strict';

/**
 * Sprint-health tests. Node built-in runner, no dependency, hand-built exports
 * and a pinned clock — never the live project.
 *
 *   node --test plugins/jira-toolkit/skills/jira-metrics-sprint-health/scripts/sprint-health.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const lib = require('./lib');
const { renderReport, renderTerminal, parseArgs } = require('./sprint-health');
const dash = require('./build-dashboard');

const baseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
const cfg = (over = {}) => ({ ...baseConfig, ...over, targets: { ...baseConfig.targets, ...(over.targets || {}) } });

const ASOF = '2026-11-19T09:00:00.000Z';
const FETCHED = '2026-11-19T08:00:00.000Z';

/* ------------------------------------------------------------------ *
 * Fixture
 * ------------------------------------------------------------------ */

const S = {
  1: { id: 1, name: 'SCRUM Sprint 1', state: 'closed', boardId: 1, goal: '', startDate: '2026-10-01T09:00:00.000Z', endDate: '2026-10-15T09:00:00.000Z', completeDate: '2026-10-15T09:30:00.000Z' },
  2: { id: 2, name: 'SCRUM Sprint 2', state: 'closed', boardId: 1, goal: '', startDate: '2026-10-15T09:00:00.000Z', endDate: '2026-10-29T09:00:00.000Z', completeDate: '2026-10-29T09:30:00.000Z' },
  3: { id: 3, name: 'SCRUM Sprint 3', state: 'closed', boardId: 1, goal: 'Ship search', startDate: '2026-10-29T09:00:00.000Z', endDate: '2026-11-12T09:00:00.000Z', completeDate: '2026-11-12T09:30:00.000Z' },
  4: { id: 4, name: 'SCRUM Sprint 4', state: 'active', boardId: 1, goal: '', startDate: '2026-11-12T09:00:00.000Z', endDate: '2026-11-26T09:00:00.000Z' },
  5: { id: 5, name: 'SCRUM Sprint 5', state: 'future', boardId: 1, goal: '' },
};

const CAT = { new: 'To Do', indeterminate: 'In Progress', done: 'Done' };

function issue(key, o = {}) {
  const cat = o.cat || 'new';
  return {
    key,
    fields: {
      summary: o.summary || `Summary of ${key}`,
      issuetype: { name: o.type || 'Story' },
      status: { name: o.status || CAT[cat], statusCategory: { key: cat } },
      assignee: o.assignee === null ? null : { displayName: o.assignee || 'Ann' },
      created: o.created || '2026-09-20T10:00:00.000Z',
      resolutiondate: cat === 'done' ? o.done : null,
      statuscategorychangedate: o.done || null,
      issuelinks: (o.blockedBy || []).map((b) => ({
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: { key: b.key, fields: { status: { statusCategory: { key: b.cat || 'new' } } } },
      })),
      customfield_10020: (o.sprints || []).map((id) => S[id]),
      customfield_10016: o.points === undefined ? null : o.points,
      customfield_10021: o.flagged ? [{ value: 'Impediment' }] : null,
    },
  };
}

const ISSUES = [
  issue('SCRUM-1', { points: 5, sprints: [1], cat: 'done', done: '2026-10-10T12:00:00.000Z' }),
  issue('SCRUM-2', { points: 3, sprints: [2], cat: 'done', done: '2026-10-20T12:00:00.000Z' }),
  issue('SCRUM-10', { points: 5, sprints: [3], cat: 'done', done: '2026-11-05T12:00:00.000Z', created: '2026-10-20T10:00:00.000Z' }),
  issue('SCRUM-11', { points: 3, sprints: [3], cat: 'done', done: '2026-11-10T12:00:00.000Z' }),
  issue('SCRUM-12', { points: 8, sprints: [3, 4], cat: 'indeterminate', flagged: true }),
  issue('SCRUM-13', { type: 'Bug', points: 2, sprints: [3], cat: 'done', done: '2026-11-08T12:00:00.000Z', created: '2026-11-02T10:00:00.000Z' }),
  issue('SCRUM-14', { points: 2, sprints: [2, 3], cat: 'done', done: '2026-11-03T12:00:00.000Z' }),
  issue('SCRUM-15', { type: 'Sub-task', points: 1, sprints: [3], cat: 'done', done: '2026-11-04T12:00:00.000Z' }),
  issue('SCRUM-20', { points: 5, sprints: [4], cat: 'done', done: '2026-11-15T09:00:00.000Z' }),
  issue('SCRUM-21', { points: 3, sprints: [4], cat: 'new', created: '2026-10-30T10:00:00.000Z' }),
  issue('SCRUM-22', { type: 'Task', sprints: [4], cat: 'indeterminate', created: '2026-11-14T10:00:00.000Z', assignee: null, blockedBy: [{ key: 'SCRUM-99' }, { key: 'SCRUM-98', cat: 'done' }] }),
  issue('SCRUM-30', { points: 2, sprints: [5], cat: 'new', created: '2026-11-01T10:00:00.000Z' }),
];

const sprintChange = (at, from, to) => ({ created: at, items: [{ field: 'Sprint', fieldId: 'customfield_10020', from, to }] });
const statusChange = (at, from, to) => ({ created: at, items: [{ field: 'status', fromString: from, toString: to }] });

const CHANGELOGS = {
  fetchedAt: FETCHED,
  issues: [
    { key: 'SCRUM-12', changelog: { histories: [sprintChange('2026-10-28T10:00:00.000Z', '', '3'), sprintChange('2026-11-12T09:30:00.000Z', '3', '3, 4')] } },
    { key: 'SCRUM-20', changelog: { histories: [
      sprintChange('2026-11-11T10:00:00.000Z', '', '4'),
      statusChange('2026-11-13T09:00:00.000Z', 'To Do', 'In Progress'),
      statusChange('2026-11-15T09:00:00.000Z', 'In Progress', 'Done'),
    ] } },
    // Created before the sprint, pulled in a day after it started.
    { key: 'SCRUM-21', changelog: { histories: [sprintChange('2026-11-13T10:00:00.000Z', '', '4')] } },
    { key: 'SCRUM-22', changelog: { histories: [sprintChange('2026-11-14T10:05:00.000Z', '', '4')] } },
    // Committed, then moved to the next sprint mid-way.
    { key: 'SCRUM-30', changelog: { histories: [sprintChange('2026-11-12T08:00:00.000Z', '', '4'), sprintChange('2026-11-14T12:00:00.000Z', '4', '5')] } },
  ],
};

const run = (over = {}, ctx = {}) => lib.computeMetrics(ISSUES, cfg(over), { asOf: ASOF, fetchedAt: FETCHED, jql: 'project = SCRUM', ...ctx });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);

/* ------------------------------------------------------------------ *
 * Parsing
 * ------------------------------------------------------------------ */

test('parseSprint reads Jira Cloud objects', () => {
  const s = lib.parseSprint(S[3]);
  assert.equal(s.id, 3);
  assert.equal(s.state, 'closed');
  assert.equal(s.goal, 'Ship search');
});

test('parseSprint reads legacy greenhopper strings', () => {
  const s = lib.parseSprint('com.atlassian.greenhopper.service.sprint.Sprint@1a2b[id=7,rapidViewId=2,state=ACTIVE,name=Team Sprint 7,goal=<null>,startDate=2026-11-01T09:00:00.000Z,endDate=2026-11-15T09:00:00.000Z,completeDate=<null>]');
  assert.equal(s.id, 7);
  assert.equal(s.boardId, 2);
  assert.equal(s.state, 'active');
  assert.equal(s.name, 'Team Sprint 7');
  assert.equal(s.goal, '');
  assert.equal(s.completeDate, null);
});

test('parseSprint rejects junk', () => {
  assert.equal(lib.parseSprint(null), null);
  assert.equal(lib.parseSprint('no id here'), null);
});

test('idList parses changelog sprint values', () => {
  assert.deepEqual(lib.idList('3, 4'), [3, 4]);
  assert.deepEqual(lib.idList(''), []);
  assert.deepEqual(lib.idList(null), []);
});

test('normalizeIssue flattens points, flag, blockers and doneAt', () => {
  const i = lib.normalizeIssue(ISSUES.find((x) => x.key === 'SCRUM-22'), cfg());
  assert.equal(i.points, null);
  assert.equal(i.flagged, false);
  assert.deepEqual(i.blockedBy, ['SCRUM-99'], 'a done blocker no longer blocks');
  assert.equal(i.assignee, null);
  const d = lib.normalizeIssue(ISSUES.find((x) => x.key === 'SCRUM-20'), cfg());
  assert.equal(d.done, true);
  assert.equal(d.doneAt, '2026-11-15T09:00:00.000Z');
  assert.equal(lib.normalizeIssue(ISSUES.find((x) => x.key === 'SCRUM-12'), cfg()).flagged, true);
});

test('normalizeIssue passes a flat record through', () => {
  const flat = { key: 'X-1', sprints: [], type: 'Story' };
  assert.equal(lib.normalizeIssue(flat, cfg()), flat);
});

test('indexChangelogs accepts a list, a wrapper and a keyed object', () => {
  const c = cfg();
  assert.equal(lib.indexChangelogs(CHANGELOGS, c).size, 5);
  assert.equal(lib.indexChangelogs(CHANGELOGS.issues, c).size, 5);
  const keyed = lib.indexChangelogs({ 'SCRUM-12': CHANGELOGS.issues[0].changelog }, c);
  assert.equal(keyed.get('SCRUM-12').sprintChanges.length, 2);
  assert.equal(lib.indexChangelogs(null, c).size, 0);
});

/* ------------------------------------------------------------------ *
 * Membership
 * ------------------------------------------------------------------ */

test('inSprintAt replays sprint changes', () => {
  const c = cfg();
  const i = lib.normalizeIssue(ISSUES.find((x) => x.key === 'SCRUM-30'), c);
  const log = lib.indexChangelogs(CHANGELOGS, c).get('SCRUM-30');
  assert.equal(lib.inSprintAt(i, log, 4, Date.parse('2026-11-12T10:00:00.000Z')), true);
  assert.equal(lib.inSprintAt(i, log, 4, Date.parse('2026-11-15T00:00:00.000Z')), false);
  assert.equal(lib.inSprintAt(i, log, 5, Date.parse('2026-11-15T00:00:00.000Z')), true);
});

test('inSprintAt without changes uses the current field, but never before creation', () => {
  const i = lib.normalizeIssue(ISSUES.find((x) => x.key === 'SCRUM-13'), cfg());
  assert.equal(lib.inSprintAt(i, null, 3, Date.parse('2026-11-05T00:00:00.000Z')), true);
  assert.equal(lib.inSprintAt(i, null, 3, Date.parse('2026-10-30T00:00:00.000Z')), false);
});

/* ------------------------------------------------------------------ *
 * Sprint selection
 * ------------------------------------------------------------------ */

test('selectSprint defaults to the single active sprint', () => {
  const sprints = lib.sprintsIn(ISSUES.map((i) => lib.normalizeIssue(i, cfg())), cfg());
  assert.equal(lib.selectSprint(sprints).id, 4);
});

test('selectSprint finds by id or by name, case-insensitive', () => {
  const sprints = lib.sprintsIn(ISSUES.map((i) => lib.normalizeIssue(i, cfg())), cfg());
  assert.equal(lib.selectSprint(sprints, '3').id, 3);
  assert.equal(lib.selectSprint(sprints, 'scrum sprint 2').id, 2);
  assert.throws(() => lib.selectSprint(sprints, 'nope'), /not in the export/);
});

test('selectSprint falls back to the latest closed sprint', () => {
  const sprints = [S[1], S[3], S[2]].map(lib.parseSprint);
  assert.equal(lib.selectSprint(sprints).id, 3);
});

test('selectSprint refuses to guess between two active sprints', () => {
  const sprints = [S[4], { ...S[4], id: 9, name: 'Other board' }].map(lib.parseSprint);
  assert.throws(() => lib.selectSprint(sprints), /2 active sprints/);
});

test('sprintsIn filters by boardId when configured', () => {
  const issues = [lib.normalizeIssue(issue('X-1', { sprints: [3] }), cfg()), { key: 'X-2', type: 'Story', sprints: [lib.parseSprint({ ...S[4], id: 40, boardId: 2 })] }];
  assert.deepEqual(lib.sprintsIn(issues, cfg({ boardId: 1 })).map((s) => s.id), [3]);
  assert.equal(lib.sprintsIn(issues, cfg()).length, 2);
});

/* ------------------------------------------------------------------ *
 * Closed sprint, approximate
 * ------------------------------------------------------------------ */

test('closed sprint: commitment, completion and say/do from fields', () => {
  const s = run({}, { sprint: '3' }).sprint;
  assert.equal(s.mode, 'approx');
  assert.equal(s.unit, 'points');
  assert.deepEqual(s.committed, { count: 4, points: 18 });
  assert.deepEqual(s.added, { count: 1, points: 2 });
  assert.deepEqual(s.removed, { count: null, points: null });
  assert.deepEqual(s.completed, { count: 4, points: 12 });
  assert.deepEqual(s.completedFromCommitment, { count: 3, points: 10 });
  close(s.sayDo, 10 / 18);
  close(s.scopeChange, 2 / 18);
  assert.equal(s.status, 'well below target');
});

test('closed sprint: carry-over out and in', () => {
  const s = run({}, { sprint: '3' }).sprint;
  assert.deepEqual(s.carriedOut, { count: 1, points: 8 });
  close(s.carryoverRate, 8 / 20);
  assert.deepEqual(s.carriedIn, { count: 1, points: 2 });
  const row = s.issues.find((i) => i.key === 'SCRUM-12');
  assert.ok(row.tags.includes('carried-out → SCRUM Sprint 4'));
});

test('an issue done after its sprint closed counts as carried out of that sprint', () => {
  const s = run({}, { sprint: '2' }).sprint;
  assert.deepEqual(s.completed, { count: 1, points: 3 });
  assert.deepEqual(s.carriedOut, { count: 1, points: 2 });
  close(s.sayDo, 3 / 5);
});

test('sub-tasks are excluded', () => {
  const s = run({}, { sprint: '3' }).sprint;
  assert.ok(!s.issues.some((i) => i.key === 'SCRUM-15'));
});

test('status bands follow the targets', () => {
  assert.equal(run({}, { sprint: '1' }).sprint.status, 'on target');
  assert.equal(run({ targets: { sayDo: 0.9, warnAt: 0.55 } }, { sprint: '2' }).sprint.status, 'below target');
});

test('lead time is the approximate cycle time', () => {
  const s = run({}, { sprint: '3' }).sprint;
  assert.match(s.cycleTime.method, /lead time/);
  assert.equal(s.cycleTime.n, 4);
  // 6.1, 16.1, 44.1, 51.1 days → median (16.08 + 44.08) / 2
  assert.equal(s.cycleTime.medianDays, 30.1);
});

/* ------------------------------------------------------------------ *
 * Active sprint
 * ------------------------------------------------------------------ */

test('active sprint: progress against elapsed time', () => {
  const s = run().sprint;
  assert.equal(s.id, 4);
  assert.equal(s.mode, 'approx');
  close(s.progress.elapsed, 0.5);
  close(s.progress.doneShare, 5 / 16);
  assert.equal(s.progress.daysLeft, 7);
  assert.equal(s.status, 'slightly behind');
  assert.equal(s.carryoverRate, null);
});

test('active sprint: at-risk items carry their reason', () => {
  const risk = Object.fromEntries(run().sprint.progress.atRisk.map((r) => [r.key, r.reason]));
  assert.deepEqual(risk, { 'SCRUM-12': 'flagged', 'SCRUM-21': 'not started', 'SCRUM-22': 'blocked by SCRUM-99' });
});

test('approximate mode misses an old issue pulled in after the start', () => {
  const s = run().sprint;
  assert.deepEqual(s.committed, { count: 3, points: 16 });
  assert.deepEqual(s.added, { count: 1, points: 0 });
});

test('data quality lists unestimated and unassigned issues', () => {
  const dq = run().sprint.dataQuality;
  assert.deepEqual(dq.unestimated, ['SCRUM-22']);
  assert.deepEqual(dq.unassigned, ['SCRUM-22']);
});

test('the unit falls back to count when too few issues are estimated', () => {
  const s = run({ targets: { minEstimatedShare: 0.9 } }).sprint;
  assert.equal(s.unit, 'count');
  close(s.progress.doneShare, 1 / 4);
});

/* ------------------------------------------------------------------ *
 * Exact mode
 * ------------------------------------------------------------------ */

test('exact mode reads commitment, added and removed from the changelog', () => {
  const s = run({}, { changelogs: CHANGELOGS }).sprint;
  assert.equal(s.mode, 'exact');
  assert.deepEqual(s.changelogCoverage, { have: 4, need: 4 });
  assert.deepEqual(s.committed, { count: 3, points: 15 });
  assert.deepEqual(s.added, { count: 2, points: 3 });
  assert.deepEqual(s.removed, { count: 1, points: 2 });
  close(s.scopeChange, 5 / 15);
  assert.ok(s.issues.find((i) => i.key === 'SCRUM-30').tags.includes('removed'));
});

test('exact mode measures cycle time from the first move out of to-do', () => {
  const s = run({}, { changelogs: CHANGELOGS }).sprint;
  assert.match(s.cycleTime.method, /in progress/);
  assert.equal(s.cycleTime.medianDays, 2);
});

test('partial changelog coverage stays approximate', () => {
  const partial = { issues: CHANGELOGS.issues.slice(0, 2) };
  const s = run({}, { changelogs: partial }).sprint;
  assert.equal(s.mode, 'approx');
  assert.deepEqual(s.changelogCoverage, { have: 2, need: 4 });
});

/* ------------------------------------------------------------------ *
 * Trend
 * ------------------------------------------------------------------ */

test('trend covers closed sprints oldest first', () => {
  const t = run().trend;
  assert.equal(t.enough, true);
  assert.deepEqual(t.rows.map((r) => r.id), [1, 2, 3]);
  close(t.rows[0].sayDo, 1);
  close(t.rows[1].sayDo, 0.6);
  close(t.rows[2].sayDo, 10 / 18);
  assert.equal(t.averageVelocity, Math.round(((5 + 3 + 12) / 3) * 10) / 10);
  close(t.medianSayDo, 0.6);
});

test('trend is suppressed below the minimum', () => {
  assert.equal(run({ targets: { minSprintsForTrend: 4 } }).trend.enough, false);
});

test('trend keeps only the last N sprints', () => {
  assert.deepEqual(run({ trendSprints: 2 }).trend.rows.map((r) => r.id), [2, 3]);
});

test('sprints older than the fetch window are dropped from the trend', () => {
  // (6 + 1) × 5 days back from the fetch reaches 2026-10-15T08:00 — after
  // Sprint 1 started, before Sprint 2 did.
  const t = run({ sprintLengthDays: 5 }).trend;
  assert.deepEqual(t.rows.map((r) => r.id), [2, 3]);
});

/* ------------------------------------------------------------------ *
 * Export helpers
 * ------------------------------------------------------------------ */

test('exportJql covers open sprints and the closed-sprint window', () => {
  const jql = lib.exportJql(cfg());
  assert.match(jql, /^project = SCRUM AND \(/);
  assert.match(jql, /sprint in openSprints\(\)/);
  assert.match(jql, /sprint in closedSprints\(\) AND updated >= -98d/);
  assert.match(lib.exportJql(cfg(), { sprint: '42' }), /OR sprint = 42\)/);
  assert.doesNotMatch(lib.exportJql(cfg(), { sprint: 'Sprint 4' }), /sprint = Sprint/);
});

test('exportFields requests every field the metrics read', () => {
  const f = lib.exportFields(cfg());
  for (const k of ['statuscategorychangedate', 'issuelinks', 'customfield_10020', 'customfield_10016', 'customfield_10021']) {
    assert.ok(f.includes(k), k);
  }
});

test('changelogKeys lists the selected sprint and respects the cap', () => {
  const k = lib.changelogKeys(ISSUES, cfg());
  assert.deepEqual(k.keys, ['SCRUM-12', 'SCRUM-20', 'SCRUM-21', 'SCRUM-22']);
  const capped = lib.changelogKeys(ISSUES, cfg({ changelogCap: 2 }));
  assert.equal(capped.overCap, true);
  assert.deepEqual(capped.keys, []);
});

test('percentile uses nearest rank', () => {
  assert.equal(lib.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 85), 9);
  assert.equal(lib.percentile([], 85), null);
});

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

test('parseArgs reads flags and rejects unknown ones', () => {
  assert.deepEqual(parseArgs(['--sprint', '3', '--json']), { sprint: '3', json: true });
  assert.throws(() => parseArgs(['--bogus']), /Unknown flag/);
  assert.throws(() => parseArgs(['--sprint']), /needs a value/);
});

test('report names the mode and marks approximations', () => {
  const md = renderReport(run({}, { sprint: '3' }));
  assert.match(md, /Mode: approximate/);
  assert.match(md, /\*\*Say\/do\*\* \| \*\*56%\*\* ≈/);
  assert.match(md, /> \*\*Goal:\*\* Ship search/);
  assert.match(md, /carried-out → SCRUM Sprint 4/);
  const exact = renderReport(run({}, { changelogs: CHANGELOGS }));
  assert.match(exact, /Mode: exact/);
  assert.match(exact, /## At risk/);
});

test('terminal summary prints for active and closed sprints', () => {
  assert.match(renderTerminal(run()), /Time gone/);
  assert.match(renderTerminal(run({}, { sprint: '3' })), /Say\/do/);
});

test('dashboard renders with no leftover placeholders and escapes summaries', () => {
  const hostile = [...ISSUES, issue('SCRUM-40', { points: 1, sprints: [4], summary: '<script>alert(1)</script>' })];
  const m = lib.computeMetrics(hostile, cfg(), { asOf: ASOF, fetchedAt: FETCHED });
  const html = dash.buildDashboard(m, cfg());
  assert.doesNotMatch(html, /\{\{\w+\}\}/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert/);
});

test('dashboard shows the say/do target only for a closed sprint', () => {
  const closed = dash.buildDashboard(run({}, { sprint: '3' }), cfg());
  assert.match(closed, /class="prop-target"/);
  const active = dash.buildDashboard(run(), cfg());
  assert.doesNotMatch(active, /class="prop-target"/);
});

test('statusClass maps every status', () => {
  assert.equal(dash.statusClass('on target'), 'is-ok');
  assert.equal(dash.statusClass('on track'), 'is-ok');
  assert.equal(dash.statusClass('slightly behind'), 'is-warn');
  assert.equal(dash.statusClass('behind'), 'is-over');
  assert.equal(dash.statusClass('well below target'), 'is-over');
});
