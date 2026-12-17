'use server';

import { adminDb } from '@/lib/firebase/firebase-admin';
import { unstable_cache } from 'next/cache';
import { requireSignedIn } from '@/lib/firebase/server-auth';

export interface ScoutLeaderboardEntry {
  id: string;
  name: string;
  matchCount: number;
}

export async function getScoutLeaderboard(eventId: string): Promise<ScoutLeaderboardEntry[]> {
  await requireSignedIn();
  // Event IDs are TBA keys like 2026wasam; anything else would just create junk cache entries.
  if (!eventId || !/^[A-Za-z0-9_-]+$/.test(eventId)) return [];

  const fetchStats = unstable_cache(
    async () => {
      const snapshot = await adminDb
        .collection('events')
        .doc(eventId)
        .collection('scoutStats')
        .orderBy('matchCount', 'desc')
        .get();

      return snapshot.docs.map(doc => ({
        id: doc.id,
        name: doc.data().name || 'Unknown Scout',
        matchCount: doc.data().matchCount || 0,
      }));
    },
    [`scoutStats-${eventId}`],
    {
      tags: [`scoutStats-${eventId}`],
      revalidate: 3600
    }
  );

  return fetchStats();
}
