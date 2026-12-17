import { describe, expect, it } from "vitest"
import { canShowUpdate } from "@/lib/offline/update"

describe("canShowUpdate", () => {
  it("shows a waiting update when no form is in progress", () => {
    expect(canShowUpdate({ updateWaiting: true, formActive: false })).toBe(true)
  })

  it("holds the update back while a form is in progress", () => {
    expect(canShowUpdate({ updateWaiting: true, formActive: true })).toBe(false)
  })

  it("shows nothing when no update is waiting", () => {
    expect(canShowUpdate({ updateWaiting: false, formActive: false })).toBe(false)
  })
})
