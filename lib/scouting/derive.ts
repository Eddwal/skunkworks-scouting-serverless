import { parseMatchKey, reportId, type Report } from './report';
import { summarize } from './stats';
import {
  FUNCTIONAL_STATUSES,
  PHASE_IDS,
  ROBOT_STATUSES,
  type Incident,
  type MatchRow,
  type MetricDef,
  type PhaseId,
  type RobotStatus,
  type RowInput,
  type Season,
  type TeamSummary,
} from './types';

/**
 * The one pure function every number on every screen comes from:
 * raw reports + a season file -> match rows and team summaries.
 * Same input, same output (apart from `derivedAt`), so recompute is safe to
 * run any time.
 */

export function deriveMatchRow(report: Report, season: Season): MatchRow {
  const key = parseMatchKey(report.matchKey);
  const c = report.core;
  const played = c.status !== 'no-show';
  const functional = FUNCTIONAL_STATUSES.includes(c.status);

  const cells: MatchRow['cells'] = {};
  const support: MatchRow['support'] = {};
  const points = { auto: 0, teleop: 0, endgame: 0, total: 0 };

  if (played) {
    for (const cell of season.cells) {
      const byPhase = report.body.cells[cell.id];
      if (!byPhase) continue;
      for (const phase of cell.phases) {
        const v = byPhase[phase];
        if (!v || (v.made === 0 && v.missed === 0)) continue;
        (cells[cell.id] ??= {})[phase] = { made: v.made, missed: cell.trackMisses ? v.missed : 0 };
        points[phase] += v.made * (cell.points[phase] ?? 0);
      }
    }
    for (const action of season.supportActions) {
      const n = report.body.support[action.id];
      if (n) support[action.id] = n;
    }
    if (c.mobility) points.auto += season.mobilityPoints;
    const tier = season.endgame.tiers.find((t) => t.id === c.endgame.achieved);
    points.endgame += tier?.points ?? 0;
  }
  points.total = points.auto + points.teleop + points.endgame;

  const ratings: Record<string, number | null> = {};
  for (const d of season.defense) {
    const r = c.defense.ratings[d.id];
    ratings[d.id] = played && typeof r === 'number' ? r : null;
  }

  const row: RowInput = {
    reportId: reportId(report.matchKey, report.team),
    eventId: report.eventId,
    matchKey: report.matchKey,
    compLevel: key.compLevel,
    setNumber: key.setNumber,
    matchNumber: key.matchNumber,
    order: key.order,
    label: key.label,
    team: report.team,
    station: report.station,
    scoutId: report.scoutId,
    status: c.status,
    played,
    functional,
    tipped: c.tipped,
    troublePhase: c.troublePhase,
    failureTags: [...c.failureTags],
    mobility: played && c.mobility,
    startZone: played ? c.startZone : null,
    endgame: played ? { ...c.endgame } : { attempted: season.endgame.tiers[0].id, achieved: season.endgame.tiers[0].id },
    fouls: played ? { ...c.fouls } : { minor: 0, major: 0, card: 'none' },
    intakeSources: played ? [...c.intakeSources] : [],
    defense: { ratings, playedOn: played ? c.defense.playedOn : null, wasDefended: played && c.defense.wasDefended },
    note: c.note.trim(),
    cells,
    support,
    points,
    foulPointsGiven: played ? c.fouls.minor * season.fouls.minor + c.fouls.major * season.fouls.major : 0,
    plugin: {},
  };
  if (season.plugin?.deriveRow && played) {
    row.plugin = season.plugin.deriveRow(row, report.body.extra);
  }

  const values: Record<string, number | null> = {};
  for (const m of season.metrics) {
    values[m.id] = !played && m.sample !== 'all' ? null : finiteOrNull(m.value(row));
  }
  return { ...row, values };
}

function finiteOrNull(v: number | null): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Rows in a metric's sample. */
export function sampleRows(rows: readonly MatchRow[], metric: Pick<MetricDef, 'sample'>): MatchRow[] {
  switch (metric.sample) {
    case 'all':
      return [...rows];
    case 'played':
      return rows.filter((r) => r.played);
    case 'functional':
      return rows.filter((r) => r.functional);
  }
}

/** A metric's non-null values over its sample, in match order. */
export function metricValues(rows: readonly MatchRow[], metric: MetricDef): number[] {
  const out: number[] = [];
  for (const r of sampleRows(rows, metric)) {
    const v = r.values[metric.id];
    if (typeof v === 'number') out.push(v);
  }
  return out;
}

const byOrder = (a: MatchRow, b: MatchRow) => a.order - b.order || a.reportId.localeCompare(b.reportId);

function meanOf(values: number[]): { n: number; mean: number } | null {
  if (values.length === 0) return null;
  return { n: values.length, mean: values.reduce((s, v) => s + v, 0) / values.length };
}

