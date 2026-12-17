import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { derive, deriveMatchRow } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { alliancePoints, calibrate, predictMatch } from '@/lib/scouting/predict';
import { emptyCore, REPORT_SCHEMA_VERSION, type Report } from '@/lib/scouting/report';
import { nextMatch, toScheduleMatch, type ScheduleMatch } from '@/lib/scouting/schedule';

const s2025 = getSeason('2025');
const s2026 = getSeason('2026');

function schedule(ev: ReturnType<typeof generateEvent>): ScheduleMatch[] {
  return ev.schedule.map((m) => toScheduleMatch(m.matchKey, { time: m.time, redTeams: m.red, blueTeams: m.blue, result: ev.results[m.matchKey] ?? null })!);
}

describe('alliancePoints', () => {
  it('caps a cell at the alliance limit', () => {
    const report = (n: number): Report => ({
      schemaVersion: REPORT_SCHEMA_VERSION, eventId: '2025x', matchKey: '2025x_qm1', station: 'red1', team: String(n), scheduledTeam: null,
      scoutId: 's', recordedAt: 'x', appVersion: 't', season: '2025', seasonVersion: 1, source: 'fixture', core: emptyCore(s2025),
      body: { cells: { coralL4: { teleop: { made: 6, missed: 0 } } }, support: {}, bursts: [], extra: {} },
    });
    const rows = [1, 2, 3].map((n) => deriveMatchRow(report(n), s2025));
    // 18 L4 coral scouted, but only 12 branches: 6 over the cap at 5 pts each.
    expect(alliancePoints(s2025, rows)).toBe(18 * 5 - 6 * 5);
  });
});

describe('predictMatch', () => {
  const ev = generateEvent(s2026, { teams: 18, matchesPerTeam: 10 });
  const { teamSummaries } = derive(ev.reports, s2026, { derivedAt: 'x' });

  it('is deterministic and favours the stronger alliance', () => {
    const ranked = [...teamSummaries].sort((a, b) => (b.expected.points ?? 0) - (a.expected.points ?? 0)).map((s) => s.team);
    const strong = ranked.slice(0, 3);
    const weak = ranked.slice(-3);
    const a = predictMatch(s2026, strong, weak, teamSummaries);
    const b = predictMatch(s2026, strong, weak, teamSummaries);
    expect(a).toEqual(b);
    expect(a.pRedWin).toBeGreaterThan(0.8);
    expect(a.red.lo).toBeLessThanOrEqual(a.red.mean);
    expect(a.red.hi).toBeGreaterThanOrEqual(a.red.mean);
    expect(a.red.robots.map((r) => r.team)).toEqual(strong);
  });

  it('draws unscouted robots from the event pool', () => {
    const p = predictMatch(s2026, ['99999', teamSummaries[0].team, teamSummaries[1].team], [teamSummaries[2].team, teamSummaries[3].team, teamSummaries[4].team], teamSummaries);
    expect(p.red.robots[0].n).toBe(0);
    expect(p.red.robots[0].total).toBeGreaterThan(0);
  });

  it('calibrates against real scores only after enough matches', () => {
    const sched = schedule(ev);
    const early = calibrate(s2026, sched.slice(0, 5), teamSummaries);
    expect(early.factor).toBe(1);
    const full = calibrate(s2026, sched, teamSummaries, 15);
    expect(full.matches).toBeGreaterThanOrEqual(15);
    // Fixture results are close to the truth, so the factor stays near 1.
    expect(full.factor).toBeGreaterThan(0.8);
    expect(full.factor).toBeLessThan(1.25);
  });
});

describe('nextMatch', () => {
  it('is the first match without a result, optionally for one team', () => {
    const ev = generateEvent(s2025, { teams: 12, matchesPerTeam: 6, playedThrough: 4 });
    const sched = schedule(ev);
    expect(nextMatch(sched)?.matchNumber).toBe(5);
    const t = sched[7].red[0];
    const mine = nextMatch(sched, { team: t });
    expect(mine && (mine.red.includes(t) || mine.blue.includes(t))).toBe(true);
    expect(mine!.matchNumber).toBeGreaterThanOrEqual(5);
  });
});
