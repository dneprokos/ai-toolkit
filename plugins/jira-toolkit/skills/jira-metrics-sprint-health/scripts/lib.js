'use strict';

/**
 * Sprint-health maths, kept apart from the reporting so the markdown report and
 * the dashboard are rendered from one set of numbers.
 *
 * Two modes, chosen per sprint:
 *   exact   — every issue of the sprint has a changelog, so membership at the
 *             sprint start, scope added or removed and cycle time are read from
 *             history.
 *   approx  — fields only. Commitment is "in the sprint and created before it
 *             started", added scope is a lower bound, removed scope is unknown,
 *             cycle time is lead time (created → done).
 * Every number says which mode produced it. Everything here is pure: no clock,
 * no filesystem, no network, so the same export always yields the same report.
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const SKILL_DIR = path.resolve(__dirname, '..');
const DAY = 86400000;

/**
 * Project config overrides the bundled demo config.json. Lookup order:
 *   1. $JIRA_TOOLKIT_CONFIG_DIR/jira-metrics-sprint-health.json
 *   2. <project>/.claude/jira-toolkit/jira-metrics-sprint-health.json
 *   3. config.json next to this skill (demo values, used by the tests)
 */
function configPath() {
  const name = 'jira-metrics-sprint-health.json';
  const candidates = [];
  if (process.env.JIRA_TOOLKIT_CONFIG_DIR) candidates.push(path.join(process.env.JIRA_TOOLKIT_CONFIG_DIR, name));
  candidates.push(path.join(REPO_ROOT, '.claude', 'jira-toolkit', name));
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return path.join(SKILL_DIR, 'config.json');
}

function loadConfig() {
  return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
}

function read(p) {
  const abs = path.isAbsolute(p) ? p : path.join(REPO_ROOT, p);
  try {
    return fs.readFileSync(abs, 'utf8');
  } catch (err) {
    return null;
  }
}

function rel(p) {
  const abs = path.isAbsolute(p) ? p : path.join(REPO_ROOT, p);
  return path.relative(REPO_ROOT, abs).split(path.sep).join('/');
}

function writeOut(config, name, data) {
  const dir = path.join(REPO_ROOT, config.paths.outDir);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, name);
  const body = typeof data === 'string' ? data : `${JSON.stringify(data, null, 2)}\n`;
  fs.writeFileSync(target, body, 'utf8');
  return rel(target);
}

function template(name) {
  return fs.readFileSync(path.join(SKILL_DIR, 'assets', name), 'utf8');
}

function render(tpl, values) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const v = values[key];
    return v === undefined || v === null ? '' : String(v);
  });
}

/* ------------------------------------------------------------------ *
 * Normalising the export
 * ------------------------------------------------------------------ */

const UNSET = '(not set)';

