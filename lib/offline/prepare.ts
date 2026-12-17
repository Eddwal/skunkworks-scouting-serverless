import {
  collection,
  doc,
  getDocFromCache,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
} from "firebase/firestore"
import { db } from "@/lib/firebase/firebase-client"
import type { DeviceSnapshot } from "@/lib/offline/readiness"

const READY_KEY = "offlineReady"

/**
 * Downloads everything Match Scout needs for one event into Firestore's on-device
 * cache. Rejects when any part can't be fetched from the server.
 */
export async function prepareForOffline(eventId: string): Promise<void> {
  const [event] = await Promise.all([
    getDocFromServer(doc(db, "events", eventId)),
    getDocsFromServer(collection(db, "events", eventId, "matches")),
    getDocsFromServer(collection(db, "events")),
    getDocsFromServer(collection(db, "scouts")),
  ])
  if (!event.exists()) throw new Error("This event no longer exists")

  // Missing on plain-http addresses. Being refused is only a warning.
  await navigator.storage?.persist?.().catch(() => false)
  localStorage.setItem(READY_KEY, JSON.stringify({ eventId, at: new Date().toISOString() }))
}

/** When this event was last downloaded, or null. Never proof that it is still there. */
export function readPreparedAt(eventId: string): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(READY_KEY) ?? "null")
    return saved?.eventId === eventId && typeof saved.at === "string" ? saved.at : null
  } catch {
    return null
  }
}

/** Reads what is on the device right now, without using the network. */
export async function readDeviceSnapshot(
  eventId: string,
): Promise<Omit<DeviceSnapshot, "swActive" | "signedIn">> {
  const count = (path: string) =>
    getDocsFromCache(collection(db, path)).then(
      (s) => s.size,
      () => 0,
    )
  const [event, matches, scouts, storagePersisted] = await Promise.all([
    getDocFromCache(doc(db, "events", eventId)).catch(() => null), // Rejects when not cached.
    count(`events/${eventId}/matches`),
    count("scouts"),
    navigator.storage?.persisted?.().catch(() => false) ?? false,
  ])
  const teams = event?.data()?.teams
  return {
    eventId,
    eventOnDevice: event?.exists() ?? false,
    matches,
    teams: Array.isArray(teams) ? teams.length : 0,
    scouts,
    storagePersisted,
  }
}
