import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getSeason } from '@/lib/games/seasons';
import { derive } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { fromLegacyPayload } from '@/lib/scouting/legacy';
import { buildReportSchema, emptyCore, REPORT_SCHEMA_VERSION, type Report } from '@/lib/scouting/report';
import {
  applyCorrection,
  importReports,
  recomputeEvent,
  recomputeTeam,
  refs,
  saveReport,
} from '@/lib/scouting/server/store';
import type { TeamSummary } from '@/lib/scouting/types';

const season = getSeason('2026');
const EVENT = '2026inttest';
let app: App;
let db: Firestore;

function report(match: number, team: string, fuel: number, patch: (r: Report) => void = () => {}): Report {
  const r: Report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    eventId: EVENT,
    matchKey: `${EVENT}_qm${match}`,
    station: null,
    team,
    scheduledTeam: null,
    scoutId: 'scout-01',
    recordedAt: '2026-03-01T10:00:00.000Z',
    appVersion: 'test',
    season: '2026',
    seasonVersion: season.version,
    source: 'form',
    core: emptyCore(season),
    body: { cells: { fuel: { teleop: { made: fuel, missed: 0 } } }, support: {}, bursts: [], extra: {} },
  };
  patch(r);
  return buildReportSchema(season).parse(r);
}

const strip = (s: TeamSummary | undefined) => s && { ...s, derivedAt: '' };

async function summary(team: string) {
  return (await refs.summary(db, EVENT, team).get()).data() as TeamSummary | undefined;
}

beforeAll(async () => {
  app = initializeApp({ projectId: `demo-season-core-${Date.now()}` }, `int-${Date.now()}`);
  db = getFirestore(app);
  await refs.match(db, EVENT, `${EVENT}_qm1`).set({ redTeams: ['111', '222', '333'], blueTeams: ['444', '555', '666'] });
});

afterAll(async () => {
  await deleteApp(app);
});

describe('saveReport', () => {
  it('stores the report, fills the station from the schedule and writes the summary', async () => {
    const res = await saveReport(db, season, report(1, '222', 20));
    expect(res).toMatchObject({ duplicate: false, reportId: 'qm1_222' });
    const stored = (await refs.report(db, EVENT, 'qm1_222').get()).data() as Report;
    expect(stored.station).toBe('red2');
    expect((await summary('222'))?.metrics.cell_fuel?.mean).toBe(20);
  });

  it('is a no-op for a duplicate and runs no extra writes', async () => {
    let extraRan = false;
    const res = await saveReport(db, season, report(1, '222', 99), { extra: () => (extraRan = true) });
    expect(res.duplicate).toBe(true);
    expect(extraRan).toBe(false);
    expect((await summary('222'))?.metrics.cell_fuel?.mean).toBe(20);
  });

  it('treats a report already on the match doc (old store) as a duplicate', async () => {
    await refs.match(db, EVENT, `${EVENT}_qm2`).set({ '777': { matchSetup: { matchKey: `${EVENT}_qm2` } } });
    const res = await saveReport(db, season, report(2, '777', 5), { legacyDuplicate: (m) => Boolean(m?.['777']) });
    expect(res.duplicate).toBe(true);
  });

  it('re-derives from every report of the team, not a running total', async () => {
    await saveReport(db, season, report(3, '222', 40));
    await saveReport(db, season, report(4, '222', 0, (r) => (r.core.status = 'no-show')));
    const s = await summary('222');
    expect(s?.reports).toBe(3);
    expect(s?.metrics.cell_fuel).toMatchObject({ n: 2, mean: 30 });
    expect(s?.pFunctional).toBeCloseTo(2 / 3);
  });

  it('serializes concurrent uploads for one team', async () => {
    await Promise.all([5, 6, 7, 8].map((m) => saveReport(db, season, report(m, '888', m * 10))));
    const s = await summary('888');
    expect(s?.reports).toBe(4);
    expect(s?.metrics.cell_fuel?.mean).toBe(65);
  });
});

