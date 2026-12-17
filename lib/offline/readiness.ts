/** What is actually stored on this device for one event. */
export type DeviceSnapshot = {
  eventId: string
  eventOnDevice: boolean
  matches: number
  teams: number
  scouts: number
  swActive: boolean
  storagePersisted: boolean
  signedIn: boolean
}

/** `problems` can hold a warning even when `ready` is true. */
export type Readiness = { ready: boolean; problems: string[] }

const GET_READY = 'Connect to Wi‑Fi and tap "Get ready".'

/** Decides whether Match Scout would work on this device with no internet. */
export function computeReadiness(s: DeviceSnapshot): Readiness {
  const problems: string[] = []
  if (!s.signedIn) problems.push("Not signed in. Connect to Wi‑Fi and sign in.")
  if (!s.swActive) problems.push("App pages not stored yet. Stay on Wi‑Fi for a minute, then reload this page.")
  if (!s.eventOnDevice) problems.push(`Event not downloaded. ${GET_READY}`)
  else if (s.teams === 0) problems.push("This event has no teams yet. Import its schedule again once it is published.")
  if (s.matches === 0) problems.push(`Schedule not downloaded. ${GET_READY}`)
  if (s.scouts === 0) problems.push(`Scout list not downloaded. ${GET_READY}`)

  const ready = problems.length === 0
  if (!s.storagePersisted) problems.push("Storage may be cleared by Chrome")
  return { ready, problems }
}
