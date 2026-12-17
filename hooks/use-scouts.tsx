'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { collection, orderBy, query, type DocumentData } from 'firebase/firestore';
import { ScoutData } from '@/app/actions/scouts';
import { db } from '@/lib/firebase/firebase-client';
import { useDeviceCollection } from '@/hooks/use-device-collection';

const scoutsQuery = query(collection(db, 'scouts'), orderBy('name', 'asc'));

const toScout = (id: string, data: DocumentData): ScoutData => ({
  id,
  name: data.name,
  createdAt: data.createdAt,
});

/** Students' names stay out of the server-rendered pages, so the list starts empty. */
const NO_SCOUTS: ScoutData[] = [];

interface ScoutsContextType {
  scouts: ScoutData[];
  activeScout: ScoutData | null;
  setActiveScout: (scoutId: string) => void;
}

const ScoutsContext = createContext<ScoutsContextType>({
  scouts: [],
  activeScout: null,
  setActiveScout: () => {},
});

export function ScoutsProvider({ children }: { children: React.ReactNode }) {
  const { items: scouts } = useDeviceCollection(scoutsQuery, toScout, NO_SCOUTS);
  const [activeScoutId, setActiveScoutId] = useState<string | null>(null);

  // Sync state on load
  useEffect(() => {
    const savedScoutId = localStorage.getItem('skunkworks_active_scout');
    if (savedScoutId) {
      setActiveScoutId(savedScoutId);
    }
  }, []);

  const activeScout = scouts.find(s => s.id === activeScoutId) || null;

  const setActiveScout = (scoutId: string) => {
    const scoutObj = scouts.find(s => s.id === scoutId) || null;
    if (scoutObj) {
      setActiveScoutId(scoutId);
      localStorage.setItem('skunkworks_active_scout', scoutId);
    } else {
      setActiveScoutId(null);
      localStorage.removeItem('skunkworks_active_scout');
    }
  };

  return (
    <ScoutsContext.Provider value={{ scouts, activeScout, setActiveScout }}>
      {children}
    </ScoutsContext.Provider>
  );
}

export function useScouts() {
  return useContext(ScoutsContext);
}
