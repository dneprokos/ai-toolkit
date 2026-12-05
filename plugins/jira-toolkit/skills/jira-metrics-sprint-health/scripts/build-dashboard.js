'use strict';

/**
 * Render `.sprint-health/metrics.json` into a self-contained dashboard page.
 *
 * Every number comes from metrics.json, which `sprint-health.js` wrote, so the
 * dashboard and the markdown report can never disagree. The page is published
 * as an Artifact: self-contained apart from Google Fonts.
 *
 * Usage:
 *   node "${CLAUDE_PLUGIN_ROOT}/skills/jira-metrics-sprint-health/scripts/build-dashboard.js"
 *   node scripts/build-dashboard.js --metrics <file> --out dashboard.html
 */

const {
  loadConfig,
  read,
  writeOut,
  template,
  render,
  pct,
  fmtUnit,
  issueUrlBase,
} = require('./lib');

const USAGE = `
Usage: node "${__filename}" [options]

  --metrics <file>   metrics to render (default: <outDir>/metrics.json)
  --out <name>       output file name (default: dashboard.html)
  --help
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
      case '--metrics': opts.metrics = next(); break;
      case '--out': opts.out = next(); break;
      case '--help': case '-h': opts.help = true; break;
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

/** Escape for HTML text and attribute contexts. Summaries contain quotes. */
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function statusClass(status) {
  if (status === 'on target' || status === 'on track') return 'is-ok';
  if (status === 'below target' || status === 'slightly behind') return 'is-warn';
  if (status === 'unknown') return 'is-warn';
  return 'is-over';
}

/* ------------------------------------------------------------------ *
 * Hero
 * ------------------------------------------------------------------ */

/**
 * Committed work as one bar: committed-and-done (blue), committed-and-open
 * (neutral), then work added after the start (amber) beyond it.
 */
function proportion(s) {
  const u = s.unit;
  const doneC = s.completedFromCommitment[u];
  const openC = Math.max(0, s.committed[u] - doneC);
  const added = s.added[u];
  const total = doneC + openC + added;
  if (!total) {
    return { segments: '<div class="prop-seg open" style="flex:1 1 100%"></div>', legend: '<span>No work in this sprint.</span>' };
  }
  const seg = (cls, n, label) => (n
    ? `<div class="prop-seg ${cls}" style="flex:0 0 calc(${((n / total) * 100).toFixed(2)}% - 2px)" data-tip="${esc(`<b>${label}</b><br>${fmtUnit(n, u)} · ${pct(n / total)}`)}"></div>`
    : '');
  const leg = (cls, label, n) => `<span><i class="swatch ${cls}"></i>${esc(label)} <b>${esc(fmtUnit(n, u))}</b></span>`;
  return {
    segments: seg('done', doneC, 'Committed, done') + seg('open', openC, 'Committed, not done') + seg('added', added, 'Added after start'),
    legend: [leg('done', 'Committed, done', doneC), leg('open', 'Committed, not done', openC), leg('added', 'Added after start', added)].join('\n          '),
    committedShare: s.committed[u] / total,
  };
}

/** Say/do target as a marker on the committed part of the bar. */
function targetMarker(s, targets, committedShare) {
  if (s.state !== 'closed' || committedShare === undefined) return '';
  const left = Math.min(100, Math.max(0, targets.sayDo * committedShare * 100));
  return `<div class="prop-target" style="left:${left.toFixed(2)}%" data-label="target ${pct(targets.sayDo)}"></div>`;
}

function tile(label, value, sub, cls) {
  return `<div class="tile">
        <div class="tile-label">${esc(label)}</div>
        <div class="tile-value${cls ? ` ${cls}` : ''}">${esc(value)}</div>
        <div class="tile-sub">${sub}</div>
      </div>`;
}

function tiles(s, targets) {
  const u = s.unit;
  const approx = s.mode === 'approx' ? ' ≈' : '';
  const scopeOver = s.scopeChange !== null && s.scopeChange > targets.scopeChange;
  const list = [
    tile('Committed', `${fmtUnit(s.committed[u], u)}${approx}`, `${plural(s.committed.count, 'issue', 'issues')} at the start`),
    tile(
      'Scope change',
      `${pct(s.scopeChange)}${approx}`,
      s.mode === 'exact'
        ? `+${esc(fmtUnit(s.added[u], u))} added, −${esc(fmtUnit(s.removed[u], u))} removed`
        : `+${esc(fmtUnit(s.added[u], u))} added (lower bound); removed unknown`,
      scopeOver ? 'warn' : ''
    ),
  ];
  if (s.state === 'closed') {
    list.push(tile(
      'Carried out',
      fmtUnit(s.carriedOut[u], u),
      `${pct(s.carryoverRate)} of final scope · target ≤ ${pct(targets.carryover)}`,
      s.carryoverRate !== null && s.carryoverRate > targets.carryover ? 'warn' : ''
    ));
  } else {
    list.push(tile(
      'Time left',
      s.progress.daysLeft === null ? '—' : plural(s.progress.daysLeft, 'day', 'days'),
      `${pct(s.progress.elapsed)} of the sprint gone`
    ));
  }
  list.push(tile('Carried in', fmtUnit(s.carriedIn[u], u), 'already in an earlier sprint'));
  return list.join('\n      ');
}

/* ------------------------------------------------------------------ *
 * Sections
 * ------------------------------------------------------------------ */

function riskSection(s, config) {
  const items = s.state === 'closed' ? s.blocked : (s.progress ? s.progress.atRisk : []);
  if (!items.length) return '';
  const base = issueUrlBase(config);
  const rows = items.map((i) => `<tr>
            <td class="key"><a href="${base}/${esc(i.key)}" target="_blank" rel="noopener">${esc(i.key)}</a></td>
            <td>${esc(i.reason)}</td>
            <td>${esc(i.status)}</td>
            <td>${esc(i.summary)}</td>
          </tr>`).join('\n          ');
  return `<section class="panel">
    <h2>${s.state === 'closed' ? 'Blocked at the end' : 'At risk'}</h2>
    <p class="section-note">${s.state === 'closed'
    ? 'Open items still flagged or blocked when the sprint closed.'
    : 'Open items that are flagged, blocked, or not started with half the sprint gone.'}</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Key</th><th>Reason</th><th>Status</th><th>Summary</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  </section>`;
}

/**
 * Say/do across recent closed sprints, with the target as a dashed rule.
 * Suppressed below the configured minimum: a line through two points invites a
 * conclusion the data cannot carry.
 */
function trendSection(m) {
  const t = m.trend;
  if (!t.enough) {
    return `<section class="panel">
    <h2>Trend</h2>
    <p class="section-note">${plural(t.rows.length, 'closed sprint is', 'closed sprints are')} in the export; a trend needs ${t.minSprints}.</p>
  </section>`;
  }

  const W = 900;
  const H = 240;
  const pad = { top: 22, right: 26, bottom: 34, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const target = m.meta.targets.sayDo;

  const points = t.rows.map((r) => ({ ...r, value: r.sayDo === null ? 0 : Math.min(r.sayDo, 1.5) }));
  const yMax = Math.max(1, Math.ceil(Math.max(...points.map((p) => p.value)) * 10) / 10);
  const x = (i) => pad.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v) => pad.top + plotH - (v / yMax) * plotH;

  const grid = [];
  for (let i = 0; i <= 4; i += 1) {
    const v = (yMax / 4) * i;
    const yy = y(v).toFixed(1);
    grid.push(`<line class="grid-line" x1="${pad.left}" y1="${yy}" x2="${W - pad.right}" y2="${yy}" />`);
    grid.push(`<text class="tick" x="${pad.left - 9}" y="${yy}" text-anchor="end" dominant-baseline="middle">${pct(v)}</text>`);
  }
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${x(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
  const dots = points.map((p, i) => {
    const last = i === points.length - 1;
    const tip = esc(`<b>${p.name}</b><br>say/do ${pct(p.sayDo)}<br>completed ${p.completed} of ${p.committed} committed`);
    return `<circle class="point done${last ? ' point-last' : ''}" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="${last ? 6 : 4.5}" data-tip="${tip}"><title>${esc(`${p.name}: ${pct(p.sayDo)}`)}</title></circle>`;
  }).join('\n      ');
  // First and last labels anchor inwards so they are never clipped at the edge.
  const anchor = (i) => {
    if (points.length < 2) return 'middle';
    if (i === 0) return 'start';
    return i === points.length - 1 ? 'end' : 'middle';
  };
  const labels = points.map((p, i) => `<text class="tick" x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="${anchor(i)}">${esc(p.name.slice(0, 16))}</text>`).join('\n      ');
  const ty = y(target).toFixed(1);

  const rows = t.rows.map((r) => `<tr><td class="key">${esc(r.name)}</td><td class="num">${r.committed}</td><td class="num">${r.completed}</td><td class="num">${pct(r.sayDo)}</td><td class="num">${r.added}</td><td class="num">${r.carriedOut}</td></tr>`).join('\n            ');

  return `<section class="panel">
    <h2>Trend</h2>
    <p class="section-note">Say/do over the last ${t.rows.length} closed sprints, measured from fields only (≈) so every sprint is read the same way. Average velocity ${esc(fmtUnit(t.averageVelocity, t.unit))}; the dashed rule is the ${pct(target)} target.</p>
    <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Say/do by sprint">
      ${grid.join('\n      ')}
      <line class="axis-line" x1="${pad.left}" y1="${pad.top + plotH}" x2="${W - pad.right}" y2="${pad.top + plotH}" />
      <line class="target-line" x1="${pad.left}" y1="${ty}" x2="${W - pad.right}" y2="${ty}" />
      <path class="series-area done" d="${area}" />
      <path class="series-line done" d="${line}" />
      ${dots}
      ${labels}
      </svg>
    </div>
    <div class="table-wrap" style="margin-top:18px">
      <table>
        <caption>The same figures, in ${esc(t.unit)}.</caption>
        <thead><tr><th>Sprint</th><th class="num">Committed</th><th class="num">Completed</th><th class="num">Say/do</th><th class="num">Added</th><th class="num">Carried out</th></tr></thead>
        <tbody>
            ${rows}
        </tbody>
      </table>
    </div>
  </section>`;
}

function typeBars(s) {
  if (!s.byType.length) return '<p class="section-note">No data.</p>';
  return s.byType.map((t) => {
    const rate = t.total ? t.done / t.total : null;
    return `<div class="bar-row" data-tip="${esc(`<b>${t.name}</b><br>${t.done} of ${t.total} done · ${t.points} pts`)}">
          <div class="bar-name">${esc(t.name)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${rate ? (rate * 100).toFixed(2) : 0}%"></div></div>
          <div class="bar-pct">${pct(rate)}</div>
          <div class="bar-count">${t.done}/${t.total}</div>
        </div>`;
  }).join('\n        ');
}

function flowTiles(s) {
  return [
    tile('Cycle time, median', s.cycleTime.medianDays === null ? '—' : `${s.cycleTime.medianDays} d`, `${plural(s.cycleTime.n, 'issue', 'issues')} completed`),
    tile('Cycle time, p85', s.cycleTime.p85Days === null ? '—' : `${s.cycleTime.p85Days} d`, '85% finished within this'),
  ].join('\n      ');
}

const TAG_CLASS = (t) => `t-${t.split(' ')[0]}`;

function issuesSection(s, config) {
  const base = issueUrlBase(config);
  const rows = s.issues.map((i) => `<tr>
            <td class="key"><a href="${base}/${esc(i.key)}" target="_blank" rel="noopener">${esc(i.key)}</a></td>
            <td>${esc(i.type)}</td>
            <td>${esc(i.status)}</td>
            <td class="num">${i.points ?? '—'}</td>
            <td>${i.tags.map((t) => `<span class="tag ${esc(TAG_CLASS(t))}">${esc(t)}</span>`).join('')}</td>
            <td>${esc(i.summary)}</td>
          </tr>`).join('\n          ');
  return `<section class="panel">
    <h2>Every issue</h2>
    <p class="section-note">${plural(s.issues.length, 'issue', 'issues')} that belonged to the sprint at some point. Sub-tasks excluded.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Key</th><th>Type</th><th>Status</th><th class="num">Points</th><th>Tags</th><th>Summary</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  </section>`;
}

function noticeSection(s) {
  const notes = [];
  if (s.mode === 'approx') {
    notes.push(`<p><b>Approximate.</b> Changelog covers ${s.changelogCoverage.have} of ${s.changelogCoverage.need} issues, so figures marked ≈ come from fields only: `
      + 'commitment counts every issue created before the start, added scope is a lower bound, removed scope is unknown, cycle time is lead time.</p>');
  }
  const dq = s.dataQuality;
  if (dq.unestimated.length) {
    const keys = dq.unestimated.slice(0, 12).map(esc).join(', ');
    notes.push(`<p><b>${plural(dq.unestimated.length, 'issue is', 'issues are')} unestimated</b> (${pct(1 - s.estimatedShare)} of scope)${
      s.unit === 'points' ? ' and add nothing to any points figure.' : ', too many for points — this sprint is measured in issue count.'}</p>`
      + `<p><code>${keys}${dq.unestimated.length > 12 ? ` and ${dq.unestimated.length - 12} more` : ''}</code></p>`);
  }
  if (dq.unassigned.length) {
    notes.push(`<p><b>${plural(dq.unassigned.length, 'open issue has', 'open issues have')} no assignee:</b> <code>${dq.unassigned.slice(0, 12).map(esc).join(', ')}</code></p>`);
  }
  if (!notes.length) return '';
  return `<section class="notice">
    <span class="marker">!</span>
    <div>${notes.join('\n      ')}</div>
  </section>`;
}

/* ------------------------------------------------------------------ *
 * Assembly
 * ------------------------------------------------------------------ */

function buildDashboard(m, config) {
  const s = m.sprint;
  const u = s.unit;
  const closed = s.state === 'closed';
  const prop = proportion(s);

  const figure = closed ? pct(s.sayDo) : pct(s.progress.doneShare);
  const figureCaption = closed
    ? `${fmtUnit(s.completedFromCommitment[u], u)} of ${fmtUnit(s.committed[u], u)} committed were completed.`
    : `${fmtUnit(s.completed[u], u)} of ${fmtUnit(s.scope[u], u)} in scope done, with ${pct(s.progress.elapsed)} of the time gone.`;
  const standfirst = closed
    ? `${s.name} delivered ${pct(s.sayDo)} of what it committed to${s.mode === 'approx' ? ' (approximately)' : ''}. The target is ${pct(m.meta.targets.sayDo)}.`
    : `${s.name} is ${s.status}: ${pct(s.progress.doneShare)} done with ${pct(s.progress.elapsed)} of the sprint gone.`;

  return render(template('dashboard.template.html'), {
    docTitle: `${config.projectKey} Sprint Health — ${s.name}`,
    project: esc(config.projectKey),
    sprintName: esc(s.name),
    sprintDates: esc(`${(s.startDate || '').slice(0, 10)} → ${(s.completeDate || s.endDate || '').slice(0, 10)}`),
    asOfDate: m.meta.asOf.slice(0, 10),
    headline: s.goal ? esc(s.goal) : (closed ? 'How the sprint plan held' : 'Where the sprint stands'),
    standfirst: esc(standfirst),
    figure: esc(figure),
    figureCaption: esc(figureCaption),
    statusClass: statusClass(s.status),
    statusLabel: esc(s.status),
    modeLabel: s.mode === 'exact' ? 'exact · from changelog' : '≈ approximate · fields only',
    proportionSegments: prop.segments,
    proportionLegend: prop.legend,
    targetMarker: targetMarker(s, m.meta.targets, prop.committedShare),
    tiles: tiles(s, m.meta.targets),
    riskSection: riskSection(s, config),
    trendSection: trendSection(m),
    typeBars: typeBars(s),
    cycleNote: esc(`Days per completed issue, measured ${s.cycleTime.method}.`),
    flowTiles: flowTiles(s),
    issuesSection: issuesSection(s, config),
    noticeSection: noticeSection(s),
    graceMinutes: String(config.commitGraceMinutes || 0),
    sourceLine: esc(`${m.meta.jql || 'unknown query'}${m.meta.fetchedAt ? ` — fetched ${m.meta.fetchedAt}` : ''}`),
  });
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const config = loadConfig();
  const file = opts.metrics || `${config.paths.outDir}/metrics.json`;
  const raw = read(file);
  if (!raw) throw new Error(`No metrics at ${file}. Run sprint-health.js first.`);

  const html = buildDashboard(JSON.parse(raw), config);
  const target = writeOut(config, opts.out || 'dashboard.html', html);
  process.stdout.write(`dashboard -> ${target}\n`);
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

module.exports = {
  parseArgs,
  esc,
  statusClass,
  proportion,
  targetMarker,
  tiles,
  riskSection,
  trendSection,
  typeBars,
  issuesSection,
  noticeSection,
  buildDashboard,
  main,
};
