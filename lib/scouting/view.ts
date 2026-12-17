import { defenseMetricId } from './define-season';
import { rankTeams, type Rank } from './rank';
import { countLabel } from './stats';
import { STATUS_LABELS, type MatchRow, type MetricDef, type MetricStats, type Season, type TeamSummary } from './types';

/**
 * Pure helpers the components share. Client-safe: no Firebase, no React.
 */

/** The value a metric is ranked, sorted and tiled by. */
export function headlineValue(stats: MetricStats | null | undefined, metric: Pick<MetricDef, 'headline'>): number | null {
  if (!stats) return null;
  return metric.headline === 'median' ? stats.median : stats.mean;
}

export type EventRanks = Record<string, Record<string, Rank>>;

/**
 * In-event rank of every team on every metric (ties compared as displayed).
 * A metric where every team with data is tied gets no ranks: "T-1st of 30"
 * for everyone says nothing.
 */
export function rankAll(summaries: readonly TeamSummary[], season: Season): EventRanks {
  const out: EventRanks = {};
  for (const m of season.metrics) {
    const digits = m.unit === 'rate' ? 2 : (m.digits ?? 1);
    const ranks = rankTeams(
      summaries.map((s) => ({ team: s.team, value: headlineValue(s.metrics[m.id], m) })),
      m.direction,
      { digits },
    );
    const values = [...ranks.values()];
    const allTied = values.length > 1 && values.every((r) => r.rank === 1);
    out[m.id] = allTied ? {} : Object.fromEntries(ranks);
  }
  return out;
}

/** Match-weighted event average of a metric (pooled over every team's sample). */
export function eventAverage(summaries: readonly TeamSummary[], metricId: string): number | null {
  let sum = 0;
  let n = 0;
  for (const s of summaries) {
    const st = s.metrics[metricId];
    if (!st) continue;
    sum += st.mean * st.n;
    n += st.n;
  }
  return n > 0 ? sum / n : null;
}

export const tableMetrics = (season: Season) => season.metrics.filter((m) => m.roles?.table !== false);
export const seriesMetrics = (season: Season) => season.metrics.filter((m) => m.roles?.series);
export const tileMetrics = (season: Season) => season.metrics.filter((m) => m.roles?.tile);
export const radarMetrics = (season: Season) => season.metrics.filter((m) => m.roles?.radar);

export function metricById(season: Season): Record<string, MetricDef> {
  return Object.fromEntries(season.metrics.map((m) => [m.id, m]));
}

/** A summary derived with an older season file. */
export function isStale(summary: Pick<TeamSummary, 'seasonVersion' | 'season'>, season: Season): boolean {
  return summary.season !== season.year || summary.seasonVersion !== season.version;
}

export function labelFor(options: readonly { id: string; label: string }[], id: string): string {
  return options.find((o) => o.id === id)?.label ?? id;
}

/**
 * Reliability, leading with counts: "Worked 7 of 9 · died 1 (Q23: intake) · no-show 1".
 * With only ~8 matches, the count is more honest than a rate.
 */
export function reliabilityText(summary: TeamSummary, season: Season): string {
  const c = summary.reliability.counts;
  const parts = [`Worked ${countLabel(summary.functional, summary.reports)}`];
  const failures: [keyof typeof c, string][] = [
    ['dead', 'died'],
    ['drive-only', 'drive only'],
    ['partial', 'partly broken'],
    ['no-show', 'no-show'],
  ];
  for (const [status, word] of failures) {
    if (c[status] === 0) continue;
    const where = summary.reliability.incidents
      .filter((i) => i.status === status)
      .slice(0, 3)
      .map((i) => (i.tags.length ? `${i.label}: ${i.tags.map((t) => labelFor(season.failureTags, t).toLowerCase()).join(', ')}` : i.label));
    parts.push(`${word} ${c[status]}${where.length ? ` (${where.join('; ')})` : ''}`);
  }
  if (summary.reliability.tipped) parts.push(`tipped ${summary.reliability.tipped}`);
  return parts.join(' · ');
}

