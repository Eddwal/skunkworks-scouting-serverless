import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
import { promisify } from "node:util"
import { deleteApp, initializeApp, type App } from "firebase-admin/app"
import { getFirestore, type Firestore } from "firebase-admin/firestore"
import type { Page } from "playwright"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { SIGNED_OUT_MARKER } from "@/lib/offline/page-cache"
import { SHELL_PAGES } from "@/lib/offline/shell-pages"
import {
  BASE_URL,
  buildApp,
  goOffline,
  goOnline,
  newTablet,
  requireEmulators,
  signIn,
  startApp,
  stopApp,
  type Tablet,
} from "./harness"

const EVENT = "2026e2eauth"
const DASHBOARDS = ["/standings", "/team-viewer", "/pre-match-dashboard"].map((path) => `${path}?event=${EVENT}`)
const [STANDINGS] = DASHBOARDS
const COOKIE = "firebaseAuthToken"
/** Scouting fields, as they appear in a page's data (with or without escaped quotes). */
const SCOUTING_FIELDS = /\\?"(pFunctional|scoutId|notes)\\?":/

let app: App
let db: Firestore
let tablet: Tablet

const getText = async (path: string, headers: Record<string, string> = {}) =>
  (await fetch(`${BASE_URL}${path}`, { headers })).text()

/** The token in the cookie, as it would be an hour after the tablet was last used. */
async function expireCookie({ context }: Tablet) {
  const token = (await context.cookies()).find((c) => c.name === COOKIE)!.value
  const [header, payload, signature] = token.split(".")
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString())
  const old = { ...claims, iat: claims.iat - 7200, auth_time: claims.auth_time - 7200, exp: claims.exp - 7200 }
  const aged = [header, Buffer.from(JSON.stringify(old)).toString("base64url"), signature].join(".")
  await context.addCookies([{ name: COOKIE, value: aged, url: BASE_URL }])
}

/** Counts the stored pages with scouting data, and those that are the signed-out page. */
const storedPages = (page: Page) =>
  page.evaluate(async ([marker, fields]) => {
    const found = { withData: 0, signedOut: 0 }
    for (const name of ["pages", "rsc"]) {
      if (!(await caches.has(name))) continue
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const text = await (await cache.match(request))!.text()
        if (text.includes(marker)) found.signedOut++
        if (new RegExp(fields).test(text)) found.withData++
      }
    }
    return found
  }, [SIGNED_OUT_MARKER, SCOUTING_FIELDS.source])

async function openStandings(page: Page) {
  await page.goto(STANDINGS)
  await page.getByRole("main").getByRole("table").first().waitFor()
}

beforeAll(async () => {
  await requireEmulators()
  process.loadEnvFile(".env")
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
  app = initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID }, "auth-e2e")
  db = getFirestore(app)
  await promisify(execFile)("npx", [
    ...["tsx", "--tsconfig", "tsconfig.json", "scripts/seed-season.ts"],
    ...["--season", "2026", "--event", EVENT, "--teams", "12", "--matches", "6"],
  ])
  await buildApp("e2e-auth")
})

beforeEach(async () => {
  await startApp()
  tablet = await newTablet()
})

afterEach(async () => {
  await tablet?.dispose()
  await stopApp()
})

afterAll(async () => {
  await stopApp()
  await db.recursiveDelete(db.doc(`events/${EVENT}`))
  await deleteApp(app)
})

