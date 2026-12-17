import 'server-only';
import { EventProvider, ScoutingEvent } from '@/hooks/use-event';
import { ScoutsProvider } from '@/hooks/use-scouts';
import { OfflineReadyProvider } from '@/hooks/use-offline-ready';
import { GlobalNav } from '@/components/global-nav';
import { Suspense } from 'react';
import { adminDb } from '@/lib/firebase/firebase-admin';

import { unstable_cache } from 'next/cache';

// Built into every page, which anyone can fetch without signing in: only put public
// data here. Event names and team numbers are on The Blue Alliance; the scout roster
// is not, so ScoutsProvider reads it on the device.
const getCachedEvents = unstable_cache(
  async () => {
    const eventsSnapshot = await adminDb.collection('events').orderBy('startDate', 'desc').get();
    return eventsSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name,
        teams: data.teams || [],
        city: data.city,
        startDate: data.startDate,
        endDate: data.endDate
      };
    });
  },
  ['all-events'],
  { tags: ['events'], revalidate: false }
);

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let initialEvents: ScoutingEvent[] = [];
  try {
    initialEvents = await getCachedEvents() as ScoutingEvent[];
  } catch (error) {
    console.error('Error fetching events on server:', error);
  }

  return (
    <Suspense fallback={<div className="flex h-svh w-full items-center justify-center">Loading...</div>}>
      <ScoutsProvider>
        <EventProvider initialEvents={initialEvents}>
          <OfflineReadyProvider>
            <div className="flex min-h-svh flex-col bg-background">
              <GlobalNav />
              <main className="flex-1 flex flex-col">
                {children}
              </main>
            </div>
          </OfflineReadyProvider>
        </EventProvider>
      </ScoutsProvider>
    </Suspense>
  );
}