export function deriveTeamSummary(
  eventId: string,
  team: string,
  teamRows: readonly MatchRow[],
  season: Season,
  derivedAt: string,
): TeamSummary {
  const rows = [...teamRows].sort(byOrder);
  const reports = rows.length;
  const played = rows.filter((r) => r.played).length;
  const functional = rows.filter((r) => r.functional).length;
  const pFunctional = reports > 0 ? functional / reports : null;

  const metrics: TeamSummary['metrics'] = {};
  const expected: TeamSummary['expected'] = {};
  for (const m of season.metrics) {
    const stats = summarize(metricValues(rows, m));
    metrics[m.id] = stats;
    if (m.sample === 'functional') expected[m.id] = stats && pFunctional !== null ? pFunctional * stats.mean : null;
  }

  const counts = Object.fromEntries(ROBOT_STATUSES.map((s) => [s, 0])) as Record<RobotStatus, number>;
  const failureTags: Record<string, number> = {};
  const incidents: Incident[] = [];
  const cards = { yellow: 0, red: 0 };
  let tipped = 0;
  for (const r of rows) {
    counts[r.status] += 1;
    if (r.tipped) tipped += 1;
    if (r.fouls.card === 'yellow') cards.yellow += 1;
    if (r.fouls.card === 'red') cards.red += 1;
    for (const t of r.failureTags) failureTags[t] = (failureTags[t] ?? 0) + 1;
    if (r.status !== 'normal' || r.tipped) {
      incidents.push({ matchKey: r.matchKey, label: r.label, status: r.status, tags: r.failureTags, phase: r.troublePhase, tipped: r.tipped });
    }
  }

  const tiers: TeamSummary['endgame']['tiers'] = Object.fromEntries(
    season.endgame.tiers.map((t) => [t.id, { attempted: 0, achieved: 0 }]),
  );
  const startZones: Record<string, number> = {};
  const intakeSources: Record<string, number> = {};
  const playedOn: Record<string, number> = {};
  let defendedMatches = 0;
  const defendedPts: number[] = [];
  const undefendedPts: number[] = [];
  for (const r of rows) {
    if (!r.played) continue;
    if (tiers[r.endgame.attempted]) tiers[r.endgame.attempted].attempted += 1;
    if (tiers[r.endgame.achieved]) tiers[r.endgame.achieved].achieved += 1;
    if (r.startZone) startZones[r.startZone] = (startZones[r.startZone] ?? 0) + 1;
    for (const s of r.intakeSources) intakeSources[s] = (intakeSources[s] ?? 0) + 1;
    if (r.defense.playedOn) playedOn[r.defense.playedOn] = (playedOn[r.defense.playedOn] ?? 0) + 1;
    if (r.defense.wasDefended) defendedMatches += 1;
    if (r.functional) (r.defense.wasDefended ? defendedPts : undefendedPts).push(r.points.total);
  }
  let best: string | null = null;
  season.endgame.tiers.forEach((t, i) => {
    if (i > 0 && tiers[t.id].achieved > 0) best = t.id;
  });

  return {
    eventId,
    team,
    season: season.year,
    seasonVersion: season.version,
    derivedAt,
    reports,
    played,
    functional,
    noShows: counts['no-show'],
    pFunctional,
    metrics,
    expected,
    reliability: { counts, tipped, cards, failureTags, incidents },
    endgame: { tiers, best },
    startZones,
    intakeSources,
    defense: {
      playedOn,
      defendedMatches,
      pointsDefended: meanOf(defendedPts),
      pointsUndefended: meanOf(undefendedPts),
    },
    notes: rows
      .filter((r) => r.note.length > 0)
      .map((r) => ({ matchKey: r.matchKey, label: r.label, note: r.note, tags: r.failureTags, status: r.status })),
    rows,
  };
}

/**
 * Keeps one report per robot per match. When two exist (a re-upload after a
 * correction, a QR and a direct submit), the later `recordedAt` wins.
 */
export function latestReports(reports: readonly Report[]): Report[] {
  const byId = new Map<string, Report>();
  for (const r of reports) {
    const id = reportId(r.matchKey, r.team);
    const prev = byId.get(id);
    if (!prev || prev.recordedAt <= r.recordedAt) byId.set(id, r);
  }
  return [...byId.values()];
}

export interface Derived {
  matchRows: MatchRow[];
  teamSummaries: TeamSummary[];
}

export function derive(
  reports: readonly Report[],
  season: Season,
  opts: { derivedAt?: string; eventId?: string } = {},
): Derived {
  const derivedAt = opts.derivedAt ?? new Date().toISOString();
  const matchRows = latestReports(reports)
    .filter((r) => r.season === season.year)
    .map((r) => deriveMatchRow(r, season))
    .sort(byOrder);
  const byTeam = new Map<string, MatchRow[]>();
  for (const row of matchRows) {
    const list = byTeam.get(row.team) ?? [];
    list.push(row);
    byTeam.set(row.team, list);
  }
  const teamSummaries = [...byTeam.entries()]
    .sort(([a], [b]) => Number(a) - Number(b) || a.localeCompare(b))
    .map(([team, rows]) => deriveTeamSummary(opts.eventId ?? rows[0].eventId, team, rows, season, derivedAt));
  return { matchRows, teamSummaries };
}

/** Points per phase for a list of phases (chart helper). */
export function phasePoints(row: MatchRow, phases: readonly PhaseId[] = PHASE_IDS): number[] {
  return phases.map((p) => row.points[p]);
}
