import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Page } from "playwright"
import {
  buildApp,
  goOffline,
  goOnline,
  hangApp,
  newTablet,
  requireEmulators,
  signIn,
  startApp,
  stopApp,
  type Tablet,
} from "./harness"

const setMarker = (page: Page) => page.evaluate(() => void ((window as any).__marker = 1))
const getMarker = (page: Page) => page.evaluate(() => (window as any).__marker)

let tablet: Tablet

beforeAll(async () => {
  await requireEmulators()
  await buildApp("e2e-v1")
})

beforeEach(async () => {
  await startApp()
  tablet = await newTablet()
  await signIn(tablet.page)
})

afterEach(async () => {
  await tablet?.dispose()
  await stopApp()
})

afterAll(stopApp)

describe("offline", () => {
  it("cold start offline serves shell pages", async () => {
    await goOffline(tablet.context)
    tablet = await tablet.restart({ offline: true })
    await tablet.page.goto("/match-scout?event=2026wasam")
    await tablet.page.getByRole("heading", { name: "Match Scouting", level: 1 }).waitFor()
  })

  it("uncached page offline shows offline page", async () => {
    await goOffline(tablet.context)
    await tablet.page.goto("/standings")
    await tablet.page.getByText("This page needs internet").waitFor()
    await tablet.page.getByRole("link", { name: "Match Scout & saved QR codes" }).click()
    await tablet.page.getByRole("heading", { name: "Match Scouting", level: 1 }).waitFor()
  })

  it("hung network shows offline page", async () => {
    hangApp()
    await tablet.page.goto("/standings", { timeout: 10_000 })
    await tablet.page.getByText("This page needs internet").waitFor()
  })

  it("in-app navigation online does not reload the page", async () => {
    const { page } = tablet
    await setMarker(page)
    await page.locator('a[href^="/match-scout"]').first().click()
    await page.getByRole("heading", { name: "Match Scouting", level: 1 }).waitFor()
    expect(await getMarker(page)).toBe(1)
  })

  it("no reload on reconnect", async () => {
    const { context, page } = tablet
    await setMarker(page)
    await goOffline(context)
    await goOnline(context)
    await page.waitForTimeout(3000)
    expect(await getMarker(page)).toBe(1)
  })

  // Last: it replaces the build.
  it("update waits for tap", async () => {
    const { page } = tablet
    const buildIds = () =>
      page.evaluate(async () => {
        const ids = new Set<string>()
        for (const name of await caches.keys()) {
          for (const { url } of await (await caches.open(name)).keys()) {
            const id = new URL(url).searchParams.get("__WB_REVISION__")
            if (id?.startsWith("e2e-")) ids.add(id)
          }
        }
        return [...ids].sort()
      })
    let loads = 0
    page.on("load", () => void loads++)
    await setMarker(page)

    await stopApp()
    await buildApp("e2e-v2")
    await startApp()
    await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))

    await page.getByText("New version available").waitFor()
    await page.waitForTimeout(2000)
    expect(await getMarker(page)).toBe(1)
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting !== null)).toBe(true)
    expect(await buildIds()).toContain("e2e-v1")

    await page.getByRole("button", { name: "Update" }).click()
    await page.waitForFunction(() => (window as any).__marker === undefined)
    await page.waitForTimeout(3000)
    expect(loads).toBe(1)
    expect(await page.getByText("New version available").count()).toBe(0)
    expect(await buildIds()).toEqual(["e2e-v2"])
  })
})