describe('recompute and corrections', () => {
  it('recomputeEvent is idempotent and matches derive()', async () => {
    const before = await refs.summaries(db, EVENT).get();
    await recomputeEvent(db, season, EVENT);
    const once = (await refs.summaries(db, EVENT).get()).docs.map((d) => strip(d.data() as TeamSummary));
    await recomputeEvent(db, season, EVENT);
    const twice = (await refs.summaries(db, EVENT).get()).docs.map((d) => strip(d.data() as TeamSummary));
    expect(twice).toEqual(once);
    expect(once).toEqual(before.docs.map((d) => strip(d.data() as TeamSummary)));
  });

  it('moves a report to the right team and keeps the history', async () => {
    const { teams, newReportId } = await applyCorrection(db, {
      eventId: EVENT,
      reportId: 'qm3_222',
      report: report(3, '333', 40),
      reason: 'Scout picked the wrong robot',
      by: 'admin-uid',
    });
    expect(newReportId).toBe('qm3_333');
    expect(teams.sort()).toEqual(['222', '333']);
    for (const t of teams) await recomputeTeam(db, season, EVENT, t);
    expect((await refs.report(db, EVENT, 'qm3_222').get()).exists).toBe(false);
    expect((await summary('222'))?.reports).toBe(2);
    expect((await summary('333'))?.metrics.cell_fuel?.mean).toBe(40);
    const log = await refs.corrections(db, EVENT).where('reportId', '==', 'qm3_222').get();
    expect(log.size).toBe(1);
    expect(log.docs[0].data()).toMatchObject({ newReportId: 'qm3_333', reason: 'Scout picked the wrong robot', by: 'admin-uid' });
  });

  it('voiding the last report removes the summary', async () => {
    await applyCorrection(db, { eventId: EVENT, reportId: 'qm3_333', report: null, reason: 'Duplicate scout', by: 'admin-uid' });
    expect(await recomputeTeam(db, season, EVENT, '333')).toBeNull();
    expect(await summary('333')).toBeUndefined();
  });

  it('refuses a correction onto a report that already exists', async () => {
    await expect(
      applyCorrection(db, { eventId: EVENT, reportId: 'qm1_222', report: report(5, '888', 1), reason: 'x', by: 'a' }),
    ).rejects.toThrow(/already exists/);
  });

  it('backfills reports stored the old way on match docs', async () => {
    const ev = '2026backfill';
    await refs.match(db, ev, `${ev}_qm1`).set({
      redTeams: ['10', '20', '30'],
      blueTeams: ['40', '50', '60'],
      '20': { eventId: ev, teamId: '20', year: '2026', matchSetup: { matchKey: `${ev}_qm1`, scheduledTeamId: '20', noShow: false }, auto: { fuelScored: 5 }, teleop: { fuelScored: 25 }, endgame: { notes: 'ok' } },
    });
    const res = await recomputeEvent(db, season, ev, { backfill: true });
    expect(res).toMatchObject({ backfilled: 1, teams: 1 });
    const stored = (await refs.report(db, ev, 'qm1_20').get()).data() as Report;
    expect(stored.station).toBe('red2');
    expect(stored.source).toBe('legacy');
    // A second run adopts nothing new.
    expect((await recomputeEvent(db, season, ev, { backfill: true })).backfilled).toBe(0);
    expect(fromLegacyPayload(season, { eventId: ev, matchSetup: { matchKey: `${ev}_qm1` } }).season).toBe('2026');
  });
});

describe('importReports', () => {
  it('seeds a fixture event through derive()', async () => {
    const ev = generateEvent(season, { eventId: '2026intseed', teams: 12, matchesPerTeam: 6 });
    const res = await importReports(db, season, ev.eventId, ev.reports);
    expect(res.reports).toBe(ev.reports.length);
    const byTeam = (a?: TeamSummary, b?: TeamSummary) => Number(a!.team) - Number(b!.team);
    const stored = (await refs.summaries(db, ev.eventId).get()).docs.map((d) => strip(d.data() as TeamSummary)).sort(byTeam);
    const expected = derive(ev.reports, season, { eventId: ev.eventId }).teamSummaries.map(strip).sort(byTeam);
    expect(stored).toEqual(expected);
  });
});
