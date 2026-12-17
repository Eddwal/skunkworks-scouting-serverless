import type { DocumentSnapshot, Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { derive } from '../derive';
import { isLegacyPayload, fromLegacyPayload } from '../legacy';
import { buildReportSchema, reportId, reportSchema, STATIONS, type Report, type Station } from '../report';
import type { Season, TeamSummary } from '../types';

/**
 * All Firestore access for reports and summaries. Takes the Admin SDK
 * Firestore as a parameter (no `server-only`, no Next imports) so the seed
 * script and emulator tests use exactly the code the server runs.
 *
 *   events/{eventId}/reports/{qm12_1983}       raw reports (source of truth)
 *   events/{eventId}/teamSummaries/{team}      derived, stamped with season version
 *   events/{eventId}/corrections/{autoId}      before/after/who/when/why
 */

const TEAM_KEY_RE = /^\d{1,5}[A-Z]?$/;

export const refs = {
  event: (db: Firestore, eventId: string) => db.collection('events').doc(eventId),
  reports: (db: Firestore, eventId: string) => refs.event(db, eventId).collection('reports'),
  report: (db: Firestore, eventId: string, id: string) => refs.reports(db, eventId).doc(id),
  summaries: (db: Firestore, eventId: string) => refs.event(db, eventId).collection('teamSummaries'),
  summary: (db: Firestore, eventId: string, team: string) => refs.summaries(db, eventId).doc(team),
  corrections: (db: Firestore, eventId: string) => refs.event(db, eventId).collection('corrections'),
  match: (db: Firestore, eventId: string, matchKey: string) => refs.event(db, eventId).collection('matches').doc(matchKey),
  teamReports: (db: Firestore, eventId: string, team: string) => refs.reports(db, eventId).where('team', '==', team),
};

/**
 * Parses stored reports, skipping (and logging) any that no longer parse so
 * one bad document can't take a dashboard down.
 */
export function parseStoredReports(docs: readonly (QueryDocumentSnapshot | DocumentSnapshot)[]): Report[] {
  const out: Report[] = [];
  for (const d of docs) {
    const res = reportSchema.safeParse(d.data());
    if (res.success) out.push(res.data);
    else console.error(`Skipping unreadable report ${d.ref.path}:`, res.error.issues.slice(0, 3));
  }
  return out;
}

/** One team's summary from its reports; null when it has none. */
export function buildSummary(season: Season, eventId: string, team: string, reports: readonly Report[]): TeamSummary | null {
  const mine = reports.filter((r) => r.team === team);
  if (mine.length === 0) return null;
  return derive(mine, season, { eventId }).teamSummaries[0] ?? null;
}

/** The station a team was scheduled in, from the match document. */
export function stationFromSchedule(match: Record<string, unknown> | undefined, team: string): Station | null {
  if (!match) return null;
  const red = Array.isArray(match.redTeams) ? (match.redTeams as string[]) : [];
  const blue = Array.isArray(match.blueTeams) ? (match.blueTeams as string[]) : [];
  const r = red.indexOf(team);
  if (r >= 0 && r < 3) return STATIONS[r];
  const b = blue.indexOf(team);
  if (b >= 0 && b < 3) return STATIONS[3 + b];
  return null;
}

export interface SaveResult {
  duplicate: boolean;
  reportId: string;
  summary: TeamSummary | null;
}

/**
 * Stores a validated report and re-derives that team's summary in one
 * transaction. Both read the summary document, so two uploads for the same
 * team serialize instead of one overwriting the other's summary.
 *
 * Hooks add writes that must commit together with the report (the legacy
 * analytics, scout stats).
 */
export interface SaveHooks {
  /** Extra documents to read before any write (for `extra`). */
  extraRefs?: FirebaseFirestore.DocumentReference[];
  /** True when an older store already holds this report (legacy match fields). */
  legacyDuplicate?: (match: Record<string, unknown> | undefined) => boolean;
  /** Writes that must commit together with the report. Not called for a duplicate. */
  extra?: (
    tx: FirebaseFirestore.Transaction,
    ctx: { match: Record<string, unknown> | undefined; docs: FirebaseFirestore.DocumentSnapshot[]; stored: Report },
  ) => void;
}

export async function saveReport(db: Firestore, season: Season, report: Report, hooks: SaveHooks = {}): Promise<SaveResult> {
  const id = reportId(report.matchKey, report.team);
  const eventId = report.eventId;
  const reportRef = refs.report(db, eventId, id);
  const summaryRef = refs.summary(db, eventId, report.team);
  const matchRef = refs.match(db, eventId, report.matchKey);

  return db.runTransaction(async (tx) => {
    const [reportDoc, matchDoc, , teamSnap, ...docs] = await Promise.all([
      tx.get(reportRef),
      tx.get(matchRef),
      tx.get(summaryRef),
      tx.get(refs.teamReports(db, eventId, report.team)),
      ...(hooks.extraRefs ?? []).map((r) => tx.get(r)),
    ]);
    const match = matchDoc.data();
    if (reportDoc.exists || hooks.legacyDuplicate?.(match)) {
      return { duplicate: true, reportId: id, summary: null };
    }

    const stored: Report = { ...report, station: report.station ?? stationFromSchedule(match, report.scheduledTeam ?? report.team) };
    tx.set(reportRef, stored);
    const summary = buildSummary(season, eventId, report.team, [...parseStoredReports(teamSnap.docs), stored]);
    if (summary) tx.set(summaryRef, summary);
    hooks.extra?.(tx, { match, docs, stored });
    return { duplicate: false, reportId: id, summary };
  });
}

/** Re-derives one team's summary from its stored reports (after a correction). */
export async function recomputeTeam(db: Firestore, season: Season, eventId: string, team: string): Promise<TeamSummary | null> {
  const summaryRef = refs.summary(db, eventId, team);
  return db.runTransaction(async (tx) => {
    const [, snap] = await Promise.all([tx.get(summaryRef), tx.get(refs.teamReports(db, eventId, team))]);
    const summary = buildSummary(season, eventId, team, parseStoredReports(snap.docs));
    if (summary) tx.set(summaryRef, summary);
    else tx.delete(summaryRef);
    return summary;
  });
}

export interface RecomputeResult {
  reports: number;
  teams: number;
  removed: number;
  backfilled: number;
}

/**
 * Re-derives every team in an event: after a season-file change, a
 * correction, or to adopt reports uploaded before the report store existed
 * (`backfill` converts old per-match fields into reports first).
 */
export async function recomputeEvent(
  db: Firestore,
  season: Season,
  eventId: string,
  opts: { backfill?: boolean } = {},
): Promise<RecomputeResult> {
  let backfilled = 0;
  if (opts.backfill) backfilled = await backfillLegacyReports(db, season, eventId);

  const [reportSnap, summarySnap] = await Promise.all([refs.reports(db, eventId).get(), refs.summaries(db, eventId).get()]);
  const reports = parseStoredReports(reportSnap.docs);
  const { teamSummaries } = derive(reports, season, { eventId });
  const keep = new Set(teamSummaries.map((s) => s.team));
  const stale = summarySnap.docs.filter((d) => !keep.has(d.id));

  const writes: ((b: FirebaseFirestore.WriteBatch) => void)[] = [
    ...teamSummaries.map((s) => (b: FirebaseFirestore.WriteBatch) => void b.set(refs.summary(db, eventId, s.team), s)),
    ...stale.map((d) => (b: FirebaseFirestore.WriteBatch) => void b.delete(d.ref)),
  ];
  await commitInBatches(db, writes);
  return { reports: reports.length, teams: teamSummaries.length, removed: stale.length, backfilled };
}

/** Converts old `matches/{key}.{team}` payloads that have no report yet. */
export async function backfillLegacyReports(db: Firestore, season: Season, eventId: string): Promise<number> {
  const [matchSnap, reportSnap] = await Promise.all([
    refs.event(db, eventId).collection('matches').get(),
    refs.reports(db, eventId).select().get(),
  ]);
  const have = new Set(reportSnap.docs.map((d) => d.id));
  const schema = buildReportSchema(season);
  const writes: ((b: FirebaseFirestore.WriteBatch) => void)[] = [];
  for (const m of matchSnap.docs) {
    const data = m.data();
    for (const [key, value] of Object.entries(data)) {
      if (!TEAM_KEY_RE.test(key) || !isLegacyPayload(value)) continue;
      const parsed = schema.safeParse({ ...fromLegacyPayload(season, { ...value, eventId }), station: stationFromSchedule(data, key) });
      if (!parsed.success) {
        console.error(`Backfill skipped ${m.id}.${key}:`, parsed.error.issues.slice(0, 3));
        continue;
      }
      const id = reportId(parsed.data.matchKey, parsed.data.team);
      if (have.has(id)) continue;
      have.add(id);
      writes.push((b) => void b.set(refs.report(db, eventId, id), parsed.data));
    }
  }
  await commitInBatches(db, writes);
  return writes.length;
}

/** Writes reports as-is (seeding and tests), then recomputes the event. */
export async function importReports(db: Firestore, season: Season, eventId: string, reports: readonly Report[]): Promise<RecomputeResult> {
  const schema = buildReportSchema(season);
  const writes = reports.map((r) => {
    const valid = schema.parse(r);
    return (b: FirebaseFirestore.WriteBatch) => void b.set(refs.report(db, eventId, reportId(valid.matchKey, valid.team)), valid);
  });
  await commitInBatches(db, writes);
  return recomputeEvent(db, season, eventId);
}

async function commitInBatches(db: Firestore, writes: ((b: FirebaseFirestore.WriteBatch) => void)[], size = 400) {
  for (let i = 0; i < writes.length; i += size) {
    const batch = db.batch();
    writes.slice(i, i + size).forEach((w) => w(batch));
    await batch.commit();
  }
}

export interface CorrectionInput {
  eventId: string;
  reportId: string;
  /** The corrected report, or null to void the report. */
  report: Report | null;
  reason: string;
  by: string;
}

/**
 * Replaces (or voids) a stored report and records who changed what and why.
 * A change of team or match moves the report to its new id. Returns the
 * teams whose summaries need re-deriving.
 */
export async function applyCorrection(db: Firestore, input: CorrectionInput): Promise<{ teams: string[]; newReportId: string | null }> {
  const { eventId } = input;
  const oldRef = refs.report(db, eventId, input.reportId);
  const newId = input.report ? reportId(input.report.matchKey, input.report.team) : null;
  const newRef = newId ? refs.report(db, eventId, newId) : null;

  return db.runTransaction(async (tx) => {
    const [oldDoc, newDoc] = await Promise.all([tx.get(oldRef), newRef && newId !== input.reportId ? tx.get(newRef) : Promise.resolve(null)]);
    if (!oldDoc.exists) throw new Error(`Report ${input.reportId} not found`);
    if (newDoc?.exists) throw new Error(`A report for ${newId} already exists; correct or void that one instead`);
    const before = oldDoc.data() as Report;
    if (input.report && input.report.eventId !== eventId) throw new Error('A correction cannot move a report to another event');

    tx.set(refs.corrections(db, eventId).doc(), {
      reportId: input.reportId,
      newReportId: newId,
      before,
      after: input.report,
      reason: input.reason,
      by: input.by,
      at: new Date().toISOString(),
    });
    if (!newRef || newId !== input.reportId) tx.delete(oldRef);
    if (newRef && input.report) tx.set(newRef, { ...input.report, source: 'correction' });

    const teams = new Set([before.team]);
    if (input.report) teams.add(input.report.team);
    return { teams: [...teams], newReportId: newId };
  });
}
