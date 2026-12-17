/**
 * Runs the production build against the local Firebase emulators.
 *
 * Start the emulators on a copy of emulator-data first:
 *   firebase emulators:start --only auth,firestore,storage --import=<copy of emulator-data>
 */
import { execFile, spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { chromium, type BrowserContext, type Page } from "playwright"

const PORT = 3100
export const BASE_URL = `http://localhost:${PORT}`

const NEXT_BIN = path.resolve("node_modules/next/dist/bin/next")

// Without these the server would read the production Firestore from .env.
const env = {
  ...process.env,
  NODE_ENV: "production" as const,
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
}

/** Creates an event in the Firestore emulator. Returns a function that removes it. */
export async function seedEvent(id: string, name: string, startDate: string): Promise<() => Promise<void>> {
  process.loadEnvFile(".env")
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  const url = `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/events/${id}`
  const headers = { Authorization: "Bearer owner" } // Emulator-only admin access.
  const fields = { name: { stringValue: name }, startDate: { stringValue: startDate }, teams: { arrayValue: {} } }
  const response = await fetch(url, { method: "PATCH", headers, body: JSON.stringify({ fields }) })
  if (!response.ok) throw new Error(`Could not seed ${id}: ${await response.text()}`)
  return async () => void (await fetch(url, { method: "DELETE", headers }))
}

let server: ChildProcess | null = null

async function responds(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) })
    return true
  } catch {
    return false
  }
}

export async function requireEmulators(): Promise<void> {
  for (const port of [8080, 9099, 9199]) {
    if (!(await responds(`http://127.0.0.1:${port}/`))) {
      throw new Error(`No Firebase emulator on port ${port}. See tests/e2e/harness.ts for the command.`)
    }
  }
}

/** Builds the app with a known build ID, which is also the precache revision. */
export async function buildApp(buildId: string): Promise<void> {
  await promisify(execFile)(process.execPath, [NEXT_BIN, "build"], {
    env: { ...env, BUILD_ID_OVERRIDE: buildId },
    maxBuffer: 64 * 1024 * 1024,
  })
}

export async function startApp(): Promise<void> {
  if (server) return
  if (await responds(BASE_URL)) throw new Error(`Port ${PORT} is already in use`)
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(PORT)], { env, stdio: "ignore" })
  server = child
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) break
    if (await responds(BASE_URL)) return
    await new Promise((r) => setTimeout(r, 500))
  }
  await stopApp()
  throw new Error("next start did not come up")
}

export async function stopApp(): Promise<void> {
  const child = server
  server = null
  if (!child || child.exitCode !== null) return
  const exited = once(child, "exit")
  child.kill("SIGCONT")
  child.kill("SIGTERM")
  const force = setTimeout(() => child.kill("SIGKILL"), 5000)
  await exited
  clearTimeout(force)
}

/** Wi-Fi without internet: connections open, but nothing ever answers. */
export function hangApp(): void {
  server?.kill("SIGSTOP")
}

export interface Tablet {
  context: BrowserContext
  page: Page
  /** Closes the browser and opens it again with the same stored data. */
  restart(options: { offline: boolean }): Promise<Tablet>
  dispose(): Promise<void>
}

async function launch(dir: string): Promise<Tablet> {
  const context = await chromium.launchPersistentContext(dir, {
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 800 },
  })
  return {
    context,
    page: context.pages()[0] ?? (await context.newPage()),
    async restart({ offline }) {
      await context.close()
      const next = await launch(dir)
      await next.context.setOffline(offline)
      return next
    },
    async dispose() {
      await context.close()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

export async function newTablet(): Promise<Tablet> {
  return launch(await mkdtemp(path.join(tmpdir(), "scouting-e2e-")))
}

/** Signs in with the emulator-data test user and waits until the worker controls the page. */
export async function signIn(page: Page): Promise<void> {
  await page.goto("/login")
  await page.getByLabel("Email").fill("test@test.com")
  await page.getByLabel("Password", { exact: true }).fill("test123")
  await page.getByRole("button", { name: "Login", exact: true }).click()
  await page.waitForURL("**/dashboard**")
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}

export async function goOffline(context: BrowserContext): Promise<void> {
  await context.setOffline(true)
  await stopApp()
}

export async function goOnline(context: BrowserContext): Promise<void> {
  await startApp()
  await context.setOffline(false)
}
