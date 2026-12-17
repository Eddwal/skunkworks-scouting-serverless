# Offline-first Match Scouting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A prepared Android tablet can cold-start Match Scout with no internet, scout matches, and save them as QR codes. Saving never shows a raw error, and updates never interrupt a scout.

**Architecture:**
- **Service worker:** a Serwist worker, rebuilt every build via `@serwist/turbopack`, stores the app shell and the static scouting pages.
- **On-device data:** the event list, scout roster and schedule come from Firestore's persistent on-device cache, filled by a "Get ready for offline" step.
- **Pure logic in `lib/offline/`:** network timeouts, QR storage, drafts, readiness and update gating live here, unit-tested. The React components stay thin.

**Tech Stack:** Next.js 16.2.6 (Turbopack), Serwist 9.6.0 (`@serwist/turbopack`), Firebase JS SDK 12, React 19, Vitest 4, Playwright 1.62 (library, already installed with browsers).

**Spec:** `docs/superpowers/specs/2026-12-16-offline-scouting-design.md`. Read it first; this plan argues from it.

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before touching build config, routing or caching (AGENTS.md).
- `serwist`, `@serwist/turbopack` and any `@serwist/*` must be **exactly `9.6.0`**. Remove `@serwist/next`. Add `esbuild` as a devDependency.
- **No automatic reloads:** no `skipWaiting` in the worker install path, `reloadOnOnline: false`, and the only reload follows a user tap on **Update**.
- **Timeouts:** match upload 5 s; non-precached navigations 3 s; pit photo upload 20 s.
- **Fixed copy:**
  - Upload fallback: `No internet — saved as QR. Have a phone scan it later.`
  - Pit fallback: `Saved without photo — add it later when online.`
  - Login offline: `Sign in needs internet. Connect to Wi‑Fi once, then you can scout offline.`
  - Update banner: `New version available` with button `Update`.
  - Leaderboard offline: `Needs internet`.
  - Offline page: `This page needs internet` with links to `/match-scout`.
- **`localStorage` keys:**
  - Kept as they are: `matchScoutQRCodes`, `skunkworks_active_event`, `skunkworks_active_scout`.
  - New: `matchScoutDraft`, `offlineReady`.
- **Precache revision** = the Next build ID, exposed as `process.env.NEXT_PUBLIC_BUILD_ID`. Never use `git rev-parse` (App Hosting builds without `.git`).
- **Delivery:** four PRs to `main`, one after another: A = Tasks 1–2, B = Tasks 3–4, C = Tasks 5–6, D = Tasks 7–8. Branch each from an up-to-date `main` after the previous one merges.
- **Clarification of spec §2** (decided while planning): the five shell pages (`/dashboard`, `/match-scout`, `/pit-scout`, `/login`, `/~offline`) are served **from the precache first**, ignoring query strings, not network-first.
  - Why: they are static pages whose data now comes from Firestore. Cache-first keeps each page's HTML and JS chunks on the same version, which is exactly what the tap-to-update rule needs.
  - All other navigations are network-first (3 s) and fall back to `/~offline`.
  - RSC payloads are runtime-cached network-first instead of precached. When one is missing offline, Next falls back to a full navigation, which the precache serves.

## Review Focus
1. **Venue Wi‑Fi that connects but has no internet.** `navigator.onLine` is true, but requests hang. Expected: Submit falls back to QR after 5 s. Pinned in Task 5 (`withTimeout` never-resolving test, e2e "hung network" case).
2. **An expired ID token while offline.** `user.getIdToken()` rejects with `auth/network-request-failed` before the upload even starts. Expected: saved as QR, not an error. Pinned in Task 5 (`isNetworkFailure` case).
3. **A corrupt `matchScoutQRCodes` value** (half-written JSON). Expected: the next save does not wipe it. The bad value is backed up and a fresh list is started. Pinned in Task 5 (`saveQrCode` test).
4. **A cold start with a saved event that isn't in the build-time event list.** Expected: the saved event is kept once on-device events load, and never overwritten before they answer. Pinned in Task 3 (`resolveActiveEventId` cases).
5. **Re-scouting the same match and team on one tablet.** Expected: one QR entry, replaced, not two. Pinned in Task 5 (`saveQrCode` replace test).

