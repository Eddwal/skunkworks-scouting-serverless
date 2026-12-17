import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { fromLegacyPayload, isLegacyPayload } from '@/lib/scouting/legacy';
import { buildReportSchema, emptyCore, parseMatchKey, reportId, REPORT_SCHEMA_VERSION, type ReportInput } from '@/lib/scouting/report';

const s2025 = getSeason('2025');
const s2026 = getSeason('2026');

function report(overrides: Partial<ReportInput> = {}): ReportInput {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    eventId: '2025wasam',
    matchKey: '2025wasam_qm12',
    station: 'red2',
    team: '1983',
    scoutId: 'scout-01',
    recordedAt: '2025-03-01T18:00:00.000Z',
    appVersion: 'test',
    season: '2025',
    seasonVersion: 1,
    core: emptyCore(s2025),
    body: { cells: { coralL4: { teleop: { made: 3 } } } },
    ...overrides,
  };
}

describe('match keys', () => {
  it('parses quals and playoffs', () => {
    expect(parseMatchKey('2025wasam_qm12')).toMatchObject({ eventId: '2025wasam', compLevel: 'qm', setNumber: 1, matchNumber: 12, label: 'Q12' });
    expect(parseMatchKey('2025wasam_sf3m1')).toMatchObject({ compLevel: 'sf', setNumber: 3, matchNumber: 1, label: 'SF3' });
    expect(parseMatchKey('2025wasam_sf3m2').label).toBe('SF3-2');
    expect(parseMatchKey('2025wasam_f1m2')).toMatchObject({ compLevel: 'f', label: 'F2' });
  });

  it('orders quals before playoffs and finals last', () => {
    const keys = ['2025x_f1m1', '2025x_qm80', '2025x_sf1m1', '2025x_qm2', '2025x_sf13m1'];
    const sorted = [...keys].sort((a, b) => parseMatchKey(a).order - parseMatchKey(b).order);
    expect(sorted).toEqual(['2025x_qm2', '2025x_qm80', '2025x_sf1m1', '2025x_sf13m1', '2025x_f1m1']);
  });

  it('makes one report id per robot per match', () => {
    expect(reportId('2025wasam_qm12', '1983')).toBe('qm12_1983');
    expect(reportId('2025wasam_sf2m1', '254')).toBe('sf2m1_254');
  });
});

