import { nonFoulScore, type ScheduleMatch } from './schedule';
import { hashString, seededRandom } from './stats';
import { PHASE_IDS, type MatchRow, type PhaseId, type Season, type TeamSummary } from './types';

/**
 * Alliance score prediction, bootstrapped from each robot's own matches:
 * every sample draws one real match per robot (no-shows and deaths
 * included, so reliability is built in), applies the season's per-cell
 * alliance caps, and sums. A robot with no data draws from the whole event.
 * Fouls are left out; compare with the official score minus foul points.
 */

export interface RobotExpectation {
  team: string;
  /** Matches drawn from; 0 = drew from the event pool. */
  n: number;
  /** Mean points per phase across its matches (no-shows count as 0), times the calibration factor. */
  phases: Record<PhaseId, number>;
  total: number;
}

export interface AlliancePrediction {
  mean: number;
  /** 10th and 90th percentile of the bootstrap. */
  lo: number;
  hi: number;
  robots: RobotExpectation[];
}

export interface MatchPrediction {
  red: AlliancePrediction;
  blue: AlliancePrediction;
  pRedWin: number;
  samples: number;
  /** Multiplier from comparing past predictions with real scores (1 = none yet). */
  calibration: { factor: number; matches: number };
}

function expectation(team: string, rows: readonly MatchRow[]): RobotExpectation {
  const phases = Object.fromEntries(PHASE_IDS.map((p) => [p, 0])) as Record<PhaseId, number>;
  for (const r of rows) for (const p of PHASE_IDS) phases[p] += r.points[p] / rows.length;
  return { team, n: rows.length, phases, total: PHASE_IDS.reduce((s, p) => s + phases[p], 0) };
}

/** Points an alliance scores from a set of drawn rows, with alliance caps applied. */
export function alliancePoints(season: Season, rows: readonly MatchRow[]): number {
  let total = 0;
  for (const r of rows) total += r.points.total;
  for (const cell of season.cells) {
    if (!cell.capPerAlliance) continue;
    let made = 0;
    for (const r of rows) for (const p of cell.phases) made += r.cells[cell.id]?.[p]?.made ?? 0;
    const excess = made - cell.capPerAlliance;
    if (excess > 0) {
      // Over the cap: take the excess off at the cheapest phase's value.
      const cheapest = Math.min(...cell.phases.map((p) => cell.points[p] ?? 0));
      total -= excess * cheapest;
    }
  }
  return total;
}

function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

export function predictMatch(
  season: Season,
  red: readonly string[],
  blue: readonly string[],
  summaries: readonly TeamSummary[],
  opts: { samples?: number; calibration?: { factor: number; matches: number } } = {},
): MatchPrediction {
  const samples = opts.samples ?? 2000;
  const calibration = opts.calibration ?? { factor: 1, matches: 0 };
  const byTeam = new Map(summaries.map((s) => [s.team, s.rows]));
  const pool = summaries.flatMap((s) => s.rows);
  const draws = (team: string) => {
    const own = byTeam.get(team) ?? [];
    return own.length > 0 ? own : pool;
  };
  const rand = seededRandom(hashString([...red, '|', ...blue].join(',')));

  const run = (teams: readonly string[]) => {
    const sources = teams.map(draws);
    const totals: number[] = [];
    for (let i = 0; i < samples; i++) {
      const picked: MatchRow[] = [];
      for (const src of sources) if (src.length) picked.push(src[Math.floor(rand() * src.length)]);
      totals.push(alliancePoints(season, picked) * calibration.factor);
    }
    return totals;
  };
  const redTotals = run(red);
  const blueTotals = run(blue);
  let redWins = 0;
  for (let i = 0; i < samples; i++) {
    if (redTotals[i] > blueTotals[i]) redWins += 1;
    else if (redTotals[i] === blueTotals[i]) redWins += 0.5;
  }

  const summarize = (teams: readonly string[], totals: number[]): AlliancePrediction => {
    const sorted = [...totals].sort((a, b) => a - b);
    return {
      mean: totals.reduce((s, v) => s + v, 0) / Math.max(1, totals.length),
      lo: percentile(sorted, 0.1),
      hi: percentile(sorted, 0.9),
      robots: teams.map((t) => {
        const own = byTeam.get(t) ?? [];
        const e = expectation(t, own.length ? own : pool);
        // Same scale as the alliance totals, so the bars and totals share one axis.
        const k = calibration.factor;
        const phases = Object.fromEntries(PHASE_IDS.map((p) => [p, e.phases[p] * k])) as Record<PhaseId, number>;
        return { team: t, phases, total: e.total * k, n: own.length };
      }),
    };
  };

  return {
    red: summarize(red, redTotals),
    blue: summarize(blue, blueTotals),
    pRedWin: samples > 0 ? redWins / samples : 0.5,
    samples,
    calibration,
  };
}

/**
 * Scale factor from past matches: real alliance scores (minus fouls) over
 * predicted ones, once at least `minMatches` played matches had all six
 * robots scouted. Clipped to 0.7–1.3 so one odd event can't run away.
 */
export function calibrate(
  season: Season,
  schedule: readonly ScheduleMatch[],
  summaries: readonly TeamSummary[],
  minMatches = 15,
): { factor: number; matches: number } {
  const have = new Set(summaries.filter((s) => s.rows.length > 0).map((s) => s.team));
  let real = 0;
  let predicted = 0;
  let matches = 0;
  for (const m of schedule) {
    if (!m.result) continue;
    if (![...m.red, ...m.blue].every((t) => have.has(t))) continue;
    const p = predictMatch(season, m.red, m.blue, summaries, { samples: 200 });
    real += nonFoulScore(season, m.result.red) + nonFoulScore(season, m.result.blue);
    predicted += p.red.mean + p.blue.mean;
    matches += 1;
  }
  if (matches < minMatches || predicted <= 0) return { factor: 1, matches };
  return { factor: Math.min(1.3, Math.max(0.7, real / predicted)), matches };
}
