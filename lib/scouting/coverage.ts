import { cellMetricId } from './define-season';
import type { CellDef, RpRule, Season, TeamSummary } from './types';

/** Coverage: which scoring cells a robot covers. Pure helpers, client-safe. */

/** Cells shown in a coverage matrix (the season can opt a cell out). */
export const coverageCells = (season: Season): CellDef[] => season.cells.filter((c) => c.coverage !== false);

export interface CoverageStat {
  /** Mean made per match, over the metric's sample. */
  mean: number | null;
  /** Share of those matches with at least one made. */
  share: number | null;
  n: number;
}

export function coverageStat(summary: TeamSummary | null | undefined, cellId: string): CoverageStat {
  const values = (summary?.rows ?? []).map((r) => r.values[cellMetricId(cellId)]).filter((v): v is number => v !== null && v !== undefined);
  if (values.length === 0) return { mean: null, share: null, n: 0 };
  return { mean: values.reduce((s, v) => s + v, 0) / values.length, share: values.filter((v) => v > 0).length / values.length, n: values.length };
}

/** Every per-cell ranking-point rule, including ones nested in an 'all' rule. */
export function perCellRules(season: Season): Extract<RpRule, { kind: 'per-cell' }>[] {
  const flat = (r: RpRule): RpRule[] => (r.kind === 'all' ? r.rules.flatMap(flat) : [r]);
  return season.rankingPoints.flatMap(flat).filter((r): r is Extract<RpRule, { kind: 'per-cell' }> => r.kind === 'per-cell');
}

/** True when the season has a ranking point that needs several cells covered. */
export const hasCoverageRule = (season: Season) => perCellRules(season).length > 0;

/** cellId -> the best average any team has on that cell. */
export function coverageScale(season: Season, summaries: readonly TeamSummary[]): Record<string, number> {
  return Object.fromEntries(coverageCells(season).map((c) => [c.id, Math.max(0, ...summaries.map((s) => coverageStat(s, c.id).mean ?? 0))]));
}