describe('buildReportSchema', () => {
  const schema = buildReportSchema(s2025);

  it('accepts a valid report and fills defaults', () => {
    const r = schema.parse(report());
    expect(r.body.cells.coralL4?.teleop).toEqual({ made: 3, missed: 0 });
    expect(r.source).toBe('form');
    expect(r.core.defense.ratings).toEqual({});
  });

  it('rejects ids the season does not declare', () => {
    const bad = report({
      core: { ...emptyCore(s2025), startZone: 'moon', failureTags: ['gremlins'], intakeSources: ['chute'], endgame: { attempted: 'L9', achieved: 'none' }, defense: { ratings: { steal: 3 }, playedOn: null, wasDefended: false } },
      body: { cells: { fuel: { teleop: { made: 5 } } }, support: { feeding: 5 } },
    });
    const res = schema.safeParse(bad);
    expect(res.success).toBe(false);
    const messages = res.error!.issues.map((i) => i.message).join('\n');
    expect(messages).toMatch(/Unknown start zone "moon"/);
    expect(messages).toMatch(/Unknown failure tag "gremlins"/);
    expect(messages).toMatch(/Unknown intake source "chute"/);
    expect(messages).toMatch(/Unknown endgame tier "L9"/);
    expect(messages).toMatch(/Unknown defense dimension "steal"/);
    expect(messages).toMatch(/Unknown scoring cell "fuel"/);
    expect(messages).toMatch(/Unknown support action "feeding"/);
  });

  it('rejects a phase the cell cannot be scored in, and misses on a cell that does not track them', () => {
    const res = schema.safeParse(report({ body: { cells: { coralL4: { endgame: { made: 1 }, teleop: { made: 2, missed: 1 } } } } }));
    expect(res.success).toBe(false);
    const messages = res.error!.issues.map((i) => i.message).join('\n');
    expect(messages).toMatch(/can't be scored in endgame/);
    expect(messages).toMatch(/doesn't track misses/);
  });

  it('rejects a report for another season or event', () => {
    expect(schema.safeParse(report({ season: '2026' })).success).toBe(false);
    expect(schema.safeParse(report({ eventId: '2025other' })).success).toBe(false);
  });

  it('rejects ratings outside 1–5 (0 is not "not rated")', () => {
    const core = { ...emptyCore(s2025), defense: { ratings: { defense: 0 }, playedOn: null, wasDefended: false } };
    expect(schema.safeParse(report({ core })).success).toBe(false);
    const notRated = { ...emptyCore(s2025), defense: { ratings: { defense: null }, playedOn: null, wasDefended: false } };
    expect(schema.safeParse(report({ core: notRated })).success).toBe(true);
  });
});

describe('fromLegacyPayload', () => {
  const legacy2025 = {
    eventId: '2025wasam',
    teamId: '2910',
    year: '2025',
    scoutId: 'abc123',
    scoutName: 'Someone',
    matchSetup: { matchKey: '2025wasam_qm7', scheduledTeamId: '1983', isSubstitute: true, substituteTeamId: '2910', noShow: false },
    auto: { moved: true, died: false, majorFouls: 0, minorFouls: 1, coralL1: 0, coralL2: 0, coralL3: 1, coralL4: 2 },
    teleop: { majorFouls: 1, minorFouls: 0, died: true, coralL1: 3, coralL2: 0, coralL3: 0, coralL4: '4' },
    endgame: { yellowCard: true, redCard: false, notes: '  Lost a wheel  ', climbStatus: 'deep' },
  };

  it('recognises the old shape', () => {
    expect(isLegacyPayload(legacy2025)).toBe(true);
    expect(isLegacyPayload({ schemaVersion: 1, matchSetup: {} })).toBe(false);
    expect(isLegacyPayload(null)).toBe(false);
  });

  it('maps a 2025 payload to a valid report', () => {
    const r = buildReportSchema(s2025).parse(fromLegacyPayload(s2025, legacy2025));
    expect(r.team).toBe('2910');
    expect(r.scheduledTeam).toBe('1983');
    expect(r.core.status).toBe('dead');
    expect(r.core.troublePhase).toBe('teleop');
    expect(r.core.mobility).toBe(true);
    expect(r.core.fouls).toEqual({ minor: 1, major: 1, card: 'yellow' });
    expect(r.core.endgame).toEqual({ attempted: 'deep', achieved: 'deep' });
    expect(r.core.note).toBe('Lost a wheel');
    expect(r.body.cells).toEqual({
      coralL1: { teleop: { made: 3, missed: 0 } },
      coralL3: { auto: { made: 1, missed: 0 } },
      coralL4: { auto: { made: 2, missed: 0 }, teleop: { made: 4, missed: 0 } },
    });
    expect(r.source).toBe('legacy');
  });

  it('maps a 2026 no-show and a payload with no scout', () => {
    const r = buildReportSchema(s2026).parse(
      fromLegacyPayload(s2026, {
        eventId: '2026wasam',
        teamId: '1983',
        matchSetup: { matchKey: '2026wasam_qm3', scheduledTeamId: '1983', isSubstitute: false, noShow: true },
        auto: { fuelScored: 10 },
        teleop: { fuelScored: 40 },
        endgame: {},
      }, { now: '2026-03-01T00:00:00.000Z' }),
    );
    expect(r.core.status).toBe('no-show');
    expect(r.core.mobility).toBe(false);
    expect(r.scoutId).toBe('unknown');
    expect(r.recordedAt).toBe('2026-03-01T00:00:00.000Z');
    expect(r.body.cells.fuel).toEqual({ auto: { made: 10, missed: 0 }, teleop: { made: 40, missed: 0 } });
  });
});
