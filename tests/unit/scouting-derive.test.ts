import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { derive, deriveMatchRow, latestReports } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { rankTeams } from '@/lib/scouting/rank';
import { buildReportSchema, emptyCore, REPORT_SCHEMA_VERSION, type Report } from '@/lib/scouting/report';
import type { Season } from '@/lib/scouting/types';

const s2025 = getSeason('2025');
const s2026 = getSeason('2026');
const AT = '2026-12-16T00:00:00.000Z';

function makeReport(season: Season, match: number, team: string, patch: (r: Report) => void = () => {}): Report {
  const r: Report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    eventId: `${season.year}test`,
    matchKey: `${season.year}test_qm${match}`,
    station: 'blue1',
    team,
    scheduledTeam: null,
    scoutId: 'scout-01',
    recordedAt: `2025-03-01T10:${String(match).padStart(2, '0')}:00.000Z`,
    appVersion: 'test',
    season: season.year,
    seasonVersion: season.version,
    source: 'fixture',
    core: emptyCore(season),
    body: { cells: {}, support: {}, bursts: [], extra: {} },
  };
  patch(r);
  return r;
}

describe('deriveMatchRow', () => {
  it('computes 2025 points from counts and the point table', () => {
    const row = deriveMatchRow(
      makeReport(s2025, 1, '1983', (r) => {
        r.core.mobility = true;
        r.core.endgame = { attempted: 'deep', achieved: 'deep' };
        r.core.fouls = { minor: 2, major: 1, card: 'none' };
        r.body.cells = {
          coralL4: { auto: { made: 1, missed: 0 }, teleop: { made: 4, missed: 0 } },
          coralL1: { teleop: { made: 2, missed: 0 } },
          algaeNet: { teleop: { made: 3, missed: 2 } },
        };
      }),
      s2025,
    );
    // auto: leave 3 + L4 7 = 10; teleop: 4×5 + 2×2 + 3×4 = 36; endgame: deep 12
    expect(row.points).toEqual({ auto: 10, teleop: 36, endgame: 12, total: 58 });
    expect(row.foulPointsGiven).toBe(2 * 2 + 1 * 6);
    expect(row.values.points).toBe(58);
    expect(row.values.autoCoral).toBe(1);
    expect(row.values.teleopCoral).toBe(6);
    expect(row.values.cell_coralL4).toBe(5);
    expect(row.values.netAccuracy).toBeCloseTo(0.6);
    expect(row.values.fouls).toBe(3);
    expect(row.values.endgameSuccess).toBe(1);
    expect(row.label).toBe('Q1');
  });

  it('scores nothing for a no-show and leaves only reliability metrics', () => {
    const row = deriveMatchRow(
      makeReport(s2025, 2, '1983', (r) => {
        r.core.status = 'no-show';
        r.core.mobility = true;
        r.body.cells = { coralL4: { teleop: { made: 4, missed: 0 } } };
      }),
      s2025,
    );
    expect(row.points.total).toBe(0);
    expect(row.played).toBe(false);
    expect(row.values.functional).toBe(0);
    expect(row.values.points).toBeNull();
    expect(row.values.fouls).toBeNull();
  });

  it('keeps "not rated" defense as null, never 0', () => {
    const row = deriveMatchRow(
      makeReport(s2026, 1, '1983', (r) => {
        r.core.defense = { ratings: { steal: 4, protect: null }, playedOn: '254', wasDefended: false };
      }),
      s2026,
    );
    expect(row.values.def_steal).toBe(4);
    expect(row.values.def_protect).toBeNull();
    expect(row.values.def_defendShot).toBeNull();
  });

  it('endgame success is null when nothing was attempted', () => {
    const row = deriveMatchRow(makeReport(s2026, 1, '1'), s2026);
    expect(row.values.endgameSuccess).toBeNull();
    const failed = deriveMatchRow(makeReport(s2026, 1, '1', (r) => (r.core.endgame = { attempted: 'L3', achieved: 'L1' })), s2026);
    expect(failed.values.endgameSuccess).toBe(0);
    expect(failed.points.endgame).toBe(10);
  });
});

