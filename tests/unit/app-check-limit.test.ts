import { describe, expect, it, vi } from "vitest"
import { limitTokenWait } from "@/lib/firebase/app-check-limit"

const never = () => new Promise<never>(() => {})

describe("limitTokenWait", () => {
  it("fails at once when the device is offline, without asking the provider", async () => {
    const getToken = vi.fn(never)
    const provider = limitTokenWait({ getToken }, { timeoutMs: 1000, isOnline: () => false })
    await expect(provider.getToken()).rejects.toThrow("offline")
    expect(getToken).not.toHaveBeenCalled()
  })

  it("gives up when the provider never answers", async () => {
    const provider = limitTokenWait({ getToken: never }, { timeoutMs: 20, isOnline: () => true })
    await expect(provider.getToken()).rejects.toThrow("timed out")
  })

  it("passes the token, the arguments and errors through", async () => {
    const getToken = vi.fn(async (limitedUse?: boolean) => ({ token: "t", limitedUse }))
    const provider = limitTokenWait({ getToken }, { timeoutMs: 1000, isOnline: () => true })
    await expect(provider.getToken(true)).resolves.toEqual({ token: "t", limitedUse: true })

    const failing = limitTokenWait(
      { getToken: async () => Promise.reject(new Error("throttled")) },
      { timeoutMs: 1000, isOnline: () => true },
    )
    await expect(failing.getToken()).rejects.toThrow("throttled")
  })
})
