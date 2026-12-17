/**
 * Picks the active event: the one in the URL, else the saved one, else the first.
 *
 * Offline, the list built into the stored page can be older than the saved event,
 * so an unknown saved event is kept until the events on the device have answered.
 */
export function resolveActiveEventId({
  urlId,
  savedId,
  events,
  deviceAnswered,
}: {
  urlId: string | null
  savedId: string | null
  events: { id: string }[]
  deviceAnswered: boolean
}): string | null {
  if (urlId) return urlId
  if (savedId && (!deviceAnswered || events.some((e) => e.id === savedId))) return savedId
  return events[0]?.id ?? null
}
