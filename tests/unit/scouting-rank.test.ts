import { describe, expect, it } from 'vitest';
import { formatRank, ordinal, rankTeams } from '@/lib/scouting/rank';

describe('rankTeams', () => {
  it('counts only teams with data in "of"', () => {
    const ranks = rankTeams(
      [
        { team: '1', value: 10 },
        { team: '2', value: null },
        { team: '3', value: 5 },
        { team: '4', value: undefined },
        { team: '5', value: NaN },
      ],
      'higher',
    );
    expect(ranks.get('1')).toEqual({ rank: 1, tied: false, of: 2 });
    expect(ranks.get('3')).toEqual({ rank: 2, tied: false, of: 2 });
    expect(ranks.has('2')).toBe(false);
    expect(ranks.has('4')).toBe(false);
    expect(ranks.has('5')).toBe(false);
  });

  it('gives tied teams the same rank and skips the next (competition ranking)', () => {
    const ranks = rankTeams(
      [
        { team: 'a', value: 9 },
        { team: 'b', value: 7 },
        { team: 'c', value: 7 },
        { team: 'd', value: 3 },
      ],
      'higher',
    );
    expect(ranks.get('a')).toEqual({ rank: 1, tied: false, of: 4 });
    expect(ranks.get('b')).toEqual({ rank: 2, tied: true, of: 4 });
    expect(ranks.get('c')).toEqual({ rank: 2, tied: true, of: 4 });
    expect(ranks.get('d')).toEqual({ rank: 4, tied: false, of: 4 });
  });

  it('ranks the fewest fouls first when lower is better', () => {
    const ranks = rankTeams(
      [
        { team: 'clean', value: 0.1 },
        { team: 'messy', value: 3.4 },
        { team: 'ok', value: 1 },
      ],
      'lower',
    );
    expect(ranks.get('clean')?.rank).toBe(1);
    expect(ranks.get('ok')?.rank).toBe(2);
    expect(ranks.get('messy')?.rank).toBe(3);
  });

  it('ties values that display the same when digits is given', () => {
    const exact = rankTeams([{ team: 'a', value: 12.31 }, { team: 'b', value: 12.29 }], 'higher');
    expect(exact.get('b')?.rank).toBe(2);
    const shown = rankTeams([{ team: 'a', value: 12.31 }, { team: 'b', value: 12.29 }], 'higher', { digits: 1 });
    expect(shown.get('a')).toEqual({ rank: 1, tied: true, of: 2 });
    expect(shown.get('b')).toEqual({ rank: 1, tied: true, of: 2 });
  });

  it('treats floating-point noise as a tie', () => {
    const ranks = rankTeams([{ team: 'a', value: 0.1 + 0.2 }, { team: 'b', value: 0.3 }], 'higher');
    expect(ranks.get('a')?.tied).toBe(true);
  });
});

describe('formatRank', () => {
  it('formats ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th',
    ]);
  });

  it('marks ties with T-', () => {
    expect(formatRank({ rank: 7, tied: true, of: 29 })).toBe('T-7th of 29');
    expect(formatRank({ rank: 1, tied: false, of: 29 })).toBe('1st of 29');
    expect(formatRank(undefined)).toBe('unranked');
  });
});
