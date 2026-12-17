import { describe, expect, it } from "vitest"
import { computeReadiness, type DeviceSnapshot } from "@/lib/offline/readiness"

const good: DeviceSnapshot = {
  eventId: "2026wasam",
  eventOnDevice: true,
  matches: 58,
  teams: 40,
  scouts: 12,
  swActive: true,
  storagePersisted: true,
  signedIn: true,
}

describe("computeReadiness", () => {
  it("is ready when everything is on the device", () => {
    expect(computeReadiness(good)).toEqual({ ready: true, problems: [] })
  })

  it.each([
    ["the event", { eventOnDevice: false }, "Event not downloaded"],
    ["the schedule", { matches: 0 }, "Schedule not downloaded"],
    ["the team list", { teams: 0 }, "no teams"],
    ["the roster", { scouts: 0 }, "Scout list not downloaded"],
    ["the app pages", { swActive: false }, "App pages not stored"],
    ["sign-in", { signedIn: false }, "Not signed in"],
  ])("is not ready without %s", (_, missing, problem) => {
    const { ready, problems } = computeReadiness({ ...good, ...missing })
    expect(ready).toBe(false)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(problem)
  })

  it("only warns when Chrome may clear the storage", () => {
    expect(computeReadiness({ ...good, storagePersisted: false })).toEqual({
      ready: true,
      problems: ["Storage may be cleared by Chrome"],
    })
  })

  it("reports a missing event once, not its empty team list too", () => {
    expect(computeReadiness({ ...good, eventOnDevice: false, teams: 0 }).problems).toHaveLength(1)
  })
})
