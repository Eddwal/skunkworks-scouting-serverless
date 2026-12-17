'use server';

import 'server-only';
import { adminDb, adminAuth } from '@/lib/firebase/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { getGameConfig } from '@/lib/games';
import { getSeason } from '@/lib/games/seasons';
import { MatchData } from '@/lib/firebase/converters';
import { fromLegacyPayload, isLegacyPayload, type LegacyPayload } from '@/lib/scouting/legacy';
import { buildReportSchema, type ReportInput } from '@/lib/scouting/report';
import { saveReport } from '@/lib/scouting/server/store';

export type UploadMatchResult = { duplicate: boolean };

/**
 * Saves one match report and re-derives that team's summary from all of its
 * reports (no running totals).
 *
 * Accepts the report envelope, or the older form/QR payload
 * (matchSetup + auto/teleop/endgame), which is converted first so tablets and
 * QR codes from before the update keep working.
 *
 * Idempotent per (event, match, team): if a report already exists, nothing is
 * written and `duplicate: true` is returned. This stops re-uploads (Submit +
 * QR, rescans, retries after a timeout) from double-counting.
 */
export async function uploadMatchScoutData(data: MatchData | ReportInput, clientToken?: string): Promise<UploadMatchResult> {
  if (!clientToken) {
    throw new Error("Unauthorized: Missing auth token");
  }

  try {
    await adminAuth.verifyIdToken(clientToken);
  } catch (err: any) {
    throw new Error(`Auth verification failed: ${err.message}`);
  }

  const legacy = isLegacyPayload(data) ? (data as MatchData & LegacyPayload) : null;
  const year = legacy ? legacy.year : (data as ReportInput).season;
  if (!data.eventId || !year) {
    throw new Error("Missing required upload data (eventId or year)");
  }
  if (legacy && !legacy.matchSetup?.matchKey) {
    throw new Error("Missing matchKey in matchSetup");
  }

  const season = getSeason(year);
  const parsed = buildReportSchema(season).safeParse(legacy ? fromLegacyPayload(season, legacy) : data);
  if (!parsed.success) {
    const detail = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Report rejected: ${detail}`);
  }
  const report = parsed.data;
  const { eventId, team, matchKey } = report;

  // Credit the scout leaderboard only for scouts on the roster, using the roster's
  // name, so clients cannot invent scouts or impersonate a name.
  let rosterScoutName: string | undefined;
  if (/^[A-Za-z0-9_-]+$/.test(report.scoutId)) {
    const scoutDoc = await adminDb.collection('scouts').doc(report.scoutId).get();
    rosterScoutName = scoutDoc.exists ? scoutDoc.data()?.name : undefined;
  }

  const fullMatchDocRef = adminDb.collection('events').doc(eventId).collection('matches').doc(matchKey);
  const teamDocRef = adminDb.collection('events').doc(eventId).collection('teams').doc(team);

  const result = await saveReport(adminDb, season, report, {
    extraRefs: legacy ? [teamDocRef] : [],
    // Reports stored before the report collection existed live only in the match doc.
    legacyDuplicate: (match) => Boolean(match?.[team]),
    extra: (transaction, { docs }) => {
      if (legacy) writeLegacyAnalytics(transaction, legacy, docs[0]?.data() ?? {}, fullMatchDocRef, teamDocRef, team, matchKey);
      if (rosterScoutName) {
        const scoutStatRef = adminDb.collection('events').doc(eventId).collection('scoutStats').doc(report.scoutId);
        transaction.set(scoutStatRef, {
          name: rosterScoutName,
          matchCount: FieldValue.increment(1),
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }
    },
  });

  if (result.duplicate) {
    return { duplicate: true };
  }

  // Trigger cache invalidation for the dashboards
  try {
    const { revalidateDashboardCaches } = await import('@/lib/revalidate-dashboards');
    revalidateDashboardCaches(eventId);
    const { revalidateTag } = await import('next/cache');
    revalidateTag(`scoutStats-${eventId}`, 'max');
  } catch (error) {
    console.error('Failed to trigger revalidation:', error);
  }

  return { duplicate: false };
}

/**
 * The pre-report-store writes: the raw payload on the match doc and running
 * totals on the team doc. Kept only until the new Team page, Match View and
 * Standings replace the pages that read `analytics`.
 */
function writeLegacyAnalytics(
  transaction: FirebaseFirestore.Transaction,
  data: MatchData,
  currentData: Record<string, any>,
  fullMatchDocRef: FirebaseFirestore.DocumentReference,
  teamDocRef: FirebaseFirestore.DocumentReference,
  dbTeamId: string,
  matchKey: string,
) {
  const year = data.year!;
  transaction.set(fullMatchDocRef, {
    [dbTeamId]: {
      ...data,
      teamId: dbTeamId,
      year,
      updatedAt: new Date().toISOString()
    }
  }, { merge: true });

  const analytics = currentData.analytics || {
    matchCount: 0,
    uptime: { autoDeadCount: 0, teleopDeadCount: 0 },
    fouls: { major: 0, minor: 0, yellowCards: 0, redCards: 0 },
    notes: []
  };

  if (analytics.fouls.yellowCards === undefined) analytics.fouls.yellowCards = 0;
  if (analytics.fouls.redCards === undefined) analytics.fouls.redCards = 0;

  analytics.matchCount += 1;

  if (data.auto?.died === true) analytics.uptime.autoDeadCount += 1;
  if (data.teleop?.died === true) analytics.uptime.teleopDeadCount += 1;

  analytics.fouls.major += (Number(data.auto?.majorFouls) || 0) + (Number(data.teleop?.majorFouls) || 0);
  analytics.fouls.minor += (Number(data.auto?.minorFouls) || 0) + (Number(data.teleop?.minorFouls) || 0);

  if (data.endgame?.yellowCard) analytics.fouls.yellowCards += 1;
  if (data.endgame?.redCard) analytics.fouls.redCards += 1;

  const endgameNotes = data.endgame?.notes;
  if (endgameNotes && endgameNotes.trim().length > 0) {
    analytics.notes.push({ title: matchKey, content: endgameNotes.trim() });
  }

  const gameConfig = getGameConfig(year);
  let finalAnalytics = analytics;
  if (gameConfig.matchScout?.processAnalytics) {
    finalAnalytics = gameConfig.matchScout.processAnalytics(finalAnalytics, data);
  }
  if (gameConfig.calculateMatchPoints) {
    if (!finalAnalytics.matchHistory) finalAnalytics.matchHistory = [];
    const matchPoints = gameConfig.calculateMatchPoints(data);
    finalAnalytics.matchHistory.push({ ...matchPoints, matchKey: matchPoints.matchKey || matchKey });
  }

  transaction.set(teamDocRef, { analytics: finalAnalytics }, { merge: true });
}
