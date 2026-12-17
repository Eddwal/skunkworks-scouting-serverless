# Season-core QA Fixes Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking.
> - Work batch by batch, in the order given.
> - At the end of every task, run `npx vitest run` and `npx tsc --noEmit`. Run `npm run test:int` for anything that touches `lib/scouting/server` or `app/actions`, and `npm run test:e2e` for anything that touches pages, auth or the service worker.
> - Before editing, run `graphify affected "<file>"` and read the callers (see AGENTS.md).
> - Items marked **Ask first** need the user's OK before you do them.

**Goal:** Fix what the clean-context QA round found on `feat/season-core` before it is merged, and in the right order. Data exposure comes first, then numbers a strategist would act on, then data integrity, then robustness, then kickoff readiness.

**Source:**
- `docs/superpowers/reviews/2026-12-17-season-core-qa-verified.md` holds the verified, ranked findings. Finding numbers (#1–#31, U1) below refer to it.
- The full reviewer reports, including unverified minor findings and nits, are in the main checkout at `agent-output/qa/2026-12-17-1150/`. That folder is gitignored.
- The live tablet review (report 5) never arrived, so it is re-run in the close-out.

**Parent plan and spec:**
- `docs/superpowers/plans/2026-12-16-season-agnostic-core.md`: its Global Constraints still apply.
- `docs/superpowers/specs/2026-12-16-season-agnostic-core-design.md`.
- Offline: `docs/superpowers/specs/2026-12-16-offline-scouting-design.md`.

**Counts:**
- 2 critical: #1 and #2.
- 13 major: #3–#15.
- 16 minor: #16–#31.
- 1 refuted (4-M15).
- 1 unclear (U1).

## Global Constraints (in addition to the parent plan's)
- **Offline invariants. No batch may break these.**
  - `/dashboard`, `/match-scout`, `/pit-scout`, `/login` and `/~offline` stay **static** (`○` in `next build`) and precached (`lib/offline/shell-pages.ts`).
  - A signed-in user is never sent to `/login` because a token refresh failed or the device is offline (offline spec).
  - Dashboards stay online-only. Offline, they show `/~offline` or the last good cached copy, never a sign-in page.
- **No auth checks in `app/(app)/layout.tsx` or in a `proxy.ts`.** Reading cookies there makes every page dynamic, including the scouting shell.
- **Do not edit `app/(app)/match-scout/match-scout-form.tsx`** until offline PR C has merged. That file belongs to the parent plan's Task 15.
- **Decisions still binding:**
  - Keep the ranks and the defense ratings, and fix them where they are wrong.
  - No picklist, scout assignment or superscouting.
  - Statbotics stays off by default.
  - No 2026 data import.
- **Statistics:** every new threshold or weight is chosen by `stats-analyst` on fixture data, and its result goes in a code comment, as `MIN_OPR_MATCHES` already does.
- **Emulators only.** Use a production build through the e2e harness for auth and service-worker tests. Use the Android emulator (`docs/android-emulator.md`) for hand checks.
- **Delivery:** batches are grouped so they can become separate PRs. Commit or open PRs only when the user asks.

## Review Focus
1. Signed-out requests to every server-rendered page return no scouting data (the status is still 200; see Task A2).
2. The offline e2e suite passes unchanged, and the shell pages are still static.
3. Every rank shown belongs to the value shown next to it.
4. A voided report can never come back; a different resubmission always can.
5. A prediction never looks more certain than its data allows.

---

## Batch A: Auth gate on server-rendered dashboards (#1, part of #31). Size: M. Do first.

### Task A0: Live exposure check and hotfix decision
- [x] Decided 2026-12-17: no live check and no separate hotfix for `main`. The live site holds no real data, so these fixes ship with season-core.

### Task A1: `getMember()`, a check that doesn't throw
- [x] In `lib/firebase/server-auth.ts`, add `getMember(): Promise<DecodedIdToken | null>`.
  - It reads the `Authorization` header first, then the `firebaseAuthToken` cookie, the same lookup as `requireSignedIn()`.
  - It verifies the token with the Admin SDK and returns `null` when there is no token or it is invalid or expired. It never throws.
- [x] Re-implement `requireSignedIn()` on top of it.
- [x] Unit tests with `adminAuth.verifyIdToken` mocked: header token, cookie token, no token, invalid token, expired token (`tests/unit/server-auth.test.ts`).

### Task A2: Gate the three pages
> **Changed during the work.** The plan was Next's `unauthorized()` with `experimental.authInterrupts`. Measured on this app, it doesn't do what we need:
> - The response is still **200**, not 401. `app/(app)/layout.tsx` wraps every page in `<Suspense>` (the static shell needs it), so streaming has started before the page can refuse.
> - Next's 401 boundary only resets when the path changes, so `router.refresh()` leaves the user stuck on it until a full reload.
>
> The pages return `<SignedOutPage />` instead. No experimental flag is needed. A real 401 status would need a `proxy.ts`, which the Global Constraints rule out.

- [x] At the very top of these three pages, before any read, call `getMember()`. If it returns `null`, return `<SignedOutPage />`: `team-viewer`, `standings` and `pre-match-dashboard`.
- [x] Keep the check **outside** every `unstable_cache` function: `cookies()` can't be called inside one.
- [x] Look for any other server page or route handler that reads Firestore with the Admin SDK. Found: only the layout (events, scouts; see A6). `manage-users`, `dev/components`, the server actions and the two API routes already check the caller.
- [x] Check that the shell pages are still static after `next build` (`tests/e2e/auth.e2e.test.ts` reads `.next/prerender-manifest.json`).

### Task A3: A step that renews sign-in instead of redirecting
- [x] `components/signed-out-page.tsx` and `components/renew-sign-in.tsx` (in place of `unauthorized.tsx`).
  - **Offline:** "This page needs internet", with a link to Match Scout.
  - **Firebase has a current user:** "Refreshing sign-in…", then `renewSignIn()` from `hooks/use-auth.tsx` (forces a new token and writes the cookie itself, so there is nothing to wait for), then `router.refresh()`.
  - **No user:** a "Sign in" link to `/login`. (`AuthGuard` already sends these users to `/login`, so it is rarely seen.)
- [x] Guard against loops: one automatic try per page view.
  - If the renewal itself fails (bad Wi-Fi): "Try again" and Match Scout. No sign-in link, because `/login` sends a signed-in user to the dashboard, and signing out at a venue without internet would lock the tablet out.
  - If the server still refuses the new token: "Sign in again", which signs out first.
- [x] Unit test the branches with the auth hook mocked (`tests/unit/signed-out-page.test.tsx`).

### Task A4: The service worker never stores a signed-out response
- [x] `cacheWillUpdate` in `app/sw.ts` stores only a status 200 page **that is not the signed-out page**, for both the `pages` and the `rsc` caches. The status alone can't tell (see A2), so it looks for a marker in the text (`lib/offline/page-cache.ts`).
- [x] e2e: with a good copy of Standings stored, a signed-out online visit doesn't replace it, and a later offline visit still gets the good copy.

### Task A5: Clear cached dashboards on sign-out
- [x] When Firebase reports no user, delete the runtime caches `pages` and `rsc`. Keep the precache. This also covers a sign-out in another tab and a removed account.
- [x] e2e: sign in, open Standings, sign out, go offline, open Standings. The result is `/~offline`, not the old data.

### Task A6: Take the scout roster out of the static shell
- [x] `getCachedScouts()` is gone from `app/(app)/layout.tsx`. `ScoutsProvider` reads the roster on the device through the signed-in Firestore SDK, so security rules apply. The `scouts` cache tag had no other use and is gone too.
- [x] `initialEvents` stays: event names and team numbers are public on TBA.
- [x] e2e: the offline scout picker still lists scouts, and "Get ready for offline" counts are unchanged (existing suite). Signed-out requests for the five shell pages and the three dashboards contain no roster names.

### Task A7: Tests and hand check (#31)
- [x] e2e (production build, `tests/e2e/auth.e2e.test.ts`): a signed-out or forged request to the three pages, as HTML and as RSC, has no `pFunctional`, `scoutId` or `notes`. Signed in, the data is there. (The status is 200 either way; see A2.)
- [x] e2e: signed in, go offline, let the cookie's token expire, come back online, open Standings. It renders **without visiting `/login`**.
- [x] The existing offline e2e suite passes, unchanged.
- [x] Unit test: `fetchStatbotics` returns nothing unless `STATBOTICS_ENABLED === 'true'` (`tests/unit/statbotics-switch.test.ts`).
- [x] Emulator rules tests for `firestore.rules` (`tests/integration/firestore-rules.int.test.ts`, with the dev dependency `@firebase/rules-unit-testing` 5.x, the line for firebase 12). Clients can't write summaries, reports, external ratings or the correction log; `voidedReports` is closed to them; signed-out clients can't read or write anything.
- [x] Hand check on the Android tablet emulator, in a Chrome tab: sign in, Standings online, expired sign-in, then offline, then sign out.
- [ ] The same from the installed app (home-screen icon).
- [ ] When `test/offline-acceptance-ci` merges: it seeds its own project and user, so point the seeding in `auth.e2e.test.ts` at `PROJECT_ID` from `tests/e2e/seed.ts`.

---

## Batch C: Correct numbers on the Team page and in the tables (#2, #20–#23, #26). Size: S–M.

### Task C1: The "Expected points" tile shows its own rank (#2, critical)
- [ ] `team-page-client.tsx:131-137` currently passes `ranks.points` and `metrics.points` with the value `expected.points`.
- [ ] Rank the value actually shown: `rankTeams(summaries.map(s => ({ team: s.team, value: s.expected.points ?? null })), 'higher', { digits: 1 })`. Compute it in the same place the other ranks are computed.
- [ ] Set the tile's n to `summary.reports`.
- [ ] Test across 10 fixture seeds: for every team, the tile's rank equals the rank of the value the tile prints.

### Task C2: DistributionStrip draws from one sample (#20)
- [ ] `distribution-strip.tsx:41`: build the dots from `sampleRows(...)`, the same sample as the median, band and n.
- [ ] Show failed matches as hollow dots, and say so in the legend.
- [ ] Render test: the number of dots equals n.

### Task C3: CoverageMatrix uses the metric's sample (#21)
- [ ] `lib/scouting/coverage.ts:17-21`: average over `sampleRows(summary.rows, metric)`.
- [ ] Test: a coverage cell equals the TeamMetricTable value for the same cell.

### Task C4: Coverage caption (#22)
- [ ] Keep the per-column shading. Change the caption to say that the shade compares each robot with the best robot at that cell.

### Task C5: `spreadDetail` respects direction and sample size (#23)
- [ ] `stat-tiles.tsx:72-77`: swap the best/worst labels for `direction: 'lower'` metrics, such as fouls.
- [ ] Hide the spread below n = 4.
- [ ] Test both.

### Task C6: TeamMetricTable shows n when it differs from "Matches" (#26)
- [ ] `team-metric-table.tsx:166, 179-181`: compare n with `summary.reports`, which is visible, not `summary.functional`.

---

## Batch B: Corrections that stick (#3, #4, #19, #30). Size: M. Must land before any correction UI.

### Task B1: A voided-report record with a fingerprint
- [ ] Add `voidedReports/{id}` holding a fingerprint of the voided payload: `scoutId` plus `recordedAt`, or a hash of the body.
  - Do not put a bare marker in `reports/{id}`. `teamReports` would return it, it would be logged as unreadable, and it would block a legitimate resubmission.
- [ ] `saveReport` (`lib/scouting/server/store.ts:105`) reads the record in its transaction and rejects **only** a payload with the same fingerprint.
- [ ] `firestore.rules`: clients can neither read nor write `voidedReports`.

### Task B2: The correction clears the old-format copy
- [ ] In `applyCorrection` (`store.ts:248`), delete the stale `matches/{matchKey}.{team}` field with `FieldValue.delete()` in the same transaction. After that, `legacyDuplicate` (`upload-action.ts:70`) only reflects data that was never migrated.

### Task B3: Backfill skips voided reports
- [ ] `backfillLegacyReports` (`store.ts:171-185`) adds voided ids to its `have` set.

### Task B4: Make Recompute safe against concurrent uploads (#19)
- [ ] After the commit in `recomputeEvent` (`store.ts:151-161`), re-read each team's report count. Call `recomputeTeam` for any team whose count changed. This is cheaper than one transaction per team.

### Task B5: Integration tests (#30)
- [ ] Correct, then re-upload in the old format, then re-upload as an envelope, then backfill. The voided report never comes back.
- [ ] Void, then resubmit with a **different** payload. It is accepted.
- [ ] The upload server action end to end, against the emulator (`app/actions/upload-action.ts`).
- [ ] The recompute race: upload between the reads and the commit. The summary includes the new report.

---

## Batch E: Honest Match View predictions (#5, #8, U1). Size: M.

### Task E1: Bars add up to the capped total (#5)
- [ ] `alliance-bar.tsx:27-28, 113-137`: when an alliance cap binds, scale each robot's segments by `alliance.mean / robotSum`.
- [ ] In the robot table, keep uncapped values, labelled "before alliance limits".
- [ ] Test: on fixture playoff-like alliances, the sum of the bars equals the shown mean to within rounding, and the longer bar always belongs to the higher mean.

### Task E2: Empty and low-data states (#8)
- [ ] When every robot has n = 0, show an `EmptyState` instead of "Red wins 50 %" (`match-view-client.tsx:164-169`).
- [ ] When any robot has n < 4, show a "low data" note next to P(win), not only in the robot table.

### Task E3: Shrinkage for robots with little data (#8)
- [ ] `stats-analyst`: pick a mixing weight between a robot's own rows and the event pool for n < 3, tested over fixture seeds.
- [ ] Implement it in `predict.ts:80-83` with a unit test. P(win) for a 1-match robot moves toward 50 %.

### Task E4: Settle U1 (over-cap pieces counted as lost)
- [ ] `stats-analyst`: does `alliancePoints` (`predict.ts:51-58`) under-predict strong 2025 alliances? Today it subtracts the excess at the cheapest phase value, but in reality excess pieces go to a lower level.
- [ ] **Ask first:** fetch real 2025 playoff `score_breakdown` data from TBA, read-only, to compare.
- [ ] If it does under-predict: add an optional `overflowTo` on capped cells in `defineSeason`, set it for the 2025 reef, and re-test. The fixture generator uses the same function, so fixtures alone can't show this.

---

## Batch D: Cross-check and scout-accuracy statistics (#6, #7, #10). Size: M.

### Task D1: Fewer false alarms in the cross-check (#6)
- [ ] `lib/scouting/external.ts:82-102`:
  - Rank the all-match mean (or `expected.points`).
  - Flag when `gap >= max(5, ceil(N/4))`.
  - Skip teams below `LOW_DATA_N`.
  - Label the column "Scouted (expected)".
- [ ] Test on fixture truth data over 5 seeds: false-alarm rate under 10 %, and a deliberately halved team is caught in most seeds.

### Task D2: Gate TBA OPR on matches played (#7)
- [ ] Apply the `MIN_OPR_MATCHES` gate in the TBA branch of `pickRating` (`external.ts:49-58`), not only in the own-OPR branch.
- [ ] Count matches per team with a low percentile, not `Math.min` (`opr.ts:94`), so one team that left early doesn't block the event.

### Task D3: Least-squares per-scout bias (#10)
- [ ] `lib/scouting/accuracy.ts:87-97`: fit each scout's bias with `leastSquaresOpr`, using ridge ≈ 1.
- [ ] Require a minimum number of alliances per scout, not only in total (`scout-accuracy-panel.tsx:28`).
- [ ] When a scout has fewer than about 3 distinct partner sets, say they can't be separated from their partners.
- [ ] Update the panel's wording.
- [ ] Test: one biased scout among accurate ones. The accurate scouts' biases are within ±2, and the biased scout's is within ±2 of the truth.

### Task D4: Replace the weak tests
- [ ] The gap-flag test in `tests/unit/scouting-opr.test.ts:70` can't fail; replace it.
- [ ] The "prefers EPA" test must actually pass EPA data.

---

## Batch F: Robust pages and navigation (#12, #16, #17, #18). Size: M.

### Task F1: Team page switches team instantly (#12, a regression)
- [ ] Keep the selected team in client state. Sync the URL with `window.history.replaceState`, which Next 16 integrates with `useSearchParams`; read the Next docs first (`04-linking-and-navigating.md`).
- [ ] Read the team from `useSearchParams`. The page already holds every summary, so there is no server round trip.

### Task F2: Match View shows a pending state (#12)
- [ ] Wrap match and robot changes in `useTransition`. Show the newly selected value optimistically, with a pending style.
- [ ] Add `app/(app)/pre-match-dashboard/loading.tsx`.

### Task F3: Normalise query params (#17)
- [ ] In all four pages, treat `string | string[]` as its first value. Type `searchParams` as the Next 16 docs show (`page.md`).
- [ ] Test: `?red=1&red=2` renders instead of throwing.

### Task F4: Validate the event and add an error boundary (#18)
- [ ] Validate `?event=` against `EVENT_RE` before any read.
- [ ] Add `app/(app)/error.tsx`, so a read error keeps the nav and offers "Try again".
- [ ] Check that it works alongside `SignedOutPage` from Batch A.

### Task F5: Be honest about an unknown team (#16)
- [ ] Include the scheduled teams in the team list (`team-page-client.tsx:42-46`, `pre-match-dashboard/page.tsx:73`).
- [ ] If `?team=` has no data, say "No data for team X yet" instead of showing another team.
- [ ] Give the picker a placeholder option.

---

## Batch H: Colours and chart legibility (#13, #24, #25). Size: S.

### Task H1: Readable text on sequential cells in both themes (#13)
- [ ] Add a text-colour token for each `--seq-*` step, in light and dark (`app/globals.css:99-102`).
- [ ] Use those tokens in `coverage-matrix.tsx:72-82` and `start-zone-map.tsx`.
- [ ] Fix the "Darker = more" caption for dark mode.
- [ ] Check every pair reaches 4.5:1 or more, using the dataviz validator.

### Task H2: Auto colour distinct from alliance blue (#24)
- [ ] Move `--phase-auto` away from both alliance hues (`globals.css:44, 53`).
- [ ] Validate it for colour-blind separation from the other phase colours.

### Task H3: Headroom for the tallest label (#25)
- [ ] `per-match-chart.tsx:78`: reserve about 16 px above the tallest bar, so its value label isn't clipped.

---

## Batch G: Kickoff readiness (#11, #9, #14, #29). Size: L. Deadline: before the first 2027 event.

### Task G1: The old form doesn't drop a new season's scoring (#11)
- [ ] `lib/scouting/legacy.ts:36-47`: for a year with no `LEGACY_CELLS` entry, map `auto[cell.id]` and `teleop[cell.id]` by cell id, and endgame tiers by id.
- [ ] Test with a placeholder 2027 season and an old-format payload: the derived points equal the true value.

### Task G2: Recompute can reconvert old-format reports (#11)
- [ ] Add a "Reconvert old-format reports" option to `recomputeEvent`. It re-runs `fromLegacyPayload` on reports with `source === 'legacy'` from `body.extra.legacy`, and never touches `source: 'correction'`.
- [ ] Put the option behind the admin "Recompute" control, with an explanation.
- [ ] Add the step to "Adding a season" in `components/scouting/README.md`.

### Task G3: Pit claims read the real pit form (#9)
- [ ] Add an optional `read: (caps) => unknown` (or a dotted `path`) to each pit capability in `defineSeason`.
- [ ] Fix 2026: `collection.chute`, `climbing.maxLevel` (compared with L2 or L3) and `climbing.autoClimb`.
- [ ] Drop the 2025 ids that the 2025 pit form doesn't collect.
- [ ] Standings filter (`standings-client.tsx:50-54`): treat a missing claim as "unknown", not "No".
- [ ] Test: `pitClaims` run on each year's pit-schema defaults returns every capability.

### Task G4: Plug-ins can add points, and the form can collect plug-in input (#14)
- [ ] `derive.ts:34-53, 92-94`: let `deriveRow` return a per-phase points addition, applied before the total is summed.
- [ ] Add a `steps` or `extraFields` slot to `GeneratedMatchForm`, so it stops always sending `extra: {}` (`generated-match-form.tsx:90`).
- [ ] Test with a plug-in that awards state-dependent points.

### Task G5: `defineSeason` rejects options that do nothing yet (#29)
- [ ] Throw for `subPeriods`, `endgame.scoredInAuto` and `field.image` until they are implemented. Note in `types.ts` that phases are fixed.
- [ ] Document this in the README.

---

## Batch I: Form inputs, before the parent plan's Task 15 switch-over (#15, #27, #28). Size: M.

### Task I1: BurstTimer never loses a burst (#15)
- [ ] `burst-timer.tsx:45-48`: queue bursts that have no estimate yet, or save them with `estimate: null` and a "needs estimate" chip.
- [ ] Keep the elapsed time in state. That is cheap insurance against the refuted React Compiler issue, 4-M15.

### Task I2: Undo for large steps (#27)
- [ ] `inputs/counters.tsx:69-91`: add an "Undo last" button to `EstimateCounter` for +5 and +10.

### Task I3: Form drafts (#28)
- [ ] Give `GeneratedMatchForm` `draft` and `onDraftChange` props, so the page can save and restore a draft the way offline PR C does for the current form.

---

## Close-out
- [ ] Re-run the live tablet review, which never reported: `ui-qa-tester` at 1180×820 and 820×1180, plus the Android emulator pass.
- [ ] Triage the unverified minor findings and nits in `agent-output/qa/2026-12-17-1150/` (reports 1–4 and 6). Add any worth doing to this plan, or note them as won't-fix.
- [ ] Update `scripts/ui-qa/lib/flows.mjs` for the new pages (Team, Match View, Standings, Schedule).
- [ ] Run `graphify update .` so the graph includes `lib/scouting` and `components/scouting`.
- [ ] Run a fresh `qa-review` round on the fixes.
- [ ] Tick the matching items in the parent plan. **Ask first** about commits and PRs (one per batch, or grouped).
