import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { allianceResiduals, entryAccuracy, scoutAccuracy } from '@/lib/scouting/accuracy';
import { derive } from '@/lib/scouting/derive';
import { crossCheck, pickRating, type ExternalTeam } from '@/lib/scouting/external';
import { generateEvent } from '@/lib/scouting/fixtures';
import { leastSquaresOpr, ownRatings } from '@/lib/scouting/opr';
import { seededRandom } from '@/lib/scouting/stats';
import { toScheduleMatch, type ScheduleMatch } from '@/lib/scouting/schedule';

const s2026 = getSeason('2026');

function schedule(ev: ReturnType<typeof generateEvent>): ScheduleMatch[] {
  return ev.schedule.map((m) => toScheduleMatch(m.matchKey, { time: m.time, redTeams: m.red, blueTeams: m.blue, result: ev.results[m.matchKey] ?? null })!);
}

const corr = (a: number[], b: number[]) => {
  const ma = a.reduce((s, v) => s + v, 0) / a.length;
  const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
};

describe('leastSquaresOpr', () => {
  it('recovers exact contributions from noiseless alliances', () => {
    const truth: Record<string, number> = { a: 10, b: 20, c: 30, d: 5, e: 15, f: 25, g: 40 };
    const teams = Object.keys(truth);
    const rand = seededRandom(7);
    const obs = Array.from({ length: 40 }, () => {
      const picked = [...teams].sort(() => rand() - 0.5).slice(0, 3);
      return { teams: picked, value: picked.reduce((s, t) => s + truth[t], 0) };
    });
    const opr = leastSquaresOpr(obs);
    for (const t of teams) expect(opr[t]).toBeCloseTo(truth[t], 1);
  });
});

describe('ownRatings and cross-check', () => {
  const ev = generateEvent(s2026, { teams: 18, matchesPerTeam: 12 });
  const sched = schedule(ev);
  const truth = derive(ev.truth, s2026, { derivedAt: 'x' }).teamSummaries;

  it('tracks each robot’s real average once teams have played enough', () => {
    const own = ownRatings(s2026, sched)!;
    expect(own.minMatchesPerTeam).toBeGreaterThanOrEqual(10);
    // Mean points over every match (failures included) is what results reward.
    const real = truth.map((s) => s.rows.reduce((t, r) => t + r.points.total, 0) / s.rows.length);
    expect(corr(truth.map((s) => own.oprNoFoul[s.team]), real)).toBeGreaterThan(0.85);
    expect(Object.keys(own.components)).toContain('Auto points');
  });

  it('prefers EPA, then TBA OPR, then our own', () => {
    const own = ownRatings(s2026, sched);
    expect(pickRating({}, own, 18)?.id).toBe('own-opr');
    const tba: Record<string, ExternalTeam> = Object.fromEntries(truth.map((s) => [s.team, { team: s.team, tba: { opr: 1, dpr: 0, ccwm: 0 }, statbotics: null, fetchedAt: { tba: '2026-03-01T00:00:00Z' } }]));
    expect(pickRating(tba, own, 18)?.id).toBe('tba-opr');
    expect(pickRating({}, { ...own!, minMatchesPerTeam: 2 }, 18)).toBeNull();
  });

  it('flags gaps of five places or more', () => {
    const rating = pickRating({}, ownRatings(s2026, sched), 18)!;
    const rows = crossCheck(s2026, truth, { ...rating, values: { ...rating.values, [truth[0].team]: -100 } });
    const moved = rows.find((r) => r.team === truth[0].team)!;
    expect(moved.externalRank?.rank).toBe(18);
    expect(moved.flagged).toBe(moved.gap !== null && Math.abs(moved.gap) >= 5);
  });
});

describe('scout accuracy', () => {
  it('compares fully scouted alliances with official results', () => {
    const ev = generateEvent(s2026, { teams: 12, matchesPerTeam: 8, coverage: 1 });
    const { teamSummaries } = derive(ev.reports, s2026, { derivedAt: 'x' });
    const res = allianceResiduals(s2026, schedule(ev), teamSummaries);
    expect(res.length).toBe(ev.schedule.length * 2);
    const points = entryAccuracy(s2026, res).find((e) => e.label === 'Points (no fouls)')!;
    // Fixture results add 0–4 points nobody scouted.
    expect(points.stats.bias).toBeLessThanOrEqual(0);
    expect(points.stats.bias).toBeGreaterThanOrEqual(-4);
    expect(scoutAccuracy(res).length).toBeGreaterThan(0);
  });
});
