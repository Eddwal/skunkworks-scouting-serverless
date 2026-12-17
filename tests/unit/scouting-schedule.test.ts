import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { derive } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { alliancePoints } from '@/lib/scouting/predict';
import { allianceOf, breakdownSum, breakdownValue, nonFoulScore, sortSchedule, toScheduleMatch } from '@/lib/scouting/schedule';

const s2025 = getSeason('2025');

describe('toScheduleMatch', () => {
  it('reads teams, time and a result, ignoring legacy per-team fields', () => {
    const m = toScheduleMatch('2025wasno_qm12', {
      time: 1700000000,
      redTeams: ['1983', '254', 'junk'],
      blueTeams: ['4', '5', '6'],
      1983: { teleop: {} },
      result: { red: { score: 80, breakdown: null }, blue: { score: 70, breakdown: null }, winner: 'red', actualTime: null },
    })!;
    expect(m.label).toBe('Q12');
    expect(m.red).toEqual(['1983', '254']);
    expect(m.result?.winner).toBe('red');
    expect(allianceOf(m, '5')).toBe('blue');
    expect(allianceOf(m, '9')).toBeNull();
  });

  it('drops unplayed (-1) results and bad keys', () => {
    const m = toScheduleMatch('2025wasno_sf3m1', { result: { red: { score: -1, breakdown: null }, blue: { score: -1, breakdown: null }, winner: '', actualTime: null } })!;
    expect(m.result).toBeNull();
    expect(m.label).toBe('SF3');
    expect(toScheduleMatch('not-a-key', {})).toBeNull();
  });

  it('sorts quals before playoffs', () => {
    const keys = ['2025x_f1m1', '2025x_qm10', '2025x_sf1m1', '2025x_qm2'];
    expect(sortSchedule(keys.map((k) => toScheduleMatch(k, {})!)).map((m) => m.label)).toEqual(['Q2', 'Q10', 'SF1', 'F1']);
  });
});

describe('breakdown helpers', () => {
  const b = { totalPoints: 120, foulPoints: 12, autoLineRobot1: true, note: 'x' };
  it('reads numbers and booleans, sums and subtracts, and is null when a key is missing', () => {
    expect(breakdownValue(b, 'autoLineRobot1')).toBe(1);
    expect(breakdownValue(b, 'note')).toBeNull();
    expect(breakdownSum(b, ['totalPoints'], ['foulPoints'])).toBe(108);
    expect(breakdownSum(b, ['totalPoints', 'missing'])).toBeNull();
  });
  it('nonFoulScore uses the calibration map, else the plain score', () => {
    expect(nonFoulScore(s2025, { score: 120, breakdown: b })).toBe(108);
    expect(nonFoulScore(s2025, { score: 120, breakdown: null })).toBe(120);
  });
});

describe('fixture results', () => {
  it('match what the robots did, with fouls credited to the other side', () => {
    const ev = generateEvent(s2025, { teams: 12, matchesPerTeam: 6, playedThrough: 6 });
    expect(Object.keys(ev.results)).toHaveLength(6);
    const { matchRows } = derive(ev.truth, s2025, { derivedAt: 'x' });
    for (const m of ev.schedule.slice(0, 6)) {
      const r = ev.results[m.matchKey];
      const rows = (teams: string[]) => matchRows.filter((x) => x.matchKey === m.matchKey && teams.includes(x.team));
      const red = alliancePoints(s2025, rows(m.red));
      const blueFouls = rows(m.blue).reduce((s, x) => s + x.foulPointsGiven, 0);
      const extra = nonFoulScore(s2025, r.red) - red;
      expect(extra).toBeGreaterThanOrEqual(0);
      expect(extra).toBeLessThanOrEqual(4);
      expect(r.red.breakdown?.foulPoints).toBe(blueFouls);
    }
  });
});
