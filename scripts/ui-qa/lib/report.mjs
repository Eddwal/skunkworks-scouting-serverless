// Turns raw page findings into issues (with severities), groups repeats across
// pages/viewports, and writes report.json + report.md.
//
// Severities:
//   critical  page broken or a task can't be completed (uncaught error, crash, step won't advance)
//   major     hurts use on a tablet at an event (small scouting targets, clipped controls,
//             horizontal scroll, misleading/blank charts, missing empty states, failed requests)
//   minor     worth fixing, lower impact (small targets off the scouting form, truncated text,
//             all-zero series, rank wording)
//   info      notes (e.g. external requests blocked by the harness)
// The phone pass is secondary: its findings are demoted one level (critical stays critical).

import fs from 'node:fs';
import path from 'node:path';
import { sourceHints, componentHint, codeSearch } from './source-hints.mjs';

export const SEVERITIES = ['critical', 'major', 'minor', 'info'];
const rankOf = (s) => SEVERITIES.indexOf(s);
const demote = (s) => (s === 'critical' ? s : SEVERITIES[Math.min(rankOf(s) + 1, 3)]);

/**
 * @param shot  { id, route, viewport, secondary, screenshots, findings, console, pageErrors, failedRequests, expect, event, notes }
 */
export function issuesForShot(shot) {
  const f = shot.findings;
  const issues = [];
  const add = (severity, check, message, extra = {}) => {
    issues.push({
      severity: shot.secondary ? demote(severity) : severity, check, message,
      page: shot.route, shot: shot.id, viewport: shot.viewport, screenshot: shot.screenshots?.fold || null,
      fullScreenshot: shot.screenshots?.full || null, ...extra,
    });
  };
  const hints = (needles, extra) => sourceHints(needles, shot.route, extra);

  for (const e of shot.pageErrors || []) add('critical', 'page-error', `Uncaught exception: ${e}`, { key: e.slice(0, 120) });
  for (const c of shot.console || []) add('major', 'console-error', `Console error: ${c.text.slice(0, 300)}`, { key: c.text.slice(0, 120), location: c.location });
  for (const r of shot.failedRequests || []) add('major', 'failed-request', `${r.method} ${r.url} -> ${r.failure}`, { key: `${r.method} ${r.url.replace(/\?.*/, '')} ${r.failure}` });
  for (const s of shot.stepErrors || []) add('critical', 'flow', s, { key: s.slice(0, 120) });
  if (!f) return issues;

  if (f.overflow) {
    const c = f.overflow.culprits.map((x) => `${x.el}${x.text ? ` ("${x.text}")` : ''} right edge at ${x.right}px`).join('; ');
    add('major', 'horizontal-overflow', `Page scrolls sideways: content is ${f.overflow.scrollWidth}px wide in a ${f.overflow.viewport}px viewport. Starts at: ${c || 'unknown'}`,
      { key: f.overflow.culprits.map((x) => x.el).join('|'), element: f.overflow.culprits[0]?.el, source: hints(f.overflow.culprits.map((x) => x.text)) });
  }
  const clippedControls = new Set(f.clipped.filter((c) => c.kind === 'control-clipped').map((c) => c.text));
  for (const c of f.clipped) {
    if (c.kind !== 'control-clipped' && clippedControls.has(c.text)) continue; // same thing, reported as a clipped control
    if (c.kind === 'control-clipped') {
      add('major', 'clipped-control', `"${c.text || c.el}" sticks out of its container by ${c.cutPx}px and is cut off (${c.visiblePct}% visible)${c.context ? ` in "${c.context}"` : ''}.`,
        { key: `${c.el}|${c.text}`, element: c.el, text: c.text, source: hints([c.text, c.context]) });
    } else {
      // Content text cut off with no hint is major; ellipsis truncation, and clipped values inside
      // controls / the header (the full value is one tap away), are minor.
      const sev = c.kind === 'truncated' || c.interactive || c.inHeader ? 'minor' : 'major';
      const what = c.kind === 'truncated' ? 'is truncated with an ellipsis' : c.kind === 'clipped-vertical' ? 'is cut off vertically' : 'is clipped by its container';
      add(sev, 'clipped-text', `Text "${c.text}" ${what}${c.title ? ' (full text in title tooltip)' : ''}${c.context ? ` in "${c.context}"` : ''}.`,
        { key: `${c.kind}|${c.el}|${c.text.slice(0, 30)}`, element: c.el, text: c.text, source: c.inHeader ? codeSearch(['<SelectTrigger'], ['components/global-nav.tsx']) : hints([c.text, c.context]) });
    }
  }
  for (const t of f.targets) {
    const small = Math.min(t.w, t.h) < 44;
    const sev = t.scouting && small ? 'major' : 'minor';
    const need = small ? '44px minimum' : '48px recommended for scouting inputs';
    const kind = /^input|textarea|select/.test(t.role) ? 'field' : t.role === 'combobox' ? 'select' : t.role;
    const name = t.text ? `"${t.text}"` : `${t.icon ? `${t.icon} ` : ''}${kind}${t.label ? ` for "${t.label}"` : ''}`;
    // Group like controls: same element shape and size, by visible text when it has some
    // (e.g. every wizard "Next"), otherwise by kind (every stepper button, every input).
    const size = `${t.w < 44 ? t.w : 'w'}x${t.h < 44 ? t.h : 'h'}`;
    const textual = t.text && kind !== 'select' && kind !== 'field';
    const key = t.inHeader ? `header|${kind}|${size}` : `${t.scouting}|${kind}|${t.icon || ''}|${size}|${textual ? t.text : ''}`;
    const source = t.inHeader ? codeSearch(['<SelectTrigger', '<DropdownMenuTrigger', '<AvatarFallback'], ['components/global-nav.tsx'])
      : [...hints([t.text, t.label, t.context]), componentHint(t.el)].filter(Boolean).slice(0, 3);
    add(sev, 'touch-target', `${t.inHeader ? 'Global nav: ' : ''}${t.scouting ? 'scouting input' : 'touch target'} ${name} is ${t.w}x${t.h}px (${need}).`,
      { key, element: t.el, example: t.inHeader ? t.text || t.icon || kind : textual ? null : t.label || t.text, size: `${t.w}x${t.h}`, source });
  }
  for (const s of f.squeezed) {
    const msg = s.kind === 'text'
      ? `"${s.sample}" wraps one word per line in a ${s.width}px-wide box: its container is squeezed.`
      : `${s.items} items in a ${s.width}px-wide wrapping row stack one per line (${s.sample}): the container is too narrow.`;
    add('major', 'squeezed-layout', msg, { key: `${s.kind}|${s.el}`, element: s.el, source: hints(s.kind === 'text' ? [s.sample.split(' ').slice(-1)[0]] : s.sample.split(' | ')) });
  }
  for (const c of f.charts) {
    const where = c.context ? `"${c.context}" chart` : `${c.kind} chart`;
    const src = (extra) => hints([c.context, ...c.legend], extra);
    if (!c.hasSvg) { add('major', 'chart-missing', `${where} container is empty (no SVG rendered, ${c.w}x${c.h}px).`, { key: c.el + c.context, element: c.el, source: src() }); continue; }
    if (c.nonZeroMarks === 0) {
      add('major', 'empty-state', `${where} renders with no data (${c.marks} marks, all zero-sized) instead of an empty-state message.`, { key: `nodata|${c.context}`, element: c.el, source: src() });
      continue;
    }
    if (c.smoothedLines > 0) add('major', 'chart-rules', `${where} draws per-match data with smoothed curves (${c.smoothedLines} lines); use straight segments (type="linear").`, { key: `smooth|${c.context}`, element: c.el, source: src(['type="monotone"']) });
    if (c.kind === 'line' && c.xTicks === 0) add('major', 'chart-rules', `${where}: the match axis has no labels; label each match (e.g. Q12).`, { key: `xlabels|${c.context}`, element: c.el, source: src(['tick={false}']) });
    for (const s of c.series) {
      if (s.zero && c.series.length > 1) {
        const team = /^Team \d+/.test(s.name);
        add('minor', 'chart-rules', `${where}: series "${s.name}" is zero everywhere (${team ? 'no scouting data for this team' : 'not scouted?'}); hide it or mark it as no data.`,
          { key: `zero|${c.context || c.kind}|${team ? 'team' : s.name}`, element: c.el, example: s.name, source: src([`dataKey="${s.name.toLowerCase()}"`, 'dataKey={dataKey}']) });
      }
    }
    if (c.clippedTicks.length) add('minor', 'chart-rules', `${where}: axis labels cut off by the chart edge: ${c.clippedTicks.join(', ')}.`, { key: `ticks|${c.context}`, element: c.el, source: src(['width={']) });
  }
  if (shot.expect?.charts && f.charts.length < shot.expect.charts) {
    add('major', 'chart-missing', `Expected ${shot.expect.charts} chart(s) with this data, found ${f.charts.length}.`, { key: `expected-charts|${shot.id}` });
  }

  // Ranks: "Nth of <teams with data>", competition style.
  const withData = shot.event?.teamsWithData;
  const wrong = f.ranks.filter((r) => withData && r.of !== withData);
  if (wrong.length) {
    const eg = wrong.slice(0, 4).map((r) => `"${r.text}"${r.label ? ` ${r.label.toLowerCase()}` : ''}`).join(', ');
    add('major', 'rank', `${wrong.length} rank(s) use a denominator other than the ${withData} teams with data (${eg}). They count distinct values (dense ranking); rank competition-style over teams with data, and invert lower-is-better stats.`,
      { key: `rank-of|${shot.route}`, element: wrong[0].el, source: codeSearch(['calculateDenseRank = ', 'Array.from(new Set(allValues))', 'calculateDenseRank(']) });
  }
  if (f.ranks.some((r) => r.format === 'rank-n-of-m')) {
    const ex = f.ranks.find((r) => r.format === 'rank-n-of-m');
    add('minor', 'rank', `Ranks read "${ex.text}"; the convention is "${ex.n}${ord(ex.n)} of ${withData ?? 'N'}".`, { key: 'rank-format', element: ex.el, source: codeSearch(['>Rank {', 'Rank {rank} of', '`${overallRank} of']) });
  }
  if (shot.tieTeams?.length === 2) {
    const labels = (f.charts[0]?.yTickLabels || []).map((l) => l.match(/^(\d+)\.\s*(\d+)$/)).filter(Boolean);
    const r = shot.tieTeams.map((t) => labels.find((m) => m[2] === t)?.[1]);
    if (r[0] && r[1] && r[0] !== r[1]) add('major', 'rank', `Teams ${shot.tieTeams.join(' and ')} have identical averages but are ranked ${r[0]} and ${r[1]}; tied teams should share a rank (1, 1, 3).`, { key: 'standings-tie', source: codeSearch(['rank: index + 1']) });
  }

  for (const l of f.loading) add('major', 'stuck-loading', `Still showing "${l.text}" after the page settled.`, { key: `${l.text}`, element: l.el });
  for (const b of f.blank) add('major', 'blank-area', `Blank ${b.rect.w}x${b.rect.h}px area${b.context ? ` in "${b.context}"` : ''} with no content or empty-state message.`, { key: `${b.el}|${b.context}`, element: b.el, source: hints([b.context]) });
  for (const i of f.images) add('major', 'broken-image', `Image "${i.alt}" failed to load (${i.src.slice(0, 120)}).`, { key: i.alt, element: i.el });

  if (shot.expect?.anyText?.length && !shot.expect.anyText.some((t) => f.text.includes(t)) && !issues.some((i) => i.check === 'empty-state')) {
    const why = shot.expect.why ? `${shot.expect.why}, but no empty-state message is shown` : 'No empty-state message is shown';
    add('major', 'empty-state', `${why} (looked for ${shot.expect.anyText.map((t) => `"${t}"`).join(' / ')}). Check the screenshot for zeros or blank areas standing in for "no data".`, { key: `expect|${shot.id}` });
  }
  for (const t of shot.expect?.noText || []) {
    if (f.text.includes(t)) add('major', 'empty-state', `Unexpected "${t}" shown for a scenario that has data.`, { key: `unexpected|${t}` });
  }
  return issues;
}

