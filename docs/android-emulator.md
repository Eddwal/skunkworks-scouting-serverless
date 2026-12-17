# Testing the installable app on an Android tablet emulator

Use this to try the app as students will on a team tablet: installed to the home
screen, running full screen, offline-capable. Everything runs on your Mac against the
local Firebase emulators, so no real data is read or written.

`scripts/android/pwa-emulator.sh` does the setup. This page explains what it does and
how to check the app once it is running.

## What you need

- **Android Studio** (for the SDK and the emulator). The script looks in
  `~/Library/Android/sdk`; set `ANDROID_SDK_ROOT` if yours is elsewhere.
- **A "Google Play" system image** (it includes Chrome). If Android Studio's Device
  Manager has never created a device, create any phone once and it downloads one.
- **The Firebase emulators** (Auth, Firestore, Storage) on ports 9099, 8080 and 9199,
  with data seeded. `npm run ui:stack` starts them from a copy of `emulator-data/`.
  Avoid `npm run emulators` for this: it exports back into `emulator-data/` on exit.
- `npm install` done in the checkout you want to test.

## Quick start

From the root of the checkout you want to test (main, or a worktree):

```sh
scripts/android/pwa-emulator.sh all
```

From a worktree, call the script by its path in the checkout that has it, for
example `../skunkworks-scouting/scripts/android/pwa-emulator.sh all`. It builds the
checkout you run it from.

`all` runs these steps in order. Each one can also be run on its own:

| Step | What it does |
|---|---|
| `avd` | Creates the emulator `Medium_Tablet_API_37` once: Android Studio's "Medium Tablet" (2560×1600 at 320 dpi, so Chrome shows a **1280×800** page in landscape, the size the app is designed for). It uses the newest Google Play image you have, and it also appears in Device Manager. |
| `start` | Boots it, if it isn't running already, and waits until Android is ready. |
| `serve` | Runs `next build` and `next start` on **http://localhost:3200** in the background, pointed at the Firebase emulators. |
| `connect` | Runs `adb reverse` for ports 3200, 8080, 9099 and 9199, and opens the app in Chrome on the tablet. |

Other commands:

- `status`: what is running.
- `stop`: stops the server, clears its cached data and removes the port forwards.

Settings: `PORT`, `AVD_NAME`, `ANDROID_SDK_ROOT`, `REPO`, and `PROJECT_ID`. `PROJECT_ID`
defaults to the one in `.env` and must match the project the emulator data was
seeded under.

Logs are in `$TMPDIR/skunkworks-android-pwa/<checkout>/`: `build.log`, `server.log`
and `emulator.log`. They are not kept in `.next/` because `next build` empties that
folder.

## Why it is set up this way

- **It is a production build.** The service worker is switched off unless
  `NODE_ENV` is `production` (`components/pwa/pwa-provider.tsx`). Against `next dev`
  you get the website, but no offline mode and no install.
- **The tablet reaches the app as `localhost`, never `10.0.2.2`.**
  - `adb reverse` makes the tablet's `localhost:3200` reach the Mac's.
  - Chrome only allows service workers and installing on HTTPS or `localhost`.
  - The app only switches to the Firebase emulators when the page's hostname is
    `localhost` (`lib/firebase/firebase-client.ts`). A production build opened at
    `10.0.2.2` would talk to **real Firebase**.
- **The server can't reach real Firebase.**
  - It gets the same environment as the e2e tests (`tests/e2e/harness.ts`): the
    emulator hosts are set and the service-account credentials and API keys are
    blanked. Next lets these override `.env`.
  - App Check is on with a dummy key, as in production.
- **Its cached data is cleared before and after.** Next keeps a cache of Firestore
  reads in `.next/cache/fetch-cache`. The script clears it before the build and on
  `stop`, so emulator data and real data never mix.
- **The server listens on `127.0.0.1` only.** Other devices on your Wi-Fi can't reach it.
- **Port 3200 is used, not 3100**, which `npm run test:e2e` needs to be free.

## First run in the emulator

1. **Chrome's first-run screen.** Choose "Stay signed out" (no Google account is
   needed). Continuing accepts Chrome's terms. You can turn off usage reports under
   "Manage".
2. **Sign in** with a seeded test account. The UI-QA accounts are defined in
   `scripts/ui-qa/seed.mjs`. They are emulator-only; never reuse them anywhere else.
3. **Install:** Chrome menu (⋮) → **Install app** (or **Add to home screen**). It opens
   full screen from its home-screen icon, like on a team tablet.

## Things to check

- **Offline:**
  - Open the installed app and visit the pages scouts use.
  - Then cut the connection. The emulator's airplane mode may **not** block the
    `adb reverse` connection, so use one of these instead:
    - In desktop Chrome on the Mac, open `chrome://inspect/#devices`, click
      **inspect** under the tablet's page, then Application → Service workers →
      **Offline**.
    - Or run `scripts/android/pwa-emulator.sh stop` (stopping the server is a real
      outage).
  - Check that the offline card and status show, that saved forms survive, and that
    they upload once you're back online.
- **Updates:** with the app installed, run `stop` then `serve` again. Each build gets a
  new build ID, so the installed app should offer the update banner.
