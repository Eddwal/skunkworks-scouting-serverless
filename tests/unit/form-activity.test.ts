import { afterEach, describe, expect, it, vi } from "vitest"
import { isAnyFormActive, setFormActive, subscribeFormActivity } from "@/lib/offline/form-activity"

afterEach(() => {
  setFormActive("match", false)
  setFormActive("pit", false)
})

describe("form activity", () => {
  it("is active while a form is in progress", () => {
    expect(isAnyFormActive()).toBe(false)
    setFormActive("match", true)
    expect(isAnyFormActive()).toBe(true)
    setFormActive("match", false)
    expect(isAnyFormActive()).toBe(false)
  })

  it("stays active until every form is done", () => {
    setFormActive("match", true)
    setFormActive("pit", true)
    setFormActive("match", false)
    expect(isAnyFormActive()).toBe(true)
  })

  it("notifies subscribers on each change, and not after unsubscribe", () => {
    const cb = vi.fn()
    const unsubscribe = subscribeFormActivity(cb)
    setFormActive("match", true)
    setFormActive("match", true) // no change
    setFormActive("match", false)
    expect(cb).toHaveBeenCalledTimes(2)
    unsubscribe()
    setFormActive("match", true)
    expect(cb).toHaveBeenCalledTimes(2)
  })
})