const ms = (iso) => {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * One sprint from the sprint field. Jira Cloud returns objects; older servers
 * return `com.atlassian.greenhopper.service.sprint.Sprint@x[id=1,name=..]`
 * strings, which are parsed for the same keys.
 */
function parseSprint(v) {
  if (v && typeof v === 'object') {
    return {
      id: Number(v.id),
      name: v.name || `Sprint ${v.id}`,
      state: String(v.state || '').toLowerCase(),
      boardId: v.boardId === undefined ? null : Number(v.boardId),
      goal: v.goal || '',
      startDate: v.startDate || null,
      endDate: v.endDate || null,
      completeDate: v.completeDate || null,
    };
  }
  if (typeof v === 'string') {
    const get = (k) => {
      const m = v.match(new RegExp(`[\\[,]${k}=([^,\\]]*)`));
      return m && m[1] !== '<null>' && m[1] !== '' ? m[1] : null;
    };
    const id = get('id');
    if (id === null) return null;
    return {
      id: Number(id),
      name: get('name') || `Sprint ${id}`,
      state: String(get('state') || '').toLowerCase(),
      boardId: get('rapidViewId') === null ? null : Number(get('rapidViewId')),
      goal: get('goal') || '',
      startDate: get('startDate'),
      endDate: get('endDate'),
      completeDate: get('completeDate'),
    };
  }
  return null;
}

/** Ids from a changelog sprint value such as "12, 13" (or ""). */
function idList(s) {
  if (s === null || s === undefined) return [];
  return String(s).split(',').map((x) => x.trim()).filter(Boolean).map(Number).filter(Number.isFinite);
}

/**
 * The sprint and status changes of one issue's changelog, oldest first.
 * Accepts `{changelog: {histories}}`, `{histories}` or a bare histories array.
 */
function normalizeChangelog(entry, config) {
  const histories = Array.isArray(entry)
    ? entry
    : (entry && entry.changelog && entry.changelog.histories) || (entry && entry.histories) || [];
  const sprintChanges = [];
  const statusChanges = [];
  for (const h of histories) {
    for (const item of h.items || []) {
      if (item.fieldId === config.fields.sprint || item.field === 'Sprint') {
        sprintChanges.push({ at: h.created, from: idList(item.from), to: idList(item.to) });
      } else if (item.field === 'status' || item.fieldId === 'status') {
        statusChanges.push({ at: h.created, from: item.fromString || '', to: item.toString || '' });
      }
    }
  }
  const byTime = (a, b) => (ms(a.at) || 0) - (ms(b.at) || 0);
  return { sprintChanges: sprintChanges.sort(byTime), statusChanges: statusChanges.sort(byTime) };
}

/**
 * Index a changelog export by issue key. Accepts `{issues: [...]}`, an array of
 * `getJiraIssue` results, or an object keyed by issue key.
 */
function indexChangelogs(payload, config) {
  const out = new Map();
  if (!payload) return out;
  const list = Array.isArray(payload) ? payload : Array.isArray(payload.issues) ? payload.issues : null;
  if (list) {
    for (const e of list) if (e && e.key) out.set(e.key, normalizeChangelog(e, config));
  } else if (typeof payload === 'object') {
    for (const [key, e] of Object.entries(payload)) {
      if (key === 'fetchedAt') continue;
      out.set(key, normalizeChangelog(e, config));
    }
  }
  return out;
}

/**
 * Flatten a raw Jira issue into the values the metrics need. A record that is
 * already flat (has `sprints`) passes through, so fixtures and live exports go
 * down the same path.
 */
function normalizeIssue(issue, config) {
  if (issue && Array.isArray(issue.sprints) && issue.fields === undefined) return issue;

  const f = (issue && issue.fields) || {};
  const statusCategory = (f.status && f.status.statusCategory && f.status.statusCategory.key) || '';
  const done = statusCategory === 'done';
  const rawSprints = f[config.fields.sprint];
  const sprints = (Array.isArray(rawSprints) ? rawSprints : rawSprints ? [rawSprints] : [])
    .map(parseSprint)
    .filter(Boolean);
  const pts = f[config.fields.storyPoints];
  const flaggedField = config.fields.flagged ? f[config.fields.flagged] : null;

  const blockedBy = (f.issuelinks || [])
    .filter((l) => l.type && l.type.name === config.blockerLinkType && l.inwardIssue)
    .filter((l) => {
      const st = l.inwardIssue.fields && l.inwardIssue.fields.status;
      return !(st && st.statusCategory && st.statusCategory.key === 'done');
    })
    .map((l) => l.inwardIssue.key);

  return {
    key: issue.key,
    summary: f.summary || '',
    type: (f.issuetype && f.issuetype.name) || UNSET,
    status: (f.status && f.status.name) || UNSET,
    statusCategory,
    done,
    points: typeof pts === 'number' && Number.isFinite(pts) ? pts : null,
    assignee: (f.assignee && f.assignee.displayName) || null,
    flagged: Array.isArray(flaggedField) ? flaggedField.length > 0 : Boolean(flaggedField),
    blockedBy,
    created: f.created || null,
    resolutionDate: f.resolutiondate || null,
    // When a done issue entered the done category; resolutiondate is the fallback
    // because some workflows never set a resolution.
    doneAt: done ? (f.statuscategorychangedate || f.resolutiondate || null) : null,
    sprints,
  };
}

/* ------------------------------------------------------------------ *
 * Membership
 * ------------------------------------------------------------------ */

/**
 * Was the issue in the sprint at time t? Reads the sprint-field changelog; with
 * no sprint changes recorded the current field value has held since creation.
 */
function inSprintAt(issue, log, sprintId, t) {
  const created = ms(issue.created);
  if (created !== null && created > t) return false;
  const changes = (log && log.sprintChanges) || [];
  if (!changes.length) return issue.sprints.some((s) => s.id === sprintId);
  let set = changes[0].from;
  for (const c of changes) {
    if ((ms(c.at) || 0) <= t) set = c.to;
    else break;
  }
  return set.includes(sprintId);
}

/** Was the issue in the sprint at any moment in (t0, t1]? */
function everInSprint(issue, log, sprintId, t0, t1) {
  if (inSprintAt(issue, log, sprintId, t0) || inSprintAt(issue, log, sprintId, t1)) return true;
  return ((log && log.sprintChanges) || []).some((c) => {
    const at = ms(c.at) || 0;
    return at > t0 && at <= t1 && c.to.includes(sprintId);
  });
}

/** A sprint of the issue that started after `sprint` did, if any. */
function laterSprintOf(issue, sprint) {
  const start = ms(sprint.startDate) || 0;
  return issue.sprints
    .filter((s) => s.id !== sprint.id && (ms(s.startDate) === null ? s.state !== 'closed' : ms(s.startDate) > start))
    .sort((a, b) => (ms(a.startDate) || Infinity) - (ms(b.startDate) || Infinity))[0] || null;
}

/** A sprint of the issue that started before `sprint` did, if any. */
function earlierSprintOf(issue, sprint) {
  const start = ms(sprint.startDate);
  if (start === null) return null;
  return issue.sprints
    .filter((s) => s.id !== sprint.id && ms(s.startDate) !== null && ms(s.startDate) < start)
    .sort((a, b) => ms(b.startDate) - ms(a.startDate))[0] || null;
}

/* ------------------------------------------------------------------ *
 * Small numerics
 * ------------------------------------------------------------------ */

/** Median without rounding, or null when empty. */
function medianRaw(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median rounded to one decimal (days), or null when empty. */
function median(values) {
  const v = medianRaw(values);
  return v === null ? null : Math.round(v * 10) / 10;
}

/** Nearest-rank percentile. */
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return Math.round(sorted[rank - 1] * 10) / 10;
}

function daysBetween(fromIso, toIso) {
  const a = ms(fromIso);
  const b = ms(toIso);
  if (a === null || b === null) return null;
  return Math.max(0, Math.round(((b - a) / DAY) * 10) / 10);
}

function ratio(n, d) {
  return d ? n / d : null;
}

/** Count and points of a list of issues. */
function tally(list) {
  return {
    count: list.length,
    points: Math.round(list.reduce((n, i) => n + (i.points || 0), 0) * 10) / 10,
  };
}

/* ------------------------------------------------------------------ *
 * Sprint selection
 * ------------------------------------------------------------------ */

/** Every distinct sprint the export mentions, on the configured board. */
function sprintsIn(issues, config) {
  const byId = new Map();
  for (const i of issues) for (const s of i.sprints) if (!byId.has(s.id)) byId.set(s.id, s);
  return [...byId.values()]
    .filter((s) => config.boardId === null || config.boardId === undefined || s.boardId === null || s.boardId === config.boardId)
    .sort((a, b) => (ms(a.startDate) || Infinity) - (ms(b.startDate) || Infinity));
}

/**
 * The sprint to report on: the one named by `wanted` (id or name), else the
 * single active sprint, else the most recently completed one.
 */
function selectSprint(sprints, wanted) {
  if (wanted !== undefined && wanted !== null && wanted !== '') {
    const w = String(wanted).toLowerCase();
    const hit = sprints.find((s) => String(s.id) === w || s.name.toLowerCase() === w);
    if (!hit) {
      throw new Error(`Sprint "${wanted}" is not in the export. Known: ${sprints.map((s) => `${s.id} ${s.name}`).join('; ') || 'none'}.`);
    }
    return hit;
  }
  const active = sprints.filter((s) => s.state === 'active');
  if (active.length === 1) return active[0];
  if (active.length > 1) {
    throw new Error(
      `${active.length} active sprints in the export (${active.map((s) => `${s.id} ${s.name}`).join('; ')}). `
      + 'Pass --sprint <id>, or set boardId in the config.'
    );
  }
  const closed = sprints
    .filter((s) => s.state === 'closed')
    .sort((a, b) => (ms(b.completeDate || b.endDate) || 0) - (ms(a.completeDate || a.endDate) || 0));
  if (closed.length) return closed[0];
  throw new Error('No active or closed sprint in the export.');
}

/* ------------------------------------------------------------------ *
 * One sprint
 * ------------------------------------------------------------------ */

/**
 * Every number for one sprint.
 *
 * @param {object[]} issues normalised issues (the whole export)
 * @param {object} sprint
 * @param {object} config
 * @param {{asOf: string, changelogs?: Map}} ctx
 */
function sprintMetrics(issues, sprint, config, ctx) {
  const asOf = ctx.asOf;
  const logs = ctx.changelogs || new Map();
  const excluded = new Set(config.excludeIssueTypes || []);
  const grace = (config.commitGraceMinutes || 0) * 60000;
  const isClosed = sprint.state === 'closed';

  const startMs = ms(sprint.startDate);
  if (startMs === null) throw new Error(`Sprint ${sprint.name} has no start date — it has not started.`);
  const commitAt = startMs + grace;
  const endIso = isClosed ? (sprint.completeDate || sprint.endDate) : asOf;
  const endMs = ms(endIso) === null ? ms(asOf) : ms(endIso);

  const currentMembers = issues.filter((i) => !excluded.has(i.type) && i.sprints.some((s) => s.id === sprint.id));
  // A changelog can reveal issues that left the sprint but are in the export for
  // another reason (a later sprint in the trend window).
  const removedCandidates = issues.filter((i) => !excluded.has(i.type)
    && !currentMembers.includes(i)
    && logs.has(i.key)
    && everInSprint(i, logs.get(i.key), sprint.id, startMs, endMs));

  const have = currentMembers.filter((i) => logs.has(i.key)).length;
  const exact = currentMembers.length > 0 && have === currentMembers.length;
  const members = exact ? [...currentMembers, ...removedCandidates] : currentMembers;

  const rows = members.map((i) => {
    const log = logs.get(i.key);
    const committed = exact ? inSprintAt(i, log, sprint.id, commitAt) : !(ms(i.created) !== null && ms(i.created) > commitAt);
    const inAtEnd = exact ? inSprintAt(i, log, sprint.id, endMs) : true;
    const added = !committed && (exact ? everInSprint(i, log, sprint.id, commitAt, endMs) : true);
    const removed = exact && !inAtEnd;
    const later = laterSprintOf(i, sprint);
    const doneMs = ms(i.doneAt);
    const completed = inAtEnd && i.done
      && (doneMs === null || doneMs <= endMs + grace)
      // A closed sprint's unfinished work moves on; an issue that also sits in a
      // later sprint was not finished here, whatever its status says now.
      && (!isClosed || !later);
    const carriedOut = isClosed && inAtEnd && !completed;
    const earlier = earlierSprintOf(i, sprint);
    return { issue: i, committed, added, removed, completed, carriedOut, carriedIn: Boolean(earlier), movedTo: carriedOut && later ? later.name : null };
  });

  const pick = (pred) => rows.filter(pred).map((r) => r.issue);
  const committed = pick((r) => r.committed);
  const added = pick((r) => r.added);
  const removed = pick((r) => r.removed);
  const completed = pick((r) => r.completed);
  const completedFromCommitment = pick((r) => r.completed && r.committed);
  const carriedOut = pick((r) => r.carriedOut);
  const carriedIn = pick((r) => r.carriedIn && (r.committed || r.added));
  const scope = pick((r) => !r.removed);
  const remaining = pick((r) => !r.removed && !r.completed);

  const estimated = scope.filter((i) => i.points !== null).length;
  const estimatedShare = scope.length ? estimated / scope.length : 0;
  const unit = estimatedShare >= config.targets.minEstimatedShare && tally(scope).points > 0 ? 'points' : 'count';
  const u = (t) => t[unit];

  const T = {
    committed: tally(committed),
    added: tally(added),
    removed: exact ? tally(removed) : { count: null, points: null },
    completed: tally(completed),
    completedFromCommitment: tally(completedFromCommitment),
    carriedOut: tally(carriedOut),
    carriedIn: tally(carriedIn),
    scope: tally(scope),
    remaining: tally(remaining),
  };

  const sayDo = ratio(u(T.completedFromCommitment), u(T.committed));
  const scopeChange = ratio(u(T.added) + (exact ? u(T.removed) : 0), u(T.committed));
  const carryoverRate = isClosed ? ratio(u(T.carriedOut), u(T.scope)) : null;

  /* cycle time */
  const cycle = completed.map((i) => {
    const log = logs.get(i.key);
    if (exact && log) {
      const todo = new Set(config.todoStatuses || []);
      const startChange = log.statusChanges.find((c) => !todo.has(c.to));
      if (startChange) return daysBetween(startChange.at, i.doneAt);
    }
    return daysBetween(i.created, i.doneAt);
  }).filter((d) => d !== null);

  /* type breakdown */
  const types = new Map();
  for (const i of scope) {
    if (!types.has(i.type)) types.set(i.type, { name: i.type, total: 0, done: 0, points: 0 });
    const t = types.get(i.type);
    t.total += 1;
    t.points += i.points || 0;
    if (completed.includes(i)) t.done += 1;
  }

  /* status */
  let status;
  let progress = null;
  if (isClosed) {
    if (sayDo === null) status = 'unknown';
    else if (sayDo >= config.targets.sayDo) status = 'on target';
    else if (sayDo >= config.targets.warnAt) status = 'below target';
    else status = 'well below target';
  } else {
    const endPlanned = ms(sprint.endDate);
    const elapsed = endPlanned && endPlanned > startMs
      ? Math.max(0, Math.min(1, (ms(asOf) - startMs) / (endPlanned - startMs)))
      : null;
    const doneShare = ratio(u(T.completed), u(T.scope));
    const daysLeft = endPlanned ? Math.max(0, Math.ceil((endPlanned - ms(asOf)) / DAY)) : null;
    const atRisk = remaining
      .filter((i) => i.flagged || i.blockedBy.length || (elapsed !== null && elapsed >= 0.5 && i.statusCategory === 'new'))
      .map((i) => ({
        key: i.key, summary: i.summary, status: i.status, points: i.points,
        reason: i.flagged ? 'flagged' : i.blockedBy.length ? `blocked by ${i.blockedBy.join(', ')}` : 'not started',
      }));
    progress = { elapsed, doneShare, daysLeft, atRisk };
    if (elapsed === null || doneShare === null) status = 'unknown';
    else if (doneShare >= elapsed - 0.05) status = 'on track';
    else if (doneShare >= elapsed - 0.2) status = 'slightly behind';
    else status = 'behind';
  }

  const tag = (r) => [
    r.committed ? 'committed' : r.added ? 'added' : null,
    r.carriedIn ? 'carried-in' : null,
    r.removed ? 'removed' : null,
    r.completed ? 'done' : null,
    r.carriedOut ? `carried-out${r.movedTo ? ` → ${r.movedTo}` : ''}` : null,
  ].filter(Boolean);

  return {
    id: sprint.id,
    name: sprint.name,
    state: sprint.state,
    goal: sprint.goal,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    completeDate: sprint.completeDate,
    mode: exact ? 'exact' : 'approx',
    changelogCoverage: { have, need: currentMembers.length },
    unit,
    estimatedShare,
    ...T,
    sayDo,
    scopeChange,
    carryoverRate,
    status,
    progress,
    cycleTime: {
      method: exact ? 'in progress → done' : 'created → done (lead time)',
      n: cycle.length,
      medianDays: median(cycle),
      p85Days: percentile(cycle, 85),
    },
    byType: [...types.values()].map((t) => ({ ...t, points: Math.round(t.points * 10) / 10 }))
      .sort((a, b) => b.total - a.total),
    blocked: remaining
      .filter((i) => i.flagged || i.blockedBy.length)
      .map((i) => ({ key: i.key, summary: i.summary, status: i.status, reason: i.flagged ? 'flagged' : `blocked by ${i.blockedBy.join(', ')}` })),
    dataQuality: {
      unestimated: scope.filter((i) => i.points === null).map((i) => i.key),
      unassigned: remaining.filter((i) => !i.assignee).map((i) => i.key),
    },
    issues: rows.map((r) => ({
      key: r.issue.key,
      summary: r.issue.summary,
      type: r.issue.type,
      status: r.issue.status,
      points: r.issue.points,
      tags: tag(r),
    })),
  };
}

/* ------------------------------------------------------------------ *
 * Whole report
 * ------------------------------------------------------------------ */

/**
 * Every metric the report and the dashboard need.
 *
 * @param {object[]} rawIssues raw or flattened issues
 * @param {object} config
 * @param {{asOf?: string, sprint?: string, changelogs?: object, jql?: string, fetchedAt?: string}} [ctx]
 */
function computeMetrics(rawIssues, config, ctx = {}) {
  const asOf = ctx.asOf || new Date().toISOString();
  const issues = rawIssues.map((i) => normalizeIssue(i, config));
  const changelogs = ctx.changelogs instanceof Map ? ctx.changelogs : indexChangelogs(ctx.changelogs, config);

  const sprints = sprintsIn(issues, config);
  const selected = selectSprint(sprints, ctx.sprint);
  const sprint = sprintMetrics(issues, selected, config, { asOf, changelogs });

  // Trend: closed sprints only, fields only, so every row is measured the same
  // way. Sprints older than the fetch window may be missing issues and are
  // dropped rather than shown with a partial count.
  const windowStart = ms(ctx.fetchedAt) === null
    ? null
    : ms(ctx.fetchedAt) - windowDays(config) * DAY;
  const closed = sprints
    .filter((s) => s.state === 'closed' && ms(s.startDate) !== null)
    .filter((s) => windowStart === null || ms(s.startDate) >= windowStart)
    .sort((a, b) => (ms(a.completeDate || a.endDate) || 0) - (ms(b.completeDate || b.endDate) || 0))
    .slice(-config.trendSprints);

  const trendUnit = sprint.unit;
  const trendRows = closed.map((s) => {
    const m = s.id === sprint.id && sprint.mode === 'approx'
      ? sprint
      : sprintMetrics(issues, s, config, { asOf, changelogs: new Map() });
    return {
      id: s.id,
      name: s.name,
      completeDate: s.completeDate || s.endDate,
      committed: m.committed[trendUnit],
      completed: m.completed[trendUnit],
      sayDo: ratio(m.completedFromCommitment[trendUnit], m.committed[trendUnit]),
      added: m.added[trendUnit],
      carriedOut: m.carriedOut[trendUnit],
    };
  });

  const enough = trendRows.length >= config.targets.minSprintsForTrend;
  const velocities = trendRows.map((r) => r.completed);

  return {
    meta: {
      asOf,
      fetchedAt: ctx.fetchedAt || null,
      jql: ctx.jql || null,
      project: config.projectKey,
      boardId: config.boardId ?? null,
      targets: config.targets,
    },
    sprint,
    trend: {
      unit: trendUnit,
      method: 'fields only (approx)',
      enough,
      minSprints: config.targets.minSprintsForTrend,
      rows: trendRows,
      averageVelocity: velocities.length ? Math.round((velocities.reduce((a, b) => a + b, 0) / velocities.length) * 10) / 10 : null,
      medianSayDo: medianRaw(trendRows.map((r) => r.sayDo).filter((v) => v !== null)),
    },
  };
}

/* ------------------------------------------------------------------ *
 * Export query
 * ------------------------------------------------------------------ */

/** Days of history the export must cover for the trend. */
function windowDays(config) {
  return (config.trendSprints + 1) * config.sprintLengthDays;
}

/** The JQL that produces the export this skill expects. */
function exportJql(config, opts = {}) {
  const sprintClause = [
    'sprint in openSprints()',
    `(sprint in closedSprints() AND updated >= -${windowDays(config)}d)`,
  ];
  if (opts.sprint && /^\d+$/.test(String(opts.sprint))) sprintClause.push(`sprint = ${opts.sprint}`);
  return `project = ${config.projectKey} AND (${sprintClause.join(' OR ')}) ORDER BY key ASC`;
}

/** The fields the export must request for every metric to be computable. */
function exportFields(config) {
  return [
    'summary', 'issuetype', 'status', 'assignee', 'created', 'resolutiondate',
    'statuscategorychangedate', 'issuelinks',
    config.fields.sprint, config.fields.storyPoints, config.fields.flagged,
  ].filter(Boolean);
}

/**
 * Keys whose changelog makes the selected sprint exact. Empty `keys` with
 * `overCap` set means the sprint is too large: the report stays approximate.
 */
function changelogKeys(rawIssues, config, opts = {}) {
  const issues = rawIssues.map((i) => normalizeIssue(i, config));
  const sprint = selectSprint(sprintsIn(issues, config), opts.sprint);
  const excluded = new Set(config.excludeIssueTypes || []);
  const keys = issues
    .filter((i) => !excluded.has(i.type) && i.sprints.some((s) => s.id === sprint.id))
    .map((i) => i.key);
  const overCap = keys.length > config.changelogCap;
  return { sprint: { id: sprint.id, name: sprint.name }, keys: overCap ? [] : keys, total: keys.length, cap: config.changelogCap, overCap };
}

/* ------------------------------------------------------------------ *
 * Presentation helpers
 * ------------------------------------------------------------------ */

function pct(rate, digits = 0) {
  return rate === null || rate === undefined ? '—' : `${(rate * 100).toFixed(digits)}%`;
}

function bar(rate, width = 22, filled = '█', empty = '░') {
  if (rate === null || rate === undefined) return empty.repeat(width);
  const n = Math.max(0, Math.min(width, Math.round(rate * width)));
  return filled.repeat(n) + empty.repeat(width - n);
}

/** "12 pts" or "5 issues", for the sprint's unit. */
function fmtUnit(n, unit) {
  if (n === null || n === undefined) return '—';
  if (unit === 'points') return `${n} pt${n === 1 ? '' : 's'}`;
  return `${n} issue${n === 1 ? '' : 's'}`;
}

function issueUrlBase(config) {
  return `${config.site.replace(/\/$/, '')}/browse`;
}

module.exports = {
  REPO_ROOT,
  SKILL_DIR,
  UNSET,
  configPath,
  loadConfig,
  read,
  rel,
  writeOut,
  template,
  render,
  parseSprint,
  idList,
  normalizeChangelog,
  indexChangelogs,
  normalizeIssue,
  inSprintAt,
  everInSprint,
  laterSprintOf,
  earlierSprintOf,
  median,
  medianRaw,
  percentile,
  daysBetween,
  ratio,
  tally,
  sprintsIn,
  selectSprint,
  sprintMetrics,
  computeMetrics,
  windowDays,
  exportJql,
  exportFields,
  changelogKeys,
  pct,
  bar,
  fmtUnit,
  issueUrlBase,
};