- **Layout:** rotate the tablet (the rotate buttons in the emulator toolbar) to check
  portrait, 800×1280. Touch targets should be easy to hit with a finger.
- **QR upload:** in Device Manager → Edit → Advanced, set the back camera to your
  Mac's webcam, then hold a QR code up to it.
- **Debugging:** `chrome://inspect/#devices` on the Mac gives full DevTools for the
  tablet's Chrome and for the installed app.

## Testing a second build without disturbing the first

Use this when a server is already running on 3200 (yours or another session's).
`serve` would fail on the port, and rebuilding the same checkout would replace the
`.next` that the running server reads.

```sh
# 1. Copy the checkout. `cp -c` makes instant copies on a Mac, node_modules included.
cp -cR ../skunkworks-scouting-season-core /tmp/scouting-copy
# 2. Build and serve the copy on its own port.
REPO=/tmp/scouting-copy PORT=3300 scripts/android/pwa-emulator.sh serve
# 3. Add its port. The Firebase ports are already forwarded.
~/Library/Android/sdk/platform-tools/adb -s emulator-5554 reverse tcp:3300 tcp:3300
```

- A different port is a different site to Chrome: it has its own sign-in, service worker
  and stored pages, so nothing on 3200 changes.
- **Don't finish with `stop`.** It removes *every* port forward, so the tablet loses the
  server on 3200 as well. Instead run
  `kill "$(cat "$TMPDIR/skunkworks-android-pwa/scouting-copy/server.pid")"` and
  `adb -s emulator-5554 reverse --remove tcp:3300`, then delete the copy (it contains
  your `.env`).

## Driving the tablet from a script

Playwright can control the tablet's own Chrome, which is quicker and more repeatable than
tapping. Open the app on the tablet first (`connect` does that), then:

```sh
~/Library/Android/sdk/platform-tools/adb -s emulator-5554 forward tcp:9333 localabstract:chrome_devtools_remote
```

```js
// check.mjs. Keep it outside the checkout, and run it from the checkout.
import { createRequire } from "node:module"
const { chromium } = createRequire(process.cwd() + "/")("playwright")
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333")
const page = browser.contexts()[0].pages().find((p) => p.url().startsWith("http://localhost:3200"))
await page.goto("http://localhost:3200/dashboard")
console.log(await page.title(), await page.evaluate(() => `${innerWidth}x${innerHeight}`))
await browser.close() // Only disconnects. Chrome and its tabs stay open.
```

- Screenshot of the whole screen: `adb -s emulator-5554 exec-out screencap -p > shot.png`.
- In a Chrome tab the page is 1280×680, because the address bar takes the rest. Only the
  installed app gets the full height.
- When you're done: `adb -s emulator-5554 forward --remove tcp:9333`, and close any tab
  you opened. `http://127.0.0.1:9333/json` lists the tabs.

## Checking sign-in and stored pages

- **An outage of the app only:** kill `next start` and leave the Firebase emulators
  running. Pages then come from the tablet, but Firestore still answers. For a full
  outage, also remove the forwards for 8080, 9099 and 9199.
- **A tablet that wasn't used for over an hour:** its sign-in token has expired, and the
  server refuses it. You don't have to wait. Run this in the tablet's DevTools console,
  then open Standings. It should come back by itself, without the sign-in page:

  ```js
  const t = document.cookie.match(/firebaseAuthToken=([^;]+)/)[1].split(".")
  const c = JSON.parse(atob(t[1].replace(/-/g, "+").replace(/_/g, "/")))
  for (const k of ["iat", "exp", "auth_time"]) c[k] -= 7200
  t[1] = btoa(JSON.stringify(c)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  document.cookie = `firebaseAuthToken=${t.join(".")}; path=/`
  ```

  This only works with the Auth emulator, whose tokens aren't signed.
- **What is stored on the tablet:** DevTools → Application → Cache storage. `pages` and
  `rsc` hold the dashboards that were opened. After signing out, neither may contain
  scouting data. One `rsc` entry for `/login` is normal.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `No Firebase emulator on port …` | Start the emulators (see "What you need"). If only Firestore is up, the Firebase CLI process died and took Auth and Storage with it. Start those two again with `firebase emulators:start --only auth,storage --project <id> --import=<a copy of emulator-data>`, then re-create the UI-QA accounts. |
| Signing in fails on the tablet | Run `connect` again: the port forwards are lost whenever the emulator restarts. |
| No "Install app" in the menu | The page isn't on `localhost`, or the service worker isn't running. Check `chrome://inspect` → Application → Manifest and Service workers. |
| `Something else is already using port 3200` | Run `stop` from the same checkout, or set `PORT=…`. |
| The tablet can't reach a server that is still running | `stop` was run for another checkout, which removes every port forward. Run `connect` again. |
| Magenta blocks in screenshots | A drawing glitch of the emulator in Chrome's tab strip. The app isn't affected. |
| "Save password?" covers the top bar | Chrome asks after signing in. Dismiss it before taking screenshots. |
| The page shows old data | Run `stop` then `serve` again. That rebuilds and clears the data cache. |
| The emulator is slow or black | Close it and run `start` again. Cold boots take a minute or two. Android Studio's Device Manager can also wipe its data. |