export function statusLabel(row: Pick<MatchRow, 'status'>): string {
  return STATUS_LABELS[row.status];
}

/** Endgame record for one tier: "Deep cage 5 of 7". */
export function endgameText(summary: TeamSummary, season: Season): string {
  const best = [...season.endgame.tiers].reverse().find((t, i, arr) => i < arr.length - 1 && summary.endgame.tiers[t.id]?.attempted > 0);
  if (!best) return 'No endgame attempts';
  const tries = summary.rows.filter((r) => r.played && r.endgame.attempted === best.id);
  const made = tries.filter((r) => r.endgame.achieved === best.id).length;
  return `${best.label} ${countLabel(made, tries.length)}`;
}

export interface WatchItem {
  team: string;
  kind: 'reliability' | 'low-data' | 'defense' | 'fouls' | 'tipped' | 'unscouted';
  /** 0 = most important. */
  severity: number;
  text: string;
}

/**
 * Things a strategist should know about the six robots, worded plainly and
 * built only from core fields, so they work for any season.
 */
export function watchFor(season: Season, teams: readonly string[], summaries: readonly TeamSummary[]): WatchItem[] {
  const byTeam = new Map(summaries.map((s) => [s.team, s]));
  const foulAvg = eventAverage(summaries, 'foulPoints');
  const items: WatchItem[] = [];
  for (const team of teams) {
    const s = byTeam.get(team);
    if (!s || s.reports === 0) {
      items.push({ team, kind: 'unscouted', severity: 1, text: `${team}: no scouted matches` });
      continue;
    }
    const c = s.reliability.counts;
    const failed: [number, string][] = [
      [c.dead, 'died'],
      [c['no-show'], 'no-show'],
      [c['drive-only'], 'drive only'],
    ];
    for (const [k, word] of failed) {
      if (k === 0) continue;
      const status = word === 'died' ? 'dead' : word === 'no-show' ? 'no-show' : 'drive-only';
      const tags = [...new Set(s.reliability.incidents.filter((i) => i.status === status).flatMap((i) => i.tags))].map((t) => labelFor(season.failureTags, t).toLowerCase());
      items.push({ team, kind: 'reliability', severity: 0, text: `${team}: ${word} ${countLabel(k, s.reports)}${tags.length ? ` (${tags.join(', ')})` : ''}` });
    }
    if (s.reliability.tipped > 0) items.push({ team, kind: 'tipped', severity: 1, text: `${team}: tipped over ${countLabel(s.reliability.tipped, s.played)}` });
    if (s.reports < 4) items.push({ team, kind: 'low-data', severity: 2, text: `${team}: only ${s.reports} scouted ${s.reports === 1 ? 'match' : 'matches'}, so treat its numbers as rough` });

    let best: { label: string; mean: number; n: number } | null = null;
    for (const d of season.defense) {
      const st = s.metrics[defenseMetricId(d.id)];
      if (st && st.n >= 2 && st.mean >= 3.5 && (!best || st.mean > best.mean)) best = { label: d.label, mean: st.mean, n: st.n };
    }
    if (best) items.push({ team, kind: 'defense', severity: 1, text: `${team}: strong defender (${best.label.toLowerCase()} ${best.mean.toFixed(1)}, rated in ${best.n})` });

    const fouls = s.metrics.foulPoints;
    if (fouls && fouls.n >= 3 && foulAvg !== null && fouls.mean >= Math.max(2 * foulAvg, season.fouls.major || 1)) {
      items.push({ team, kind: 'fouls', severity: 1, text: `${team}: gives away ${fouls.mean.toFixed(1)} foul points a match (event average ${foulAvg.toFixed(1)})` });
    }
  }
  return items.sort((a, b) => a.severity - b.severity);
}