const ord = (n) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** Groups identical findings across shots/viewports. */
export function aggregate(issues) {
  const groups = new Map();
  for (const i of issues) {
    const k = `${i.check}|${i.key ?? i.message}`;
    let g = groups.get(k);
    if (!g) {
      g = { ...i, severity: i.severity, pages: new Set(), viewports: new Set(), shots: [], count: 0, screenshots: [], examples: new Set() };
      groups.set(k, g);
    }
    g.count++;
    if (i.example) g.examples.add(i.example);
    g.pages.add(i.page);
    g.viewports.add(i.viewport);
    g.shots.push(`${i.viewport}/${i.shot}`);
    if (i.screenshot) g.screenshots.push(i.screenshot);
    if (rankOf(i.severity) < rankOf(g.severity)) { g.severity = i.severity; g.message = i.message; g.screenshot = i.screenshot; }
    else if (!i.viewport.startsWith('phone') && g.viewport.startsWith('phone')) { g.message = i.message; g.screenshot = i.screenshot; g.viewport = i.viewport; }
  }
  return [...groups.values()]
    .map((g) => {
      const ex = [...g.examples];
      const message = ex.length > 1 ? `${g.message} Seen for: ${ex.slice(0, 8).join(', ')}${ex.length > 8 ? '…' : ''}.` : g.message;
      return { ...g, message, examples: ex, pages: [...g.pages], viewports: [...g.viewports], screenshots: [...new Set(g.screenshots)].slice(0, 6) };
    })
    .sort((a, b) => rankOf(a.severity) - rankOf(b.severity) || b.count - a.count || a.check.localeCompare(b.check));
}

