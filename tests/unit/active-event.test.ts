import { describe, expect, it } from "vitest"
import { resolveActiveEventId } from "@/lib/offline/active-event"

const events = [{ id: "2026new" }, { id: "2026old" }]

describe("resolveActiveEventId", () => {
  it("uses the event in the URL first", () => {
    expect(resolveActiveEventId({ urlId: "2026a", savedId: "2026old", events, deviceAnswered: true })).toBe("2026a")
  })

  it("uses the saved event when it is in the list", () => {
    expect(resolveActiveEventId({ urlId: null, savedId: "2026old", events, deviceAnswered: false })).toBe("2026old")
    expect(resolveActiveEventId({ urlId: null, savedId: "2026old", events, deviceAnswered: true })).toBe("2026old")
  })

  it("keeps an unknown saved event until the on-device events have answered", () => {
    expect(resolveActiveEventId({ urlId: null, savedId: "2026x", events, deviceAnswered: false })).toBe("2026x")
  })

  it("falls back to the first event once the saved one is known to be gone", () => {
    expect(resolveActiveEventId({ urlId: null, savedId: "2026x", events, deviceAnswered: true })).toBe("2026new")
  })

  it("falls back to the first event when nothing was saved", () => {
    expect(resolveActiveEventId({ urlId: null, savedId: null, events, deviceAnswered: false })).toBe("2026new")
  })

  it("returns null when there are no events", () => {
    expect(resolveActiveEventId({ urlId: null, savedId: null, events: [], deviceAnswered: true })).toBeNull()
  })
})
