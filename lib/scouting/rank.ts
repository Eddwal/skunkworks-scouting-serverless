import type { Direction } from './types';

export interface RankEntry {
  team: string;
  value: number | null | undefined;
}

export interface Rank {
  /** Competition rank: 1 + the number of teams strictly better. */
  rank: number;
  /** True when another team has the same value. */
  tied: boolean;
  /** Teams with data for this stat. */
  of: number;
}

/**
 * The one ranking function for every stat.
 * - Only teams with a value are ranked, and `of` counts them.
 * - Ties share a rank (competition ranking: 1, 2, 2, 4).
 * - `direction` decides what is best, so the fewest fouls ranks 1st.
 * - `digits`, when given, compares values as displayed, so two teams that
 *   both show "12.3" are tied rather than 4th and 5th.
 */
export function rankTeams(
  entries: readonly RankEntry[],
  direction: Direction,
  opts: { digits?: number } = {},
): Map<string, Rank> {
  const scale = opts.digits === undefined ? null : 10 ** opts.digits;
  const key = (v: number) => (scale === null ? v : Math.round(v * scale) / scale);
  const withData = entries
    .filter((e): e is { team: string; value: number } => typeof e.value === 'number' && Number.isFinite(e.value))
    .map((e) => ({ team: e.team, v: key(e.value) }));
  const sign = direction === 'higher' ? -1 : 1;
  withData.sort((a, b) => sign * (a.v - b.v));

  const out = new Map<string, Rank>();
  const of = withData.length;
  const EPS = 1e-9;
  let i = 0;
  while (i < of) {
    let j = i;
    while (j + 1 < of && Math.abs(withData[j + 1].v - withData[i].v) < EPS) j++;
    const tied = j > i;
    for (let k = i; k <= j; k++) out.set(withData[k].team, { rank: i + 1, tied, of });
    i = j + 1;
  }
  return out;
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** "7th of 29" or "T-7th of 29". */
export function formatRank(r: Rank | null | undefined): string {
  if (!r) return 'unranked';
  return `${r.tied ? 'T-' : ''}${ordinal(r.rank)} of ${r.of}`;
}
