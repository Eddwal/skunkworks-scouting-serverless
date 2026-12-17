import { alliancePoints } from './predict';
import { breakdownSum, nonFoulScore, type ScheduleMatch } from './schedule';
import type { MatchRow, Season, TeamSummary } from './types';

/**
 * How far scouted alliance totals land from the official ones. Only
 * alliances with all three robots scouted count. Residual = scouted − official,
 * so negative means the scouts under-counted.
 */

export interface AllianceResidual {
  matchKey: string;
  label: string;
  alliance: 'red' | 'blue';
  /** One entry per calibration entry that the breakdown has: label -> [scouted, official]. */
  entries: Record<string, { scouted: number; official: number }>;
  scouts: string[];
}

export function allianceResiduals(season: Season, schedule: readonly ScheduleMatch[], summaries: readonly TeamSummary[]): AllianceResidual[] {
  const rowsByKey = new Map<string, MatchRow>();
  for (const s of summaries) for (const r of s.rows) rowsByKey.set(`${r.matchKey}|${r.team}`, r);
  const out: AllianceResidual[] = [];
  for (const m of schedule) {
    if (!m.result) continue;
    for (const alliance of ['red', 'blue'] as const) {
      const teams = m[alliance];
      const rows = teams.map((t) => rowsByKey.get(`${m.matchKey}|${t}`)).filter((r): r is MatchRow => !!r);
      if (teams.length !== 3 || rows.length !== 3) continue;
      const official = m.result[alliance];
      const entries: AllianceResidual['entries'] = {};
      for (const e of season.calibration.entries) {
        if (e.metric === 'points') {
          entries[e.label] = { scouted: alliancePoints(season, rows), official: nonFoulScore(season, official) };
          continue;
        }
        const value = breakdownSum(official.breakdown, e.keys, e.subtract);
        if (value === null) continue;
        entries[e.label] = { scouted: rows.reduce((s, r) => s + (r.values[e.metric] ?? 0), 0), official: value };
      }
      if (!season.calibration.entries.some((e) => e.metric === 'points')) {
        entries['Points (no fouls)'] = { scouted: alliancePoints(season, rows), official: nonFoulScore(season, official) };
      }
      out.push({ matchKey: m.matchKey, label: m.label, alliance, entries, scouts: [...new Set(rows.map((r) => r.scoutId))] });
    }
  }
  return out;
}

export interface ResidualStats {
  n: number;
  meanScouted: number;
  meanOfficial: number;
  /** Mean of scouted − official. */
  bias: number;
  /** Mean of |scouted − official|. */
  meanAbs: number;
}

function stats(pairs: { scouted: number; official: number }[]): ResidualStats | null {
  if (pairs.length === 0) return null;
  const n = pairs.length;
  const sum = (f: (p: { scouted: number; official: number }) => number) => pairs.reduce((s, p) => s + f(p), 0) / n;
  return {
    n,
    meanScouted: sum((p) => p.scouted),
    meanOfficial: sum((p) => p.official),
    bias: sum((p) => p.scouted - p.official),
    meanAbs: sum((p) => Math.abs(p.scouted - p.official)),
  };
}

/** Per calibration entry, in the season's order. */
export function entryAccuracy(season: Season, residuals: readonly AllianceResidual[]): { label: string; unattributed: boolean; stats: ResidualStats }[] {
  const labels = [...new Set(residuals.flatMap((r) => Object.keys(r.entries)))];
  const order = season.calibration.entries.map((e) => e.label);
  labels.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return labels.flatMap((label) => {
    const s = stats(residuals.flatMap((r) => (r.entries[label] ? [r.entries[label]] : [])));
    const entry = season.calibration.entries.find((e) => e.label === label);
    const unattributed = !!entry && entry.keys.some((k) => season.calibration.unattributed.includes(k));
    return s ? [{ label, unattributed, stats: s }] : [];
  });
}

/** Scouts whose alliances read high or low, on the points entry. A residual is shared by the alliance's scouts. */
export function scoutAccuracy(residuals: readonly AllianceResidual[], label = 'Points (no fouls)'): { scout: string; stats: ResidualStats }[] {
  const by = new Map<string, { scouted: number; official: number }[]>();
  for (const r of residuals) {
    const e = r.entries[label];
    if (!e) continue;
    for (const s of r.scouts) by.set(s, [...(by.get(s) ?? []), e]);
  }
  return [...by]
    .map(([scout, pairs]) => ({ scout, stats: stats(pairs)! }))
    .sort((a, b) => Math.abs(b.stats.bias) - Math.abs(a.stats.bias));
}

/** Per-scout numbers mean little before this many fully scouted alliances. */
export const MIN_ACCURACY_ALLIANCES = 10;
