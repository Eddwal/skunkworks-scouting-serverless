'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { collection, orderBy, query, type DocumentData } from 'firebase/firestore';
import { db } from '@/lib/firebase/firebase-client';
import { useDeviceCollection } from '@/hooks/use-device-collection';
import { resolveActiveEventId } from '@/lib/offline/active-event';

export interface ScoutingEvent {
  id: string;
  name: string;
  teams: string[];
  city?: string;
  startDate?: string;
  endDate?: string;
}

interface EventContextType {
  events: ScoutingEvent[];
  activeEvent: ScoutingEvent | null;
  setActiveEvent: (eventId: string) => void;
  /** The events on the device have answered, so `events` is no longer just the server-rendered list. */
  eventsLoaded: boolean;
}

const eventsQuery = query(collection(db, 'events'), orderBy('startDate', 'desc'));

const toEvent = (id: string, data: DocumentData): ScoutingEvent => ({
  id,
  name: data.name,
  teams: data.teams || [],
  city: data.city,
  startDate: data.startDate,
  endDate: data.endDate,
});

const EventContext = createContext<EventContextType>({
  events: [],
  activeEvent: null,
  setActiveEvent: () => {},
  eventsLoaded: false,
});

export function EventProvider({ 
  children,
  initialEvents = []
}: { 
  children: React.ReactNode;
  initialEvents?: ScoutingEvent[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  
  const eventIdParam = searchParams.get('event');
  
  const { items: events, answered: eventsLoaded } = useDeviceCollection(eventsQuery, toEvent, initialEvents);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const activeEvent = events.find(e => e.id === activeEventId) ?? null;

  // Sync state on load, on URL changes and when the event list changes
  useEffect(() => {
    const resolvedId = resolveActiveEventId({
      urlId: eventIdParam,
      savedId: localStorage.getItem('skunkworks_active_event'),
      events,
      deviceAnswered: eventsLoaded,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveEventId(resolvedId);

    // Not in the list (yet): leave the saved event and the URL alone, so a
    // later answer from the device can still decide.
    if (!resolvedId || !events.some(e => e.id === resolvedId)) return;

    localStorage.setItem('skunkworks_active_event', resolvedId);

    // If URL doesn't match, update it
    if (eventIdParam !== resolvedId) {
      const params = new URLSearchParams(searchParams.toString());
      params.set('event', resolvedId);
      // Using replace to not pollute browser history
      router.replace(`${pathname}?${params.toString()}`);
    }
  }, [eventIdParam, events, eventsLoaded, pathname, router, searchParams]);

  const setActiveEvent = (eventId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('event', eventId);
    localStorage.setItem('skunkworks_active_event', eventId);
    // Push a new history entry when explicitly changing
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <EventContext.Provider value={{ events, activeEvent, setActiveEvent, eventsLoaded }}>
      {children}
    </EventContext.Provider>
  );
}

export function useEvent() {
  return useContext(EventContext);
}
