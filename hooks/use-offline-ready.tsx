'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { usePwa } from '@/components/pwa/pwa-provider';
import { useAuth } from '@/hooks/use-auth';
import { useEvent } from '@/hooks/use-event';
import { useOnline } from '@/hooks/use-online';
import { prepareForOffline, readDeviceSnapshot, readPreparedAt } from '@/lib/offline/prepare';
import { computeReadiness, type DeviceSnapshot, type Readiness } from '@/lib/offline/readiness';

interface OfflineReadyContextType {
  readiness: Readiness;
  /** What is stored for the active event; null while it is being checked. */
  snapshot: DeviceSnapshot | null;
  /** ISO time of the last "Get ready" for the active event. */
  checkedAt: string | null;
  preparing: boolean;
  prepare: () => Promise<void>;
}

const UNKNOWN: Readiness = { ready: false, problems: [] };

const OfflineReadyContext = createContext<OfflineReadyContextType>({
  readiness: UNKNOWN,
  snapshot: null,
  checkedAt: null,
  preparing: false,
  prepare: async () => {},
});

type StoredState = { snapshot: Awaited<ReturnType<typeof readDeviceSnapshot>>; checkedAt: string | null };

const readStored = async (eventId: string): Promise<StoredState> => ({
  snapshot: await readDeviceSnapshot(eventId),
  checkedAt: readPreparedAt(eventId),
});

/** Shared by the dashboard card and the nav, so both always show the same status. */
export function OfflineReadyProvider({ children }: { children: React.ReactNode }) {
  const { swActive } = usePwa();
  const signedIn = useAuth().user !== null;
  const { activeEvent } = useEvent();
  const online = useOnline();
  const pathname = usePathname();
  const eventId = activeEvent?.id;

  const [stored, setStored] = useState<StoredState | null>(null);
  const [preparing, setPreparing] = useState(false);

  // Check again when the connection changes, and after visiting a page that may
  // have downloaded something.
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    readStored(eventId).then((next) => {
      if (!cancelled) setStored(next);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, activeEvent, online, pathname]);

  const prepare = useCallback(async () => {
    if (!eventId) return;
    setPreparing(true);
    try {
      await prepareForOffline(eventId);
    } finally {
      setStored(await readStored(eventId));
      setPreparing(false);
    }
  }, [eventId]);

  const value = useMemo(() => {
    // Ignore a result for the event that was active before.
    const current = stored && stored.snapshot.eventId === eventId ? stored : null;
    const snapshot = current && { ...current.snapshot, swActive, signedIn };
    return {
      readiness: snapshot ? computeReadiness(snapshot) : UNKNOWN,
      snapshot,
      checkedAt: current?.checkedAt ?? null,
      preparing,
      prepare,
    };
  }, [stored, eventId, swActive, signedIn, preparing, prepare]);

  return <OfflineReadyContext.Provider value={value}>{children}</OfflineReadyContext.Provider>;
}

export function useOfflineReady() {
  return useContext(OfflineReadyContext);
}
