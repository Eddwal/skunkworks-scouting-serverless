'use client';

import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentData, type Query } from 'firebase/firestore';
import { useAuth } from '@/hooks/use-auth';

/**
 * Follows a Firestore query, which the on-device cache answers when offline.
 * Returns `initial` until then: the server-rendered list, if there is one.
 *
 * `query` and `toItem` must be stable: define them outside the component.
 */
export function useDeviceCollection<T>(
  query: Query,
  toItem: (id: string, data: DocumentData) => T,
  initial: T[],
): { items: T[]; answered: boolean } {
  // The security rules only let signed-in users read.
  const uid = useAuth().user?.uid;
  const [items, setItems] = useState<T[] | null>(null);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query,
      (snapshot) => {
        // Offline with nothing stored, Firestore reports an empty list. That means
        // "unknown", not "none exist", so it must not replace what we have.
        if (snapshot.empty && snapshot.metadata.fromCache) return;
        setItems(snapshot.docs.map((doc) => toItem(doc.id, doc.data())));
      },
      (error) => console.warn('Live list stopped, keeping the last known one:', error),
    );
  }, [uid, query, toItem]);

  return { items: items ?? initial, answered: items !== null };
}