---

### Task 1: Service worker rebuilt every build (PR A)

**Files:**
- Modify: `package.json` (deps; scripts `test`, `test:e2e`), `next.config.ts`, `app/sw.ts` (moved, see below), `.gitignore`, `app/manifest.ts` (`start_url: '/dashboard'`)
- Create: `app/serwist/[path]/route.ts`, `lib/offline/shell-pages.ts`, `vitest.config.ts`, `tests/unit/shell-pages.test.ts`
- Delete: `public/sw.js`, `public/swe-worker-*.js` (if present)

**Interfaces:**
- Produces: `SHELL_PAGES: readonly string[]` = `['/dashboard','/match-scout','/pit-scout','/login','/~offline']` in `lib/offline/shell-pages.ts`.
- Produces: the worker served at `/serwist/sw.js` (scope `/`).
- Produces: `process.env.NEXT_PUBLIC_BUILD_ID` (string) available in client, route and server code.

- [ ] **Step 1:** Install: `npm rm @serwist/next && npm i -E serwist@9.6.0 @serwist/turbopack@9.6.0 && npm i -D -E esbuild`. Add scripts `"test": "vitest run tests/unit"` and `"test:e2e": "vitest run --config vitest.e2e.config.ts"`. Create `vitest.config.ts` (environment `node`, include `tests/unit/**/*.test.ts`, alias `@` → repo root).
- [ ] **Step 2: Write the failing test** `tests/unit/shell-pages.test.ts`: `expect(SHELL_PAGES).toEqual(['/dashboard','/match-scout','/pit-scout','/login','/~offline'])`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement the build pieces.**
  - `lib/offline/shell-pages.ts`.
  - `next.config.ts`:
    - Compute `const buildId = process.env.BUILD_ID_OVERRIDE ?? crypto.randomUUID()` once.
    - Set `generateBuildId: async () => buildId` and `env: { NEXT_PUBLIC_BUILD_ID: buildId }`.
    - Wrap with `withSerwist` from `@serwist/turbopack`.
    - Remove the `spawnSync('git', …)` line.
  - `app/serwist/[path]/route.ts`:
    - Export the members of `createSerwistRoute({ swSrc: 'app/sw.ts', useNativeEsbuild: true, additionalPrecacheEntries: SHELL_PAGES.map(url => ({ url, revision: process.env.NEXT_PUBLIC_BUILD_ID! })) })`.
  - Leave the old `public/sw.js` registration path dead and delete those files. Add `public/sw.js`, `public/sw.js.map` and `public/swe-worker-*` to `.gitignore`.
- [ ] **Step 5:** Run `npm test`. Expected: PASS.
- [ ] **Step 6: Verify the build** with `npm run build && npx next start -p 3100`, then in a second shell:
  - `curl -s localhost:3100/serwist/sw.js | grep -o '"/match-scout","revision":"[^"]*"'` prints a revision equal to `cat .next/BUILD_ID`.
  - Rebuild and repeat: the revision changes.
  - `git status` shows no `public/sw.js`.
  - The build output lists `/serwist/[path]` as static.
- [ ] **Step 7: Commit** `git add -A package.json package-lock.json next.config.ts app/serwist lib/offline/shell-pages.ts vitest.config.ts tests/unit .gitignore app/manifest.ts public && git commit -m "Build the service worker with @serwist/turbopack on every build"`

### Task 2: Caching rules, registration and tap-to-update (PR A)

**Files:**
- Modify: `app/sw.ts`, `app/layout.tsx` (wrap children in `<PwaProvider>`), `app/~offline/page.tsx`
- Create: `components/pwa/pwa-provider.tsx`, `components/pwa/update-banner.tsx`, `lib/offline/form-activity.ts`, `lib/offline/update.ts`, `tests/unit/update.test.ts`, `tests/unit/form-activity.test.ts`, `vitest.e2e.config.ts`, `tests/e2e/harness.ts`, `tests/e2e/offline.e2e.test.ts`

