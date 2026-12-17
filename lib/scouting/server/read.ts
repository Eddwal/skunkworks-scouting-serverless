import 'server-only';
import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/firebase-admin';
import { summariesTag } from '@/lib/revalidate-dashboards';
import { sortSchedule, toScheduleMatch, type ScheduleMatch } from '../schedule';
import type { ExternalTeam } from '../external';
import { externalTag } from '../external-tag';
import type { TeamInfo } from '../pit';
import type { TeamSummary } from '../types';

export type { TeamInfo };
import { refs } from './store';

/**
 * Cached reads for the dashboards. Summaries are tagged per event and
 * expired by every upload, correction and recompute; the schedule and team
 * info follow the existing `events` tag (event import, pit scouting).
 */

export const scheduleTag = (eventId: string) => `schedule-${eventId}`;

export function getEventSummaries(eventId: string): Promise<TeamSummary[]> {
  return unstable_cache(
    async () => {
      const snap = await refs.summaries(adminDb, eventId).get();
      return snap.docs
        .map((d) => d.data() as TeamSummary)
        .sort((a, b) => Number(a.team) - Number(b.team) || a.team.localeCompare(b.team));
    },
    ['team-summaries', eventId],
    { tags: [summariesTag(eventId), 'standings'] },
  )();
}

export function getSchedule(eventId: string): Promise<ScheduleMatch[]> {
  return unstable_cache(
    async () => {
      const snap = await refs.event(adminDb, eventId).collection('matches').get();
      return sortSchedule(snap.docs.map((d) => toScheduleMatch(d.id, d.data())).filter((m): m is ScheduleMatch => m !== null));
    },
    ['schedule', eventId],
    { tags: ['events', scheduleTag(eventId)] },
  )();
}

export function getTeamInfo(eventId: string): Promise<Record<string, TeamInfo>> {
  return unstable_cache(
    async () => {
      const snap = await refs.event(adminDb, eventId).collection('teams').get();
      const out: Record<string, TeamInfo> = {};
      for (const d of snap.docs) {
        const x = d.data();
        out[d.id] = {
          team: d.id,
          name: typeof x.name === 'string' ? x.name : null,
          nickname: typeof x.nickname === 'string' ? x.nickname : null,
          photoUrl: typeof x.photoUrl === 'string' && x.photoUrl ? x.photoUrl : null,
          robot: x.robot && typeof x.robot === 'object' ? x.robot : null,
          capabilities: x.capabilities && typeof x.capabilities === 'object' ? x.capabilities : null,
        };
      }
      return out;
    },
    ['team-info', eventId],
    { tags: ['events', 'standings'] },
  )();
}

/** Outside ratings per team (TBA OPR, Statbotics EPA), refreshed on event import. */
export function getExternal(eventId: string): Promise<Record<string, ExternalTeam>> {
  return unstable_cache(
    async () => {
      const snap = await refs.event(adminDb, eventId).collection('external').get();
      const out: Record<string, ExternalTeam> = {};
      for (const d of snap.docs) {
        const x = d.data();
        out[d.id] = {
          team: d.id,
          tba: x.tba && typeof x.tba.opr === 'number' ? x.tba : null,
          statbotics: x.statbotics && typeof x.statbotics.epa === 'number' ? x.statbotics : null,
          fetchedAt: x.fetchedAt && typeof x.fetchedAt === 'object' ? x.fetchedAt : {},
        };
      }
      return out;
    },
    ['external', eventId],
    { tags: ['events', externalTag(eventId)] },
  )();
}
