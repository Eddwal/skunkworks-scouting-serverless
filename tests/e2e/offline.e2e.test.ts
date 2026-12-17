import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Page } from "playwright"
import {
  buildApp,
  goOffline,
  goOnline,
  hangApp,
  newTablet,
  requireEmulators,
  seedEvent,
  signIn,
  startApp,
  stopApp,
  type Tablet,
} from "./harness"

const setMarker = (page: Page) => page.evaluate(() => void ((window as any).__marker = 1))
const getMarker = (page: Page) => page.evaluate(() => (window as any).__marker)

/** Picks an option from a dropdown in the top navigation. */
async function pickInNav(page: Page, index: 0 | 1, option: string) {
  await page.getByRole("banner").getByRole("combobox").nth(index).click()
  // The emulator data has two scouts with the same name.
  await page.getByRole("option", { name: option, exact: true }).first().click()
  await page.getByRole("banner").getByText(option).waitFor()
}
const pickScout = (page: Page, name: string) => pickInNav(page, 0, name)
const pickEvent = (page: Page, name: string) => pickInNav(page, 1, name)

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

  it("offline cold start keeps saved event and scout", async () => {
    await tablet.page.goto("/match-scout")
    await pickScout(tablet.page, "John Doe")
    await pickEvent(tablet.page, "PNW District Sammamish Event")
    const matchSelect = (page: Page) => page.getByRole("main").getByRole("combobox").first()
    await matchSelect(tablet.page).click()
    await tablet.page.getByRole("option", { name: "Quals 3", exact: true }).waitFor()

    await goOffline(tablet.context)
    tablet = await tablet.restart({ offline: true })
    await tablet.page.goto("/match-scout")
    const nav = tablet.page.getByRole("banner")
    await nav.getByText("John Doe").waitFor()
    await nav.getByText("PNW District Sammamish Event").waitFor()
    await matchSelect(tablet.page).click()
    await tablet.page.getByRole("option", { name: "Quals 3", exact: true }).waitFor()
  })

  it("offline cold start keeps an event newer than the stored pages", async () => {
    // Not in the built page's list, so only the data on the device can supply it.
    const removeEvent = await seedEvent("2026e2elate", "E2E Late Event", "2026-01-01")
    try {
      await tablet.page.goto("/match-scout")
      await pickEvent(tablet.page, "E2E Late Event")

      await goOffline(tablet.context)
      tablet = await tablet.restart({ offline: true })
      await tablet.page.goto("/match-scout")
      await tablet.page.getByRole("banner").getByText("E2E Late Event").waitFor()
      expect(await tablet.page.evaluate(() => localStorage.getItem("skunkworks_active_event"))).toBe("2026e2elate")
    } finally {
      await removeEvent()
    }
  })

  it("get ready shows correct counts", async () => {
    const status = (page: Page) => page.getByRole("region", { name: "Offline status" })
    const navStatus = (page: Page, name: string) => page.getByRole("banner").getByRole("img", { name, exact: true })
    const { page } = tablet
    await page.goto("/dashboard?event=2026wasam")
    await status(page).getByText("Schedule not downloaded").waitFor()
    await navStatus(page, "Not ready for offline").waitFor()

    await status(page).getByRole("button", { name: "Get ready for offline" }).click()
    await status(page).getByText("58 matches").waitFor()
    await status(page).getByText("Offline ready", { exact: true }).waitFor()
    await navStatus(page, "Offline ready").waitFor()

    // Match Scout was never opened online, so the schedule comes from this download.
    await goOffline(tablet.context)
    tablet = await tablet.restart({ offline: true })
    await tablet.page.goto("/dashboard")
    await status(tablet.page).getByText("58 matches").waitFor()
    await status(tablet.page).getByText("Offline ready", { exact: true }).waitFor()
    await tablet.page.goto("/match-scout")
    await tablet.page.getByRole("main").getByRole("combobox").first().click()
    await tablet.page.getByRole("option", { name: "Quals 3", exact: true }).waitFor()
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