**Interfaces:**
- Consumes: `SHELL_PAGES`, `/serwist/sw.js`.
- Produces in `lib/offline/form-activity.ts`:
  - `setFormActive(formId: 'match' | 'pit', active: boolean): void`
  - `isAnyFormActive(): boolean`
  - `subscribeFormActivity(cb: () => void): () => void`
  - An in-memory module store, not persisted.
- Produces in `lib/offline/update.ts`: `canShowUpdate(s: { updateWaiting: boolean; formActive: boolean }): boolean`.
- Produces in `components/pwa/pwa-provider.tsx`: `usePwa(): { updateWaiting: boolean; applyUpdate(): void; swActive: boolean }`.
- Produces e2e harness (`tests/e2e/harness.ts`):
  - `startApp(): Promise<void>` and `stopApp(): Promise<void>`: spawn or kill `next start -p 3100` on the existing build.
  - `newTablet(): Promise<{ context: BrowserContext; page: Page }>`: a persistent Chromium context in a temp dir.
  - `signIn(page: Page): Promise<void>`: `test@test.com` / `test123` from `emulator-data`.
  - `goOffline(context: BrowserContext): Promise<void>`: `context.setOffline(true)` plus `stopApp()`.
  - `goOnline(context: BrowserContext): Promise<void>`: the reverse.
  - Prerequisite: emulators running with `firebase emulators:start --only auth,firestore,storage --import=<copy of emulator-data>`.

- [ ] **Step 1: Write failing unit tests.**
  - `update.test.ts`: `canShowUpdate({updateWaiting:true, formActive:false})===true`; `({true,true})===false`; `({false,false})===false`.
  - `form-activity.test.ts`:
    - after `setFormActive('match',true)`, `isAnyFormActive()===true`;
    - after `setFormActive('match',false)`, `false`;
    - a subscriber is called on each change and not after unsubscribe.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement both modules.**
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Rewrite `app/sw.ts`.**
  - `new Serwist({ precacheEntries: self.__SW_MANIFEST, precacheOptions: { ignoreURLParametersMatching: [/.*/] }, skipWaiting: false, clientsClaim: true, navigationPreload: false, runtimeCaching: [...] })`.
  - Navigations (`request.mode === 'navigate'`) not in the precache: `NetworkFirst({ networkTimeoutSeconds: 3 })` with a `handlerDidError` plugin returning `serwist.matchPrecache('/~offline')`.
  - Requests with header `RSC: 1`: `NetworkFirst({ cacheName: 'rsc', networkTimeoutSeconds: 3 })`.
  - Never cache `/api/` or POST.
  - Then `...defaultCache` for static assets.
  - Add `self.addEventListener('message', e => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); })`.
  - Delete the old `offline-pages-cache` rule.
- [ ] **Step 6: Build the provider and banner.**
  - `pwa-provider.tsx`: `SerwistProvider` from `@serwist/turbopack/react` with `swUrl="/serwist/sw.js"`, `register`, `reloadOnOnline={false}`, `cacheOnNavigation={false}`, `disable={process.env.NODE_ENV !== 'production'}`.
    - Track `registration.waiting` (via the `updatefound` / `statechange` events) as `updateWaiting`.
    - `applyUpdate` posts `{type:'SKIP_WAITING'}` to the waiting worker. On `controllerchange` it calls `location.reload()` once, only if `applyUpdate` was the trigger.
  - `update-banner.tsx`: renders `New version available` with an `Update` button when `canShowUpdate({ updateWaiting, formActive: isAnyFormActive() })`. It re-renders on `subscribeFormActivity`.
