'use server';

import 'server-only';
import { adminAuth, adminDb } from '@/lib/firebase/firebase-admin';
import { getSeasonForEvent } from '@/lib/games/seasons';
import { revalidateDashboardCaches } from '@/lib/revalidate-dashboards';
import { buildReportSchema, type ReportInput } from '@/lib/scouting/report';
import { applyCorrection, recomputeEvent, recomputeTeam, type RecomputeResult } from '@/lib/scouting/server/store';

async function requireAdmin(clientToken?: string) {
  if (!clientToken) throw new Error('Unauthorized');
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(clientToken);
  } catch (err: any) {
    throw new Error(`Auth verification failed: ${err.message}`);
  }
  if (!decoded.admin) throw new Error('Forbidden: Admin access required');
  return decoded;
}

const EVENT_RE = /^\d{4}[a-z0-9]+$/;

/**
 * Re-derives every team summary in an event from its raw reports. Run after
 * changing a season file or correcting reports. `backfill` first converts
 * reports stored the old way (fields on the match doc) into reports.
 */
export async function recomputeEventAction(eventId: string, opts: { backfill?: boolean }, clientToken?: string): Promise<RecomputeResult> {
  await requireAdmin(clientToken);
  if (!EVENT_RE.test(eventId)) throw new Error('Not an event key');
  const result = await recomputeEvent(adminDb, getSeasonForEvent(eventId), eventId, opts);
  revalidateDashboardCaches(eventId);
  return result;
}

/**
 * Replaces a stored report with a corrected one, keeping the old version and
 * the reason in `corrections`. Pass `report: null` to void a report.
 */
export async function correctReportAction(
  input: { eventId: string; reportId: string; report: ReportInput | null; reason: string },
  clientToken?: string,
): Promise<{ newReportId: string | null }> {
  const admin = await requireAdmin(clientToken);
  if (!EVENT_RE.test(input.eventId)) throw new Error('Not an event key');
  if (!input.reason.trim()) throw new Error('Say why the report is being corrected');
  const season = getSeasonForEvent(input.eventId);

  let report = null;
  if (input.report) {
    const parsed = buildReportSchema(season).safeParse(input.report);
    if (!parsed.success) {
      const detail = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Correction rejected: ${detail}`);
    }
    report = parsed.data;
  }

  const { teams, newReportId } = await applyCorrection(adminDb, {
    eventId: input.eventId,
    reportId: input.reportId,
    report,
    reason: input.reason.trim(),
    by: admin.uid,
  });
  for (const team of teams) await recomputeTeam(adminDb, season, input.eventId, team);
  revalidateDashboardCaches(input.eventId);
  return { newReportId };
}