describe("sign-in on server-rendered pages", () => {
  it("shell pages are still static", async () => {
    const { routes } = JSON.parse(await readFile(".next/prerender-manifest.json", "utf8"))
    expect(Object.keys(routes)).toEqual(expect.arrayContaining([...SHELL_PAGES]))
  })

  it("only signed-in requests get scouting data", async () => {
    await signIn(tablet.page)
    const token = (await tablet.context.cookies()).find((c) => c.name === COOKIE)!.value
    for (const path of DASHBOARDS) {
      for (const rsc of [{}, { RSC: "1" }] as Record<string, string>[]) {
        const label = `${path} ${JSON.stringify(rsc)}`
        for (const cookie of ["", `${COOKIE}=forged`]) {
          const body = await getText(path, { ...rsc, Cookie: cookie })
          expect(body, label).toContain(SIGNED_OUT_MARKER)
          expect(body, label).not.toMatch(SCOUTING_FIELDS)
        }
        const body = await getText(path, { ...rsc, Cookie: `${COOKIE}=${token}` })
        expect(body, label).not.toContain(SIGNED_OUT_MARKER)
        expect(body, label).toMatch(SCOUTING_FIELDS)
      }
    }
  })

  it("no page names the scouts to signed-out visitors", async () => {
    const names = (await db.collection("scouts").get()).docs.map((d) => d.data().name as string)
    expect(names.length).toBeGreaterThan(0)
    for (const path of [...SHELL_PAGES, ...DASHBOARDS]) {
      const body = await getText(path)
      // Counted, so a failure doesn't print the names.
      expect(names.filter((name) => body.includes(name)).length, path).toBe(0)
    }
  })

  it("an expired sign-in renews itself, without a visit to the sign-in page", async () => {
    const { context, page } = tablet
    await signIn(page)
    await goOffline(context)
    await expireCookie(tablet)
    await goOnline(context)

    const visited: string[] = []
    page.on("framenavigated", (frame) => void visited.push(new URL(frame.url()).pathname))
    const response = await page.goto(STANDINGS)
    expect(await response!.text()).toContain(SIGNED_OUT_MARKER)
    await page.getByRole("main").getByRole("table").first().waitFor()
    expect(visited).not.toContain("/login")
  })

  it("the signed-out page never replaces a stored one", async () => {
    const { context, page } = tablet
    await signIn(page)
    await openStandings(page)
    await expect.poll(async () => (await storedPages(page)).withData).toBeGreaterThan(0)

    let renewals = 0
    await context.route("**/securetoken.googleapis.com/**", (route) => (renewals++, route.abort()))
    await context.clearCookies()
    await page.goto(STANDINGS)
    await page.getByRole("heading", { name: "Couldn't refresh your sign-in" }).waitFor()
    await page.waitForTimeout(2000)
    expect(renewals).toBe(1)
    expect((await storedPages(page)).signedOut).toBe(0)

    await goOffline(context)
    await openStandings(page)
  })

  it("stops after one try when the server keeps refusing", async () => {
    const { context, page } = tablet
    await signIn(page)
    await context.clearCookies()
    // Cookies no longer stick, so the server never sees the new token.
    await page.addInitScript(() => Object.defineProperty(document, "cookie", { get: () => "", set: () => {} }))
    let renewals = 0
    page.on("request", (request) => void (request.url().includes("securetoken.googleapis.com") && renewals++))
    await page.goto(STANDINGS)
    await page.getByRole("button", { name: "Sign in again" }).waitFor()
    await page.waitForTimeout(2000)
    expect(renewals).toBe(1)
    expect((await storedPages(page)).signedOut).toBe(0)

    await page.getByRole("button", { name: "Sign in again" }).click()
    await page.waitForURL("**/login")
  })

  it("signing out removes the stored pages", async () => {
    const { context, page } = tablet
    await signIn(page)
    await openStandings(page)
    await expect.poll(async () => (await storedPages(page)).withData).toBeGreaterThan(0)

    await page.getByRole("banner").getByRole("button").last().click()
    await page.getByRole("menuitem", { name: "Sign out" }).click()
    await page.waitForURL("**/login")
    await page.waitForTimeout(1000)
    expect((await storedPages(page)).withData).toBe(0)

    await goOffline(context)
    const body = await (await page.goto(STANDINGS))!.text()
    expect(body).toContain("This page needs internet")
    expect(body).not.toMatch(SCOUTING_FIELDS)
  })
})