- [ ] **Step 7: Offline page.** `app/~offline/page.tsx` shows `This page needs internet` and a link to `/match-scout` ("Match Scout & saved QR codes").
- [ ] **Step 8: Write the e2e tests** in `tests/e2e/offline.e2e.test.ts`:
  - **`cold start offline serves shell pages`**: sign in, wait for `navigator.serviceWorker.controller`, `goOffline`, close and reopen the page at `/match-scout?event=2026wasam`. Expect the heading `Match Scouting`.
  - **`uncached page offline shows offline page`**: offline `goto('/standings')` shows text `This page needs internet`.
  - **`no reload on reconnect`**: set `window.__marker = 1`, `goOnline`, wait 3 s. Expect `__marker === 1`.
  - **`update waits for tap`**: rebuild with a new `BUILD_ID_OVERRIDE`, `startApp`, trigger `registration.update()`. Expect the banner; the old controller is still active until `Update` is clicked; after the click the page reloads once.
- [ ] **Step 9:** Run `npm run build && npm run test:e2e` (emulators running). Expected: 4 passed.
- [ ] **Step 10: Commit and open PR A.** Run `git commit` with the message "Offline shell pages, offline fallback and tap-to-update". Then open PR A with `gh pr create`, whose body links the spec and lists the e2e results.

### Task 3: Event and scout lists from the device (PR B)

**Files:**
- Modify: `lib/firebase/firebase-client.ts`, `hooks/use-event.tsx`, `hooks/use-scouts.tsx`
- Create: `lib/offline/active-event.ts`, `tests/unit/active-event.test.ts`

**Interfaces:**
- Produces in `lib/offline/active-event.ts`: `resolveActiveEventId(i: { urlId: string|null; savedId: string|null; events: {id:string}[]; deviceAnswered: boolean }): string|null`.
  - Returns `urlId` if set.
  - Else returns `savedId` if it is in `events`, or if `!deviceAnswered` (keep it while waiting).
  - Else returns `events[0]?.id ?? null`.
- Produces: `useEvent()` and `useScouts()` with unchanged shapes, plus `eventsLoaded: boolean` on `useEvent()`.

- [ ] **Step 1: Write the failing test** `active-event.test.ts`. Cases:
  - url wins → `'2026a'`;
  - saved in events → saved;
  - saved not in events, `deviceAnswered:false` → saved (**Review Focus 4**);
  - saved not in events, `deviceAnswered:true` → `events[0].id`;
  - nothing and empty events → `null`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `resolveActiveEventId`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Wire it in.**
  - `firebase-client.ts`: `persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: CACHE_SIZE_UNLIMITED })`.
  - `use-event.tsx`:
    - Subscribe with `onSnapshot(query(collection(db,'events'), orderBy('startDate','desc')))`. State starts as `initialEvents`; set `deviceAnswered` on the first snapshot.
    - Use `resolveActiveEventId` for the choice.
    - Write `localStorage` only when the resolved id is in the current events list.
  - `use-scouts.tsx`: the same pattern with `orderBy('name','asc')`, seeded with `initialScouts`.
  - Unsubscribe when signed out: listen only when `useAuth().user` is set, because the rules require sign-in.
- [ ] **Step 6: Extend the e2e tests.** Add `offline cold start keeps saved event and scout`:
  - Online: pick the event `2026wasam` and the scout `John Doe`.
  - `goOffline`, reopen `/match-scout`.
  - Expect the nav to show `John Doe` and `PNW District Sammamish Event`, and the match dropdown to list `Quals 3`.
- [ ] **Step 7:** Run `npm test && npm run build && npm run test:e2e`. Expected: all pass.
- [ ] **Step 8: Commit** with the message "Read events and scouts from the on-device cache".

### Task 4: "Get ready for offline" card and nav status (PR B)

**Files:**
- Create: `lib/offline/readiness.ts`, `lib/offline/prepare.ts`, `hooks/use-offline-ready.ts`, `components/pwa/offline-ready-card.tsx`, `tests/unit/readiness.test.ts`
- Modify: `app/(app)/dashboard/page.tsx` (render the card above Apps), `components/global-nav.tsx` (status dot), `README.md` (a "Preparing tablets for a competition" section)

