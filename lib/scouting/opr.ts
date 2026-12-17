import { breakdownSum, nonFoulScore, type ScheduleMatch } from './schedule';
import type { Season } from './types';

/**
 * Our own OPR: least-squares contribution of each team to its alliances'
 * official scores. Needs only match results, so it works for every season and
 * whenever TBA's OPR (or Statbotics) is unavailable. Component OPRs come from
 * the season's calibration map, e.g. "Auto points".
 */

export interface AllianceObservation {
  teams: readonly string[];
  value: number;
}

/**
 * Solves (AᵀA + λI) x = Aᵀb, where each row of A marks the three teams of an
 * alliance. The small ridge keeps the system solvable early in an event.
 */
export function leastSquaresOpr(observations: readonly AllianceObservation[], ridge = 1e-3): Record<string, number> {
  const teams = [...new Set(observations.flatMap((o) => o.teams))].sort();
  const n = teams.length;
  if (n === 0) return {};
  const index = new Map(teams.map((t, i) => [t, i]));
  const M = Array.from({ length: n }, () => new Float64Array(n));
  const v = new Float64Array(n);
  for (const o of observations) {
    const ids = o.teams.map((t) => index.get(t)!);
    for (const i of ids) {
      v[i] += o.value;
      for (const j of ids) M[i][j] += 1;
    }
  }
  for (let i = 0; i < n; i++) M[i][i] += ridge;

  // Gaussian elimination with partial pivoting (n is at most ~80).
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    [v[c], v[p]] = [v[p], v[c]];
    const d = M[c][c];
    if (Math.abs(d) < 1e-12) continue;
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / d;
      if (f === 0) continue;
      for (let k = c; k < n; k++) M[r][k] -= f * M[c][k];
      v[r] -= f * v[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = v[r];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = Math.abs(M[r][r]) < 1e-12 ? 0 : s / M[r][r];
  }
  return Object.fromEntries(teams.map((t, i) => [t, x[i]]));
}

export interface OwnRatings {
  /** Qualification matches with results used. */
  matches: number;
  /** Fewest of those matches any team played. */
  minMatchesPerTeam: number;
  /** OPR on official scores without foul points (comparable with scouted points). */
  oprNoFoul: Record<string, number>;
  /** OPR on official scores, fouls included (what TBA reports). */
  opr: Record<string, number>;
  /** Component OPRs, keyed by calibration entry label. */
  components: Record<string, Record<string, number>>;
}

export function ownRatings(season: Season, schedule: readonly ScheduleMatch[]): OwnRatings | null {
  const played = schedule.filter((m) => m.compLevel === 'qm' && m.result && m.red.length === 3 && m.blue.length === 3);
  if (played.length === 0) return null;
  const sides = played.flatMap((m) => [
    { teams: m.red, r: m.result!.red },
    { teams: m.blue, r: m.result!.blue },
  ]);
  const counts = new Map<string, number>();
  for (const s of sides) for (const t of s.teams) counts.set(t, (counts.get(t) ?? 0) + 1);

  const components: Record<string, Record<string, number>> = {};
  for (const e of season.calibration.entries) {
    if (e.metric === 'points') continue;
    const obs = sides.flatMap((s) => {
      const value = breakdownSum(s.r.breakdown, e.keys, e.subtract);
      return value === null ? [] : [{ teams: s.teams, value }];
    });
    if (obs.length >= sides.length / 2) components[e.label] = leastSquaresOpr(obs);
  }
  return {
    matches: played.length,
    minMatchesPerTeam: Math.min(...counts.values()),
    opr: leastSquaresOpr(sides.map((s) => ({ teams: s.teams, value: s.r.score }))),
    oprNoFoul: leastSquaresOpr(sides.map((s) => ({ teams: s.teams, value: nonFoulScore(season, s.r) }))),
    components,
  };
}
