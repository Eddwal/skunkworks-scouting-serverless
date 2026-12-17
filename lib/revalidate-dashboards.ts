import 'server-only';
import { revalidatePath, revalidateTag } from 'next/cache';

/** Cache tag for one event's derived summaries. */
export const summariesTag = (eventId: string) => `summaries-${eventId}`;

/** Expires the cached dashboard pages after new scouting data is written. */
export function revalidateDashboardCaches(eventId?: string) {
  try {
    revalidatePath('/team-viewer');
    revalidatePath('/standings');
    revalidatePath('/pre-match-dashboard');
    revalidateTag('standings', 'max');
    revalidateTag('events', 'max');
    if (eventId) revalidateTag(summariesTag(eventId), 'max');
  } catch (error) {
    console.error('Failed to revalidate dashboard caches:', error);
  }
}