**Interfaces:**
- Consumes: `usePwa()` (Task 2), `useEvent()` (Task 3).
- Produces in `lib/offline/readiness.ts`:
  - `type DeviceSnapshot = { eventId: string; eventOnDevice: boolean; matches: number; teams: number; scouts: number; swActive: boolean; storagePersisted: boolean; signedIn: boolean }`
  - `type Readiness = { ready: boolean; problems: string[] }`
  - `computeReadiness(s: DeviceSnapshot): Readiness`
  - Ready needs: `eventOnDevice`, `matches > 0`, `teams > 0` (from `event.teams.length`), `scouts > 0`, `swActive`, `signedIn`.
  - `storagePersisted:false` adds the warning `Storage may be cleared by Chrome` but does not block ready.
  - Each problem string tells the user what to do, e.g. `Schedule not downloaded. Connect to Wi‑Fi and tap "Get ready".`
- Produces in `lib/offline/prepare.ts`:
  - `prepareForOffline(eventId: string): Promise<void>`: `getDocFromServer` on the event; `getDocsFromServer` on `events/{e}/matches`, `events` and `scouts`; `navigator.storage.persist()`; writes `offlineReady = { eventId, at }`.
  - `readDeviceSnapshot(eventId: string): Promise<Omit<DeviceSnapshot,'swActive'|'signedIn'>>`: `getDocFromCache` / `getDocsFromCache`, treating a cache miss as 0 or `false`; `navigator.storage.persisted()`.
- Produces in `hooks/use-offline-ready.ts`: `useOfflineReady(): { readiness: Readiness; snapshot: DeviceSnapshot|null; checkedAt: string|null; preparing: boolean; prepare(): Promise<void> }`. It recomputes on mount, after `prepare`, and on the `online` / `offline` events.

- [ ] **Step 1: Write the failing test** `readiness.test.ts`. Cases:
  - all good → `{ready:true, problems:[]}`;
  - `matches:0` → not ready, with the problem containing `Schedule not downloaded`;
  - `swActive:false` → not ready, with a problem naming the app pages;
  - `storagePersisted:false` with everything else good → ready, with a warning present.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `computeReadiness`, then `prepare.ts` and the hook.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Build the UI.**
  - **Card** (layout from spec §4):
    - The **Get ready for offline** button is disabled while offline.
    - It shows the counts, the checked time, `Storage: kept / may be cleared`, the version (`NEXT_PUBLIC_BUILD_ID`, first 8 characters), `Update waiting` when `usePwa().updateWaiting`, and `location.origin`.
  - **Nav:** a green or amber dot with an accessible label, `Offline ready` or `Not ready for offline`.
  - **README:** a five-step tablet prep checklist.
- [ ] **Step 6: Extend the e2e tests.** Add `get ready shows correct counts`:
  - Sign in, click `Get ready for offline`.
  - Expect `58 matches` and a ✅.
  - `goOffline`, reload the dashboard: the ✅ is still shown.
- [ ] **Step 7:** Run `npm test && npm run build && npm run test:e2e`. Expected: all pass.
- [ ] **Step 8: Commit and open PR B** with the message "Get ready for offline card and status". Open PR B.

### Task 5: Submit falls back to QR (PR C)

**Files:**
- Create: `lib/offline/network.ts`, `lib/offline/qr-store.ts`, `tests/unit/network.test.ts`, `tests/unit/qr-store.test.ts`
- Modify: `app/(app)/match-scout/match-scout-form.tsx`, `app/(app)/match-scout/saved-qr-codes.tsx` (use `loadQrCodes` / `removeQrCodes`), `components/match-scouting/leaderboard-modal.tsx`

**Interfaces:**
- Produces in `lib/offline/network.ts`:
  - `class TimeoutError extends Error`
  - `withTimeout<T>(p: Promise<T>, ms: number): Promise<T>`
  - `isNetworkFailure(err: unknown): boolean`. It is true for: `TimeoutError`; `TypeError` whose message matches `/fetch|network/i`; a Firebase error code in `['auth/network-request-failed','unavailable','deadline-exceeded']`. Otherwise false, including `Unauthorized` and Zod validation errors.