describe('deriveTeamSummary', () => {
  const reports = [
    makeReport(s2025, 1, '1983', (r) => (r.body.cells = { coralL4: { teleop: { made: 6, missed: 0 } } })),
    makeReport(s2025, 2, '1983', (r) => {
      r.core.status = 'no-show';
    }),
    makeReport(s2025, 3, '1983', (r) => (r.body.cells = { coralL4: { teleop: { made: 2, missed: 0 } } })),
    makeReport(s2025, 4, '1983', (r) => {
      r.core.status = 'dead';
      r.core.failureTags = ['intake'];
      r.core.troublePhase = 'teleop';
      r.body.cells = { coralL4: { teleop: { made: 1, missed: 0 } } };
    }),
    makeReport(s2025, 5, '1983', (r) => {
      r.body.cells = { coralL4: { teleop: { made: 4, missed: 0 } } };
      r.core.defense.ratings = { defense: 2 };
    }),
    makeReport(s2025, 6, '1983', (r) => {
      r.core.defense.ratings = { defense: null };
      r.body.cells = { coralL4: { teleop: { made: 4, missed: 0 } } };
    }),
  ];
  const { teamSummaries } = derive(reports, s2025, { derivedAt: AT });
  const s = teamSummaries[0];

  it('counts no-shows against reliability only', () => {
    expect(s.reports).toBe(6);
    expect(s.played).toBe(5);
    expect(s.functional).toBe(4);
    expect(s.noShows).toBe(1);
    expect(s.pFunctional).toBeCloseTo(4 / 6);
    expect(s.metrics.functional).toMatchObject({ n: 6, mean: 4 / 6 });
  });

  it('computes "when functional" means without no-shows or dead matches', () => {
    // functional matches: 6, 2, 4, 4 coral L4 -> 30, 10, 20, 20 teleop points
    expect(s.metrics.cell_coralL4).toMatchObject({ n: 4, mean: 4, median: 4, secondBest: 4, secondWorst: 4, min: 2, max: 6 });
    expect(s.metrics.points!.mean).toBe(20);
    expect(s.expected.points).toBeCloseTo((4 / 6) * 20);
  });

  it('averages defense over rated matches only', () => {
    expect(s.metrics.def_defense).toMatchObject({ n: 1, mean: 2 });
  });

  it('lists what went wrong with match labels', () => {
    expect(s.reliability.counts).toMatchObject({ normal: 4, 'no-show': 1, dead: 1 });
    expect(s.reliability.failureTags).toEqual({ intake: 1 });
    expect(s.reliability.incidents.map((i) => `${i.label}:${i.status}`)).toEqual(['Q2:no-show', 'Q4:dead']);
  });
});

describe('derive on fixture events', () => {
  it.each([s2025, s2026, getSeason('2027')])('$year: fixtures validate and derive', (season) => {
    const ev = generateEvent(season, { teams: 18, matchesPerTeam: 8, coverage: 0.85 });
    const schema = buildReportSchema(season);
    for (const r of ev.reports) expect(schema.safeParse(r).success).toBe(true);
    const { matchRows, teamSummaries } = derive(ev.reports, season, { derivedAt: AT });
    expect(matchRows.length).toBe(ev.reports.length);
    expect(teamSummaries.length).toBeGreaterThan(10);
    for (const s of teamSummaries) {
      expect(s.rows.length).toBe(s.reports);
      expect(s.seasonVersion).toBe(season.version);
      // No NaN or undefined anywhere: summaries must be storable as-is.
      expect(JSON.stringify(s)).not.toMatch(/NaN|undefined/);
    }
  });

  it('is idempotent: deriving twice gives the same summaries', () => {
    const ev = generateEvent(s2026, { teams: 12, matchesPerTeam: 6 });
    const a = derive(ev.reports, s2026, { derivedAt: AT });
    const b = derive([...ev.reports].reverse(), s2026, { derivedAt: AT });
    expect(b).toEqual(a);
  });

  it('keeps the latest report when one is uploaded twice', () => {
    const first = makeReport(s2025, 1, '1983', (r) => (r.body.cells = { coralL1: { teleop: { made: 1, missed: 0 } } }));
    const second = { ...first, recordedAt: '2025-03-02T00:00:00.000Z', body: { ...first.body, cells: { coralL1: { teleop: { made: 9, missed: 0 } } } } };
    expect(latestReports([second, first])).toEqual([second]);
    const { teamSummaries } = derive([first, second], s2025, { derivedAt: AT });
    expect(teamSummaries[0].metrics.cell_coralL1?.mean).toBe(9);
  });

  it('ranks summaries with N = teams with data and fouls lower-is-better', () => {
    const ev = generateEvent(s2026, { teams: 20, matchesPerTeam: 8 });
    const { teamSummaries } = derive(ev.reports, s2026, { derivedAt: AT });
    const fouls = rankTeams(teamSummaries.map((s) => ({ team: s.team, value: s.metrics.fouls?.mean })), 'lower');
    const best = [...fouls.entries()].find(([, r]) => r.rank === 1)![0];
    const min = Math.min(...teamSummaries.map((s) => s.metrics.fouls?.mean ?? Infinity));
    expect(teamSummaries.find((s) => s.team === best)!.metrics.fouls!.mean).toBe(min);

    const steal = rankTeams(teamSummaries.map((s) => ({ team: s.team, value: s.metrics.def_steal?.mean })), 'higher');
    const rated = teamSummaries.filter((s) => s.metrics.def_steal).length;
    expect(rated).toBeLessThan(teamSummaries.length);
    expect([...steal.values()][0].of).toBe(rated);
  });

  it('fixture estimates come in steps of 5, like real bulk scouting', () => {
    const ev = generateEvent(s2026, { teams: 12, matchesPerTeam: 6 });
    const fuel = ev.reports.flatMap((r) => Object.values(r.body.cells.fuel ?? {}).map((v) => v!.made));
    expect(fuel.length).toBeGreaterThan(10);
    for (const f of fuel) expect(f % 5).toBe(0);
  });
});

describe('rankAll', () => {
  it('ranks every metric and skips metrics where every team is tied', async () => {
    const { rankAll } = await import('@/lib/scouting/view');
    const placeholder = getSeason('2027');
    const ev = generateEvent(placeholder, { teams: 10, matchesPerTeam: 6 });
    const { teamSummaries } = derive(ev.reports, placeholder, { derivedAt: AT });
    const ranks = rankAll(teamSummaries, placeholder);
    // No scoring vocabulary yet: every team scores 0, so points has no ranks...
    expect(ranks.points).toEqual({});
    // ...but reliability still separates teams.
    expect(Object.keys(ranks.functional).length).toBe(teamSummaries.length);
  });
});
