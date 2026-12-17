# Offline-first match scouting (PWA)

Status: draft for approval · 2026-12-16

## Why
At competitions the scouting tablets (Android, Chrome) usually have **no internet in the stands**. Scouts sign in beforehand while there is Wi‑Fi (pits, hotel, school). From then on, a tablet must open and run match scouting with no connection, including after a reload, a closed tab, or a restart. Data leaves the tablet as QR codes. A phone with signal scans them and uploads.

Today none of that works offline (tested 2026-12-16, see `QA_REPORT.md` → PWA):
- No service worker ever registers. `@serwist/next` is a webpack plugin, and the app builds with Turbopack. The `public/sw.js` checked into git is a stale July build whose precache files no longer exist.
- Reloading or opening the app offline shows the browser's error page.
- The event list and scout roster reach the browser only through the server-rendered layout (`app/(app)/layout.tsx`), so offline there is nothing to pick from.
- Match schedules are available offline only by accident, if someone happened to open Match Scout online for that event.
- Submitting offline shows "Error saving data: Failed to fetch".

What already works and is kept:
- Firebase Auth keeps the user signed in on the device offline.
- Firestore already uses a persistent on-device cache (`lib/firebase/firebase-client.ts`).
- Save to QR stores reports in `localStorage` (`matchScoutQRCodes`).
- Phone upload via Scan QR is idempotent (PR #3), and the server credits the scout from the roster (PR #7).

## Goals
1. A tablet that was prepared online can **cold-start** Match Scout with no network: open the installed app, pick event and scout, pick match and team, fill the form, save a QR. This holds after reloads and restarts, for at least the length of a competition (3 days).
2. A **"Get ready for offline"** step on the dashboard downloads everything one event needs. It shows a clear ready / not-ready status, so a lead can check each tablet before walking to the stands.
3. Offline, saving never shows a raw error. If the upload can't reach the server, the report is saved as a QR automatically.
4. Pit scouting keeps working online. If the photo upload fails, the report is still saved without the photo.
5. The service worker is rebuilt on every production build, so it never goes stale again.

## Non-goals
- Uploading from the tablet itself through a background sync queue. Phones upload via QR, and tablets may never see internet again during the event.
- Dashboards (Team Viewer, Standings, Pre-Match, Schedule, Manage Users) working offline. They stay online-only.
- Offline pit scouting with photos.
- A native or Capacitor app. This was considered and deferred (see Approaches). The work here is a prerequisite for it anyway.
- Signing in for the first time while offline.

## Anti-goals (would count as failure even if it "works")
- A half-filled match form lost because the app reloaded itself: on reconnect, on a service-worker update, or when the tablet slept.
- A tablet that *looks* ready but isn't, for example a ✅ while the schedule was never downloaded or the pages aren't stored.
- A scout who has to understand online vs. offline to save their data.
- A competition-day dependency on anything a student can't redo on a fresh tablet in under two minutes.

## Constraints
- Next.js 16.2.6 with Turbopack (read `node_modules/next/dist/docs/` before changing build config). Firebase JS SDK 12. Serwist moves to 9.6.0: `@serwist/turbopack` needs exact-matching `serwist`/`@serwist/*` 9.6.0 and an `esbuild` (or `esbuild-wasm`) dev dependency, and `@serwist/next` is removed.
- Android Chrome, app installed to the home screen. iOS and desktop must not break but aren't the target.
- Match Scout, Pit Scout and Dashboard are **static prerendered** pages (`○` in `next build`). Their HTML can be stored on the device as-is. Standings, Team Viewer and Manage Users are dynamic.
- Security rules (PR #8): signed-in users can read `events`, `matches`, `teams` and `scouts`. That is everything the readiness download needs.
- Competition Wi‑Fi often "connects" but has no real internet, so `navigator.onLine` can't be trusted. Every network attempt needs a short timeout.

## Approaches considered
| | Approach | Trade-off | Decision |
|---|---|---|---|
| 1 | **Fix the PWA**: scouting screens run from on-device data, stored pages, readiness check | One codebase; tablets update whenever they see Wi‑Fi. Depends on Chrome keeping the stored pages (mitigated by persistent storage and the readiness check). | **Chosen** |
| 2 | Wrap the same screens with Capacitor as an APK | Offline from the first launch, nothing can be evicted. Every update needs an APK rebuild and reinstall on each tablet; Google sign-in needs a plugin. | Deferred. It needs the same "screens independent of the server" work as option 1, so it remains a cheap later step. |
| 3 | Native Kotlin app | Most robust offline. Rewrites forms, per-year Zod schemas and analytics in a second language, and `generate-year` would have to be kept in sync across both apps every season. | Rejected |

## Design

### 1. Service worker built every build
- Replace `@serwist/next` (webpack-only) with **`@serwist/turbopack`**. It builds the worker with esbuild and serves it from a route handler, so it works with Turbopack. *(My call; the fallback is `next build --webpack` if the Turbopack package misbehaves.)*
- Delete the committed `public/sw.js` (and any generated `swe-worker-*`) and add them to `.gitignore`.
- Register through Serwist's provider in the root layout with **`reloadOnOnline: false`**. The default reloads the page when the connection returns, which would wipe a form in progress.
- **Update strategy: see §8.** (Removing `skipWaiting` is part of it. With `skipWaiting`, the new worker drops the old precache while an old-version page still lazy-loads chunks such as `upload-action` or the per-year forms, and offline those loads fail.)
- **Precache version stamp:** the HTML entries must be versioned with the Next build ID (or a content hash), **not** `git rev-parse HEAD`. App Hosting uploads without `.git` (`firebase.json` ignores it), so the current code yields `""` for every build, and the `?? randomUUID()` fallback never fires because `""` isn't null. Stored pages would then never refresh and would point at deleted JS.

### 2. What the tablet stores (service worker caching)
- **Precached at install:** the app shell (all `_next/static` JS and CSS, fonts, icons, manifest) plus the HTML and RSC payloads of `/dashboard`, `/match-scout`, `/pit-scout`, `/login` and `/~offline`.
- **Page loads (navigations):**
  - Network first, with a 3 s timeout.
  - On failure, serve the precached copy of that page, **ignoring the query string** (`?event=…`).
  - Any page without a stored copy falls back to `/~offline`.
- **RSC fetches** for client-side navigation: network first with a short timeout, falling back to the precached payload. If that fails too, Next does a full navigation, which the rule above handles.
- **Not cached:** `/api/*` and Server Action POSTs.
- **Ask Chrome to keep the data:** call `navigator.storage.persist()` after sign-in. The result is shown in the readiness check.
- **`/~offline` page:** becomes useful. It says "This page needs internet" and links to Match Scout and Saved QR codes.

### 3. Data on the device instead of from the server
- **Event and scout lists:**
  - `EventProvider` and `ScoutsProvider` read `events` and `scouts` from Firestore (`onSnapshot`), which serves the on-device cache offline.
  - The server-rendered `initialEvents` / `initialScouts` are used only as the first value before the cache answers, so online behaviour stays the same.
- **Schedule and teams:** Match Scout already reads `events/{e}/matches` with `onSnapshot`, which works from the cache once the data has been downloaded. Pit Scout's team list comes from the event doc.
- **Cache size:** Firestore's on-device cache is set to `CACHE_SIZE_UNLIMITED`. The default 40 MB with garbage collection could evict a schedule mid-event. The data per event is tiny.
- **Remembered selections:** the active event and scout stay in `localStorage` as today. On a cold start the app restores them without the server.
- **No premature fallback:** today `use-event.tsx` replaces a saved event that isn't in `initialEvents` with `initialEvents[0]` and overwrites `localStorage`. Offline, `initialEvents` is the list frozen into the stored page at build time. The fallback must wait until the on-device events have answered, and must never overwrite a saved event that exists on the device.
- **Server-only features hidden offline:** the scout leaderboard (Server Action) shows "Needs internet" instead of an error.

### 4. "Get ready for offline" (dashboard card)
Shown on `/dashboard` for the active event. One button: **Get ready for offline**.

When pressed (online), it:
1. Reads the `events/{e}` doc (its `teams` array is the team list both scouting forms use), all `events/{e}/matches`, all `events` (for the picker), and all `scouts` from the server (`getDocsFromServer`), which fills the on-device cache.
2. Confirms the service worker is active and its precache is complete.
3. Requests persistent storage.
4. Records the result in `localStorage` (`offlineReady: { eventId, at, matches, teams, scouts }`).

The status line is always computed from what is actually on the device, never from the remembered flag alone:

```
Offline ready ✅  PNW District Sammamish · 58 matches · 40 teams · 12 scouts
                  (teams = event.teams; the events/{e}/teams pit/analytics subcollection is not needed offline)
                  Checked 7:42 AM · Storage: kept
— or —
Not ready for offline ⚠️  Schedule not downloaded. Connect to Wi-Fi and tap "Get ready".
```

A small dot in the nav shows the same ready / not-ready state on every scouting page.

**Freshness:** if the schedule changes (e.g. elims are added), pressing the button again while online refreshes it. While online, Match Scout's live listener also keeps it current.

### 5. Saving a match: never a raw error
- **Submit** tries the upload with a **5 s timeout**.
- **Success:** behaves as today (including the "already uploaded" message).
- **Failure** (network or timeout, but not a validation or auth error):
  - The report is saved to Saved QR codes automatically and the QR is shown.
  - The message reads: *"No internet — saved as QR. Have a phone scan it later."*
- **Validation or auth error:** shown as today, because the scout or a lead has to act on it.
- **Button label:** when the last attempt failed, or the device reports offline, the button reads **Save as QR**, so scouts aren't asked to try something that will fail.
- **Draft saved while filling:** the match form in progress is saved to `localStorage` on every change and restored on load. A sleep, crash or reload doesn't lose it. It is cleared on a successful submit or QR save. *(My call: this protects the anti-goal "half-filled form lost".)*

### 6. Pit scouting fallback
- If the photo upload fails or times out, save the rest of the report without the photo, with the message *"Saved without photo — add it later when online."*
- The Firestore write is queued by the SDK and syncs when the tablet reconnects. The form must **not await** the write's promise, which only resolves on server acknowledgement and would hang offline. Fire it, show the message, and report a later failure through `.catch` (or `waitForPendingWrites` in the background).
- The dashboard refresh call (a Server Action) is best-effort and silent when offline.

### 7. Login while offline
- If no user is stored and the device is offline, the login page says *"Sign in needs internet. Connect to Wi‑Fi once, then you can scout offline."* instead of a failing request.
- An already signed-in user is never redirected to `/login` because a token refresh failed while offline. This is current behaviour and must be kept.

## How we'll know it works (acceptance)
Run against the emulator in Chrome with the network cut (DevTools offline, or by stopping the emulators), and once on a real Android tablet in airplane mode:
1. Fresh install online → sign in → Get ready shows ✅ with correct counts.
2. Airplane mode → swipe the app away → open from the home screen → Match Scout loads with event, scout, schedule and teams.
3. Fill a match → Submit → saved as QR, with the friendly message and no raw error.
4. Kill the app mid-form → reopen → the draft is restored.
5. Navigate to Standings offline → `/~offline` page with a link back to Match Scout.
6. Reconnect → no automatic reload; the phone scans the QR → uploaded once; scanning again → "already uploaded".
7. Leave the tablet offline for 24 h or more (or simulate by clearing nothing and restarting the device) → still opens and scouts.
8. Deploy a new version while a tablet is mid-form → no reload and no banner until the form is saved; then the "Update" banner appears; tap → reloads once into the new version. Go offline before tapping → old version still saves QRs.
9. Pit Scout with photo upload blocked → saves without the photo, with the message.
10. `next build` produces a fresh service worker; `public/sw.js` is not in git.

The repo has no tests or test config, but `vitest` and `@vitest/browser-playwright` are already dev dependencies. The builder adds an automated Playwright check for steps 1–5 (`context.setOffline(true)`) if it fits in the plan. Otherwise these are a scripted manual checklist in the PR.

### 8. Updates during an event (owner's decision: tap-to-update prompt)
- **No `skipWaiting`.** A new service worker installs and then **waits**. The old worker and its full precache keep serving the open app, so lazy-loaded chunks (upload action, per-year forms, QR dialog) keep working offline.
- When a waiting worker exists, show a small banner: **"New version available — Update"**. It appears only when **no match or pit form is in progress** (no unsaved draft and not past the Setup step). Otherwise it waits until the form is saved or reset.
- Tapping **Update** posts `SKIP_WAITING` to the waiting worker, waits for `controllerchange`, then reloads once.
- If the scout never taps, the update applies naturally the next time every app window is closed.
- No automatic reloads anywhere: not on reconnect (`reloadOnOnline: false`), and not on worker change unless the user tapped Update.
- The readiness card shows the running version (build ID) and "update waiting" when one is pending, so a lead can update every tablet before walking to the stands.

### 9. Install URL
Tablets must always be installed and prepared from **one** address. The service worker, saved QRs, drafts and the Firestore cache all belong to that one origin. The readiness card shows the origin it checked. *(My call; the owner confirms which domain.)*

## Left to the builder
- Exact Serwist route and matcher configuration and cache names.
- Whether readiness lives in a hook (`useOfflineReady`) and how the nav dot is drawn. Match the existing shadcn style.
- Timeout values within reason (3–5 s).
- How the draft is keyed (per event + match + team, or a single slot).
- Splitting the work into PRs. Suggested: (a) service worker build and caching, (b) on-device event and scout data plus readiness card, (c) save-as-QR fallback and draft, (d) pit photo fallback and login message. Each PR goes to `main` separately, matching how the earlier fixes shipped.