- Produces in `lib/offline/qr-store.ts`:
  - `type QrEntry = { id: string; matchKey: string; teamId: string; timestamp: string; data: string }`
  - `loadQrCodes(store: Storage): QrEntry[]`
  - `saveQrCode(store: Storage, entry: QrEntry): void`: replaces an entry with the same `matchKey` and `teamId`; dispatches `qrCodesUpdated` when `window` exists.
  - `removeQrCodes(store: Storage, ids: string[]): void`
  - Key `matchScoutQRCodes`. On unparsable JSON, `saveQrCode` first copies the raw value to `matchScoutQRCodes_corrupt_<Date.now()>`, then starts a fresh list.
  - Write errors (quota) propagate.

- [ ] **Step 1: Write the failing tests.** Use a `Map`-backed `Storage` stub in the test file.
  - **`network.test.ts`:**
    - `withTimeout(new Promise(()=>{}), 50)` rejects with `TimeoutError` (**Review Focus 1**);
    - it resolves through when the inner promise resolves first;
    - `isNetworkFailure` is true for `new TypeError('Failed to fetch')`, `{code:'auth/network-request-failed'}` (**Review Focus 2**) and `new TimeoutError()`;
    - it is false for `new Error('Unauthorized')`.
  - **`qr-store.test.ts`:**
    - saving the same match and team twice leaves one entry with the newer id (**Review Focus 5**);
    - different teams leave two entries;
    - a corrupt value is backed up to a `matchScoutQRCodes_corrupt_` key and the new entry is saved (**Review Focus 3**);
    - `removeQrCodes` removes only the given ids;
    - a `setItem` that throws `QuotaExceededError` propagates.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Wire up the form.**
  - In `match-scout-form.tsx`, factor `buildExportData(data)` out of `handleGenerateQR`. `handleGenerateQR` then calls `saveQrCode(localStorage, …)`.
  - In `onSubmit`, wrap `getIdToken` together with the upload in `withTimeout(…, 5000)`.
    - On a network failure: call the QR save path, open the QR dialog, show `toast.info('No internet — saved as QR. Have a phone scan it later.')`, set `lastSubmitFailed=true`, and reset the form.
    - Other errors keep `Error saving data: …`.
    - A `saveQrCode` throw shows `toast.error("Couldn't save on this tablet: " + message)` and does **not** reset the form.
  - The Submit button label is `Save as QR` when `!navigator.onLine || lastSubmitFailed`; that click goes straight to the QR path.
  - Call `setFormActive('match', step > 1)` on step change, and `false` on reset.
  - `leaderboard-modal.tsx`: when `!navigator.onLine` or the fetch fails, show `Needs internet` instead of an error.
- [ ] **Step 6: Extend the e2e tests.** Add two cases, each expecting no text `Failed to fetch`:
  - **`offline submit saves QR`**: after Get ready, `goOffline`, fill Quals 3 / team 948 through Next ×4, then click Submit. Expect the toast text above, the QR dialog, and `matchScoutQRCodes` length 1.
  - **`hung network falls back`**: online, with `page.route('**/match-scout**', r => {})` holding Server Action POSTs. Expect the same fallback within 7 s.
- [ ] **Step 7:** Run `npm test && npm run build && npm run test:e2e`. Expected: all pass.
- [ ] **Step 8: Commit** with the message "Save as QR when the upload can't reach the server".

### Task 6: Draft survives reloads (PR C)

**Files:**
- Create: `lib/offline/match-draft.ts`, `tests/unit/match-draft.test.ts`
- Modify: `app/(app)/match-scout/match-scout-form.tsx`

