import type { OwnRatings } from './opr';
import { rankTeams, type Rank } from './rank';
import type { Season, TeamSummary } from './types';
import { headlineValue } from './view';

/**
 * Outside ratings, used only to cross-check what our scouts saw. Stored per
 * team in events/{eventId}/external/{team}. Client-safe.
 */
export interface ExternalTeam {
  team: string;
  tba: { opr: number; dpr: number; ccwm: number } | null;
  statbotics: { epa: number; auto: number | null; teleop: number | null; endgame: number | null } | null;
  fetchedAt: { tba?: string; statbotics?: string };
}

export interface RatingSource {
  id: 'epa' | 'tba-opr' | 'own-opr';
  label: string;
  /** ISO time it was fetched; null for ratings we compute ourselves. */
  fetchedAt: string | null;
  values: Record<string, number>;
  note: string;
}

/**
 * Below this many matches per team, our own OPR is mostly noise: on a 2025
 * fixture its average error was 21 pts at 6 matches and 11 at 10.
 */
export const MIN_OPR_MATCHES = 8;

/**
 * The rating to compare scouting with: EPA when Statbotics answered for most
 * teams, else TBA's OPR, else our own OPR from imported results.
 */
export function pickRating(external: Record<string, ExternalTeam>, own: OwnRatings | null, teamCount: number): RatingSource | null {
  const list = Object.values(external);
  const half = Math.max(1, teamCount / 2);
  const epa = list.filter((e) => e.statbotics);
  if (epa.length >= half) {
    return {
      id: 'epa',
      label: 'Statbotics EPA',
      fetchedAt: epa.map((e) => e.fetchedAt.statbotics ?? '').sort().at(-1) || null,
      values: Object.fromEntries(epa.map((e) => [e.team, e.statbotics!.epa])),
      note: 'Expected points added, from Statbotics.',
    };
  }
  const tba = list.filter((e) => e.tba);
  if (tba.length >= half) {
    return {
      id: 'tba-opr',
      label: 'TBA OPR',
      fetchedAt: tba.map((e) => e.fetchedAt.tba ?? '').sort().at(-1) || null,
      values: Object.fromEntries(tba.map((e) => [e.team, e.tba!.opr])),
      note: "The Blue Alliance's OPR. It includes foul points drawn, so expect it to run a little above scouted points.",
    };
  }
  if (own && own.minMatchesPerTeam >= MIN_OPR_MATCHES) {
    return {
      id: 'own-opr',
      label: 'OPR (ours)',
      fetchedAt: null,
      values: own.oprNoFoul,
      note: `Computed here from ${own.matches} official results (at least ${own.minMatchesPerTeam} per team), without foul points. Expect a few points of noise either way.`,
    };
  }
  return null;
}

export interface CrossCheckRow {
  team: string;
  scouted: number | null;
  external: number | null;
  scoutedRank: Rank | null;
  externalRank: Rank | null;
  /** scoutedRank − externalRank; positive = we rank them lower than the rating does. */
  gap: number | null;
  flagged: boolean;
}

export const GAP_FLAG = 5;

/** Scouted points rank against the outside rating's rank, among teams that have both. */
export function crossCheck(season: Season, summaries: readonly TeamSummary[], rating: RatingSource): CrossCheckRow[] {
  const points = season.metrics.find((m) => m.id === 'points')!;
  const both = summaries.filter((s) => s.metrics.points && rating.values[s.team] !== undefined);
  const sRanks = rankTeams(both.map((s) => ({ team: s.team, value: headlineValue(s.metrics.points, points) })), 'higher', { digits: 1 });
  const eRanks = rankTeams(both.map((s) => ({ team: s.team, value: rating.values[s.team] })), 'higher', { digits: 1 });
  return summaries
    .map((s) => {
      const sr = sRanks.get(s.team) ?? null;
      const er = eRanks.get(s.team) ?? null;
      const gap = sr && er ? sr.rank - er.rank : null;
      return {
        team: s.team,
        scouted: headlineValue(s.metrics.points, points),
        external: rating.values[s.team] ?? null,
        scoutedRank: sr,
        externalRank: er,
        gap,
        flagged: gap !== null && Math.abs(gap) >= GAP_FLAG,
      };
    })
    .sort((a, b) => (a.scoutedRank?.rank ?? 1e9) - (b.scoutedRank?.rank ?? 1e9) || Number(a.team) - Number(b.team));
}