const mdEsc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function writeReports(outDir, run) {
  const issues = aggregate(run.shots.flatMap((s) => s.issues));
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, issues.filter((i) => i.severity === s).length]));
  const json = { ...run, summary: { counts, issues: issues.length, shots: run.shots.length }, issues };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(json, null, 2));

  const L = [];
  L.push(`# UI QA report — ${run.startedAt.slice(0, 19).replace('T', ' ')}`, '');
  L.push(`- App: ${run.baseUrl} (${run.browser}), seed run \`${run.seed?.runId ?? 'none'}\` (${run.seed?.events?.map((e) => `${e.scenario}: ${e.id}`).join(', ') ?? 'not seeded'})`);
  L.push(`- Viewports: ${run.viewports.map((v) => `${v.name} ${v.width}x${v.height}`).join(', ')}; ${run.shots.length} screens in ${Math.round(run.durationMs / 1000)}s`);
  L.push(`- Issues: **${counts.critical} critical, ${counts.major} major, ${counts.minor} minor**, ${counts.info} info (identical findings grouped across pages and viewports)`);
  L.push(`- Screenshots: \`${path.relative(run.repoRoot, outDir)}/screenshots/<viewport>/<screen>.png\` (viewport) and \`*.full.jpg\` (full page)`);
  if (run.harness.length) L.push('', '## Harness notes', '', ...run.harness.map((h) => `- ${h}`));
  L.push('', '## Issues', '', '| # | Sev | Check | Page(s) | Viewports | Finding | Screenshot | Source |', '|---|---|---|---|---|---|---|---|');
  issues.filter((i) => i.severity !== 'info').forEach((i, n) => {
    L.push(`| ${n + 1} | ${i.severity} | ${i.check} | ${mdEsc(i.pages.join(', '))} | ${i.viewports.map((v) => v.replace('tablet-', 't-')).join(', ')} | ${mdEsc(i.message)}${i.count > 1 ? ` _(x${i.count})_` : ''} | ${i.screenshot ? `[png](${i.screenshot})` : ''} | ${mdEsc((i.source || []).join(', '))} |`);
  });
  const info = issues.filter((i) => i.severity === 'info');
  if (info.length) L.push('', '<details><summary>Info</summary>', '', ...info.map((i) => `- ${i.message}`), '', '</details>');
  L.push('', '## Screens', '', `| Screen | Page | ${run.viewports.map((v) => v.name).join(' | ')} |`, `|---|---|${run.viewports.map(() => '---').join('|')}|`);
  const byId = new Map();
  for (const s of run.shots) { if (!byId.has(s.id)) byId.set(s.id, { route: s.url, cells: {} }); byId.get(s.id).cells[s.viewport] = s; }
  for (const [id, row] of byId) {
    const cells = run.viewports.map((v) => {
      const s = row.cells[v.name];
      if (!s) return '';
      if (!s.screenshots?.fold) return s.stepErrors?.length ? 'failed' : '';
      const n = s.issues.filter((i) => i.severity === 'critical' || i.severity === 'major').length;
      return `[view](${s.screenshots.fold})${s.screenshots.full ? ` · [full](${s.screenshots.full})` : ''}${n ? ` · ${n}!` : ''}`;
    });
    L.push(`| ${id} | ${mdEsc(row.route)} | ${cells.join(' | ')} |`);
  }
  L.push('', '_`N!` = critical/major findings on that screen. Look at the screenshots too: these checks cannot judge hierarchy, legibility or whether a chart answers the question._', '');
  fs.writeFileSync(path.join(outDir, 'report.md'), L.join('\n'));
  return { issues, counts };
}