**Interfaces:**
- Produces in `lib/offline/match-draft.ts`:
  - `type MatchDraft = { eventId: string; step: number; values: unknown; savedAt: string }`
  - `saveDraft(store: Storage, d: MatchDraft): void`
  - `loadDraft(store: Storage, eventId: string): MatchDraft | null`: null if missing, unparsable or for another event.
  - `clearDraft(store: Storage): void`
  - Key `matchScoutDraft`, single slot.

- [ ] **Step 1: Write the failing test.** Cases:
  - round trip;
  - another event → `null`;
  - corrupt JSON → `null` without throwing;
  - `clearDraft` removes the key.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the module.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Wire up the form.**
  - Subscribe with `watch((values) => saveDraft(...))`, debounced 300 ms, only once a match is chosen.
  - On mount, when `activeEvent` is known, `loadDraft` → `reset(values)` + `setStep(step)` + `toast.info('Restored your unsaved match')`.
  - `clearDraft` on a successful upload, a QR save (manual or fallback) and `handleResetForm`.
  - `setFormActive('match', true)` while a draft exists.
- [ ] **Step 6: Extend the e2e tests.** Add `draft restored after reload`: fill to the Teleop step, reload while offline, expect the Teleop step with the earlier Auto values.
- [ ] **Step 7:** Run `npm test && npm run build && npm run test:e2e`. Expected: all pass.
- [ ] **Step 8: Commit and open PR C** with the message "Keep the match form through reloads". Open PR C.

### Task 7: Pit photo fallback and offline login message (PR D)

**Files:**
- Modify: `app/(app)/pit-scout/pit-scout-form.tsx`, `components/login-form.tsx`

**Interfaces:**
- Consumes: `withTimeout`, `isNetworkFailure` (Task 5), `setFormActive` (Task 2).

- [ ] **Step 1: Write the failing e2e test** `pit photo blocked saves without photo`:
  - `page.route('**/v0/b/**', r => r.abort())` blocks Storage.
  - Submit a pit report with a fixture image `tests/e2e/fixtures/robot.jpg`.
  - Expect the toast `Saved without photo — add it later when online.`
  - Through the Firestore emulator REST API (`http://127.0.0.1:8080`), expect the team doc to have the robot fields and no new `photoUrl`.
- [ ] **Step 2:** Run `npm run build && npm run test:e2e`. Expected: that test FAILS.
- [ ] **Step 3: Change the pit form.**
  - Photo: `withTimeout(uploadBytes(...), 20000)` and `getDownloadURL`. On `isNetworkFailure`, continue without the photo and remember `photoSkipped`.
  - Firestore write: `setDoc(...)` is **not awaited**. Attach `.catch(err => toast.error('Pit report failed to sync: ' + err.message))`, show the success toast (or the "without photo" text) right away, and reset.
  - `revalidateDashboards` is fire-and-forget with `.catch(() => {})`.
  - `setFormActive('pit', step > 1)`.
- [ ] **Step 4: Login message.** `login-form.tsx` shows the offline login copy above the form and disables the buttons while `!navigator.onLine`, updating on `online` / `offline` events.
- [ ] **Step 5: Extend the e2e tests.** Add `login offline shows message` in a fresh context, then run `npm run test:e2e`. Expected: all pass.
- [ ] **Step 6: Commit** with the message "Pit report saves without photo; offline sign-in message".

### Task 8: Full acceptance on a real tablet (PR D)

**Files:**
- Modify: `QA_REPORT.md` is local only and never committed; the PR body records results.

- [ ] **Step 1: Run the automated suites.** `npm test && npm run build && npm run test:e2e && npx tsc --noEmit && npx eslint .`. Expected: all pass; eslint reports no new errors beyond the three pre-existing ones.
- [ ] **Step 2: Deploy and run the spec's acceptance list on a real Android tablet.** Deploy to App Hosting (the owner runs the deploy), then run spec acceptance steps 1–10 on a real Android tablet in airplane mode, recording pass/fail for each step in the PR D body. Step 7 (24 h offline) may be finished after merge and reported as a follow-up comment.
- [ ] **Step 3: Open PR D,** listing any failing acceptance step as a blocker.
