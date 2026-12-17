> Copied from the QA run of 2026-12-17 (qa-review: 6 reviewer slices, then finding-verifier). The `verify-*` scripts and screenshots it mentions were in a temporary folder and are not kept. Fix plan: `docs/superpowers/plans/2026-12-17-season-core-qa-fixes.md`.

# 7. Verified findings: merged and re-graded

- **Change under review:** the season-core worktree, branch `feat/season-core`, uncommitted against `origin/main` (5a79bc5).
- **Reports included:**
  - 1-logic, 2-server-security, 3-pages, 4-components and 6-spec-tests.
  - **4-components was not there when I started.** It appeared during the run and is fully included.
  - **5-ui-live was not there at the start or at the finish**, so none of its findings are included.
- **Scope:** every critical and major finding in those reports. Minor findings are included only where they duplicate one of these.
- **Method:**
  - I re-ran everything with my own scripts. They are in this folder with a `verify-` prefix.
  - Emulator writes went only to my own project, `demo-verify-<timestamp>`.
  - The dev servers were used read-only and signed out.
  - No files in either repo were changed, and no git command changed any state.

**Counts.** The reports raised 34 critical or major findings. Merging duplicates leaves 32.

| Verdict | Count |
|---|---|
| Confirmed | 23 |
| Partly confirmed | 8 |
| Refuted | 1 |
| Unclear | 0 |

I also raise one new observation of my own, which is unclear (see U1).

**Re-graded severity:**

| Severity | Count |
|---|---|
| Critical | 2 |
| Major | 13 |
| Minor | 16 |
| Not a defect | 1 |

**Severity scale used here:**
- **Critical:** a security or data exposure, data loss or corruption, wrong numbers a strategist would act on, or a crash of a main page in normal use.
- **Major:** a real defect that misleads or breaks a flow, but with mitigation or limited reach. This includes a latent critical: correct-looking code that loses data as soon as it is wired up.
- **Minor:** a consistency or cosmetic defect, an edge case that needs a hand-made URL, or test or documentation debt.

---

## 1. Ranked table

**How to read the columns:**
- **New / pre?** says whether this change introduced the problem or it was already on main.
- **Sources** uses report number and finding id. For example, 2-C2 is finding C2 in report 2, and 6 §3 is section 3 of report 6.
- **Verdict:** C = Confirmed, P = Partly confirmed.

| # | Severity | Verdict | Title | `file:line` | New / pre? | Sources | Recommended fix |
|---|---|---|---|---|---|---|---|
| 1 | **Critical** | C | Server-rendered dashboards send all scouting data to signed-out visitors | `app/(app)/team-viewer/page.tsx:22`, `standings/page.tsx:23`, `pre-match-dashboard/page.tsx:28`, `lib/scouting/server/read.ts:22-89` | Pre-existing pattern, widened. Match View exposure is new. | 2-C2, 3-C1, 6 §3 | Per-page `requireMember()` (verified ID token) before any read. Not a layout-only check. Also gate the layout's scout roster. |
| 2 | **Critical** | C | "Expected points" tile shows the rank and n of a different stat | `app/(app)/team-viewer/team-page-client.tsx:131-137`, `components/scouting/displays/stat-tiles.tsx:44-45` | New | 4-M4, 6-P-12 | Rank `expected.points` with `rankTeams`, and set n = reports. |
| 3 | Major (latent critical) | P | Corrections are not durable: backfill (and envelope re-uploads) bring a moved or voided report back | `lib/scouting/server/store.ts:248`, `:105`, `:171-185` | New | 2-C1 | Record voided ids with a payload fingerprint. Clear the old-format match field in the same transaction. Backfill skips voided ids. |
| 4 | Major (latent) | C | After a void, the scout's resubmission is rejected as a duplicate and the tablet throws it away | `app/actions/upload-action.ts:70`, `store.ts:105` | New | 2-M1 | Same change as #3. The fingerprint lets a *different* payload through. |
| 5 | Major | P | AllianceBar bar lengths ignore alliance caps, so the longer bar is often the predicted loser in strong-alliance matches | `components/scouting/displays/alliance-bar.tsx:27-28, 113-137`, `lib/scouting/predict.ts:110-117` | New | 4-C1, 1-m7 | Scale each robot's segments by `mean / robotSum`. Keep uncapped numbers in the table, labelled "before alliance limits". |
| 6 | Major | C | Cross-check flags 21–37 % of teams when scouting is perfect | `lib/scouting/external.ts:82-102` | New | 1-M1, 4-M6 | Rank the all-match mean (or `expected.points`). Flag when the gap is at least `max(5, ceil(N/4))`. Skip low-data teams. |
| 7 | Major | C | TBA OPR is used with no matches-played gate: 60 % of teams flagged after 3 matches each | `lib/scouting/external.ts:49-58` | New | 1-M2 | Apply the `MIN_OPR_MATCHES` gate to the TBA branch too, using a robust per-team count. |
| 8 | Major | C | Match View prediction is confident with no data, or with only 1–2 matches per robot | `alliance-bar.tsx:34-43, 95`, `predict.ts:80-83`, `match-view-client.tsx:164-169` | New | 4-M7, 3-m6 | Show an empty state when every n = 0. Add a low-data warning next to P(win) when any n < 4. Shrink low-n robots toward the event pool. |
| 9 | Major | C | Pit claims and the Standings "Pit claims" filter don't read the real pit-form shape (2026: 0 of 4 work) | `lib/scouting/pit.ts:39-41`, `lib/games/2026/season.ts:88-95`, `standings-client.tsx:50-54` | New | 6-P-1 | Add a per-capability reader (a function or a dotted path) in the season file. Test it against the pit schema. |
| 10 | Major | C | Per-scout accuracy blames accurate scouts, shown by name, for their partners' errors | `lib/scouting/accuracy.ts:87-97`, `scout-accuracy-panel.tsx:28` | New | 1-M3 | Least-squares per-scout bias using `leastSquaresOpr` with ridge ≈ 1. Apply the minimum alliance count per scout. |
| 11 | Major | C | Kickoff consequence of the known `/match-scout` gap: the old-form adapter drops all 2027 scoring, and Recompute can't recover it | `lib/scouting/legacy.ts:36-47`, `store.ts:184` | New (not acknowledged in the plan) | 6-P-3 | A generic id-based fallback mapping, plus "reconvert `source:'legacy'` reports" in Recompute. Document it in the README. |
| 12 | Major | C | Team and match pickers snap back with no pending feedback (a regression from main) | `components/scouting/page-parts.tsx:33-42`, `match-view-client.tsx:64-71` | New (regression) | 3-M4 | Team page: client state plus `history.replaceState`. Match View: `useTransition` with a pending state, plus `loading.tsx`. |
| 13 | Major | C | Dark mode: white text on the lightest sequential cells (1.51:1), and "Darker = more" is wrong | `coverage-matrix.tsx:73, 81-82, 104`, `start-zone-map.tsx`, `app/globals.css:99-102` | New | 4-M9 | A text-colour token per ramp step. Reword the caption. |
| 14 | Major | P | The plug-in can't change points, and the generated form has no custom step or `extra` input | `lib/scouting/derive.ts:34-53, 92-94`, `components/scouting/form/generated-match-form.tsx:90` | New (spec gap) | 6-S-1 | Let the plug-in return per-phase points before totals are summed. Add a custom-step / extra-field slot to the form. |
| 15 | Major (latent) | C | BurstTimer silently discards a burst that has no estimate yet | `components/scouting/inputs/burst-timer.tsx:45-48` | New | 4-M12 | Keep pending bursts in a queue, or save them with `estimate: null`. |
| 16 | Minor | P | The Team page silently substitutes another team when `?team=` isn't in its list | `team-page-client.tsx:42-46`, `pre-match-dashboard/page.tsx:73` | New | 3-M1 | Include schedule teams in the list. Show an honest "no data for X" state. Give the picker a placeholder option. |
| 17 | Minor | C | Match View throws on repeated `red` or `blue` params | `pre-match-dashboard/page.tsx:18-21` | New | 3-M2 | Normalize `string \| string[]` in all four pages. |
| 18 | Minor | P | No error boundary: a bad event key or a read error replaces the whole app shell | the three `page.tsx` files; there is no `error.tsx` | Regression (main caught read errors) | 3-M3 | Check against `EVENT_RE`. Add `app/(app)/error.tsx`. |
| 19 | Minor | C | `recomputeEvent` race: an upload during Recompute is dropped from the summary | `store.ts:151-161` | New | 2-M2, 6-P-13 | Recompute team by team in transactions, or re-check before the write. |
| 20 | Minor | C | DistributionStrip draws its dots from a different sample than its median, band and n | `distribution-strip.tsx:41` | New | 4-M1 | Use `sampleRows`. Draw failed matches as hollow dots. |
| 21 | Minor | C | CoverageMatrix averages every played row, so its numbers differ from the table and radar | `lib/scouting/coverage.ts:17-21` | New | 4-M2, 1-m4 | Use `sampleRows(summary.rows, metric)`. |
| 22 | Minor | P | CoverageMatrix shading is per column, and the caption doesn't say so | `coverage-matrix.tsx:35-37, 104` | New | 4-M3 | Caption: "shade compares with the best robot at this cell". |
| 23 | Minor | C | `spreadDetail` ignores direction (on the fouls tile) and small n | `stat-tiles.tsx:72-77` | New | 4-M5 | Swap the labels for `direction:'lower'`. Hide below n = 4. |
| 24 | Minor | C | Phase "Auto" blue and alliance blue are 1.20:1 apart | `app/globals.css:44, 53` | New | 4-M8 | Phase colours away from both alliance hues. |
| 25 | Minor | C | PerMatchChart clips the value label on its tallest bar | `per-match-chart.tsx:78` | New | 4-M10 | Reserve about 16 px above the bars. |
| 26 | Minor | C | TeamMetricTable hides n exactly when it differs from the visible "Matches" | `team-metric-table.tsx:166, 179-181` | New | 4-M11 | Compare n with `reports`. |
| 27 | Minor | P | EstimateCounter has no undo for +5 or +10 (the form isn't used yet) | `components/scouting/inputs/counters.tsx:69-91` | New | 4-M13 | An "Undo last" button, before Task 15. |
| 28 | Minor | P | GeneratedMatchForm has no draft or restore API (the form isn't used yet) | `generated-match-form.tsx:13-50` | New | 4-M14 | `draft`/`onDraftChange` props, in Task 15. |
| 29 | Minor | C | Season options that have no effect: `subPeriods`, `endgame.scoredInAuto`, `field.image`; phases are fixed | `lib/scouting/types.ts:9, 52, 233, 247` | New | 6-G-1 | `defineSeason` rejects these options until they are implemented, and the README says so. |
| 30 | Minor | C | The upload server action is untested | `app/actions/upload-action.ts` | New | 6 §5a | Integration test of the action, as part of batch B. |
| 31 | Minor | C | The Statbotics gate, admin checks and rules are untested (the gate itself is correct) | `lib/scouting/server/external.ts:43`, `app/actions/scouting-admin.ts:10-20`, `firestore.rules` | New | 6 §5a | Unit tests plus emulator rules tests, in batches A and B. |
| — | Not a defect | Refuted | BurstTimer would freeze under the React Compiler | `burst-timer.tsx:34-40, 74` | — | 4-M15 | Not applicable: the compiler is off. Worth fixing if it is ever enabled. |

---

## 2. Findings in detail

### #1 · Critical · Confirmed: dashboards serve scouting data to signed-out visitors

**Evidence.** These anonymous requests (no cookies) went to the worktree server. The saved responses are `verify-anon-*.html`.

```
curl -s -o verify-anon-team-viewer.html -w "%{http_code} %{size_download}" "http://127.0.0.1:3001/team-viewer?event=2026seasoncore"
```

| Page | Status | Bytes | `pFunctional` | `scoutId` | `"notes"` | Residual `scouts:[` |
|---|---|---|---|---|---|---|
| team-viewer | 200 | 535,700 | 30 | 262 (8 distinct ids) | 30 | — |
| standings | 200 | 526,729 | 30 | 262 | 30 | 68 |
| pre-match-dashboard | 200 | 148,672 | 6 | 53 | — | — |

- The per-match note text ("Dropped pieces a few times") appears 26 times.
- `/schedule` signed out also carries the layout's `initialScouts` roster, with students' names (contents redacted here). That comes from `app/(app)/layout.tsx:31-42, 58`, unchanged from main.

**New or pre-existing.**
- Main (:3000) `team-viewer?event=2026wasam`, signed out, already carries `analytics` ×26, `capabilities` ×17 and `notes` ×43. `git show origin/main:app/(app)/team-viewer/page.tsx` reads the `teams` docs with the Admin SDK and has no auth check.
- Main's Match View was a `"use client"` page using the client SDK, so Firestore rules protected it. **The Match View exposure is therefore new.**
- This change also adds per-match rows, scout ids, the schedule with score breakdowns, external ratings and residual scout ids.
- There is no `proxy.ts`. `AuthGuard` (`app/layout.tsx:73`) runs on the client only.

**The fix.**
- **Recommended:** report 3's per-page check. Add a `requireMember()` that returns the decoded token or null. Reuse the header-then-cookie logic from `lib/firebase/server-auth.ts:14-33`, but don't throw. Call it at the top of each server page before any `getEventSummaries`, `getSchedule` and similar calls, and render a sign-in `EmptyState` when there is no user.
  - It must sit **outside** the `unstable_cache` functions, because `cookies()` can't be called inside a cache.
- **Not sound:** report 2's option of doing it "in the layout". The Next 16 auth guide (`node_modules/next/dist/docs/01-app/02-guides/authentication.md:1348-1356`) warns that layouts don't re-run on navigation and don't stop the page's own data fetch.
- **Optional only:** a `proxy.ts`, which the same guide calls "optimistic".
- **Also gate** the layout's scout roster.
- **What this breaks:**
  - The cookie holds a raw ID token that expires after 1 hour (`hooks/use-auth.tsx:40`). A tablet that wakes from sleep will get a signed-out render until the client refreshes the token.
  - Mitigate this with a `router.refresh()` when `onIdTokenChanged` rewrites the cookie, or move to Firebase session cookies (Admin `createSessionCookie`).
  - The service worker (`app/sw.ts:60-67`) is network-first, so a signed-out page it has cached is replaced on the next online load.
- **Size:** M.

### #2 · Critical · Confirmed: the "Expected points" tile's rank and n belong to a different stat

**Evidence.**
- `team-page-client.tsx:131-137` passes `value={summary.expected.points}` (P(worked) × mean) together with `rank={ranks.points?.[selected]}` and `stats={summary.metrics.points}`.
- `StatWithRank` (`stat-tiles.tsx:44-45`) then shows `n = stats.n`, which is the functional count.
- `verify-components.ts` used 20 seeds per season, 30 teams, 10 matches each and 85 % coverage. It compared the rank the tile shows with the rank of the value the tile shows:

| Season | Off by ≥ 3 places | Off by ≥ 5 places | Worst |
|---|---|---|---|
| 2025 | 156/600 (26 %) | 34/600 | 14 places |
| 2026 | 162/600 (27 %) | 36/600 | 14 places |

**Why it is critical.**
- This is the headline tile of the Team page, and the rank is wrong for the number printed next to it.
- It is worst for unreliable robots, which is exactly when a strategist needs it to be right.
- The binding decision says ranks are kept *and fixed*.

**The fix.** `rankTeams(summaries.map(s => ({ team: s.team, value: s.expected.points ?? null })), 'higher', { digits: 1 })`, with n = `reports`.
- This is S-sized and breaks nothing.
- A registry metric would be awkward, because expected = pFunctional × the functional mean, which is not a per-row mean.

### #3 · Major (latent critical) · Partly confirmed: a moved or voided report comes back

**Evidence.** `verify-store.ts` ran on the emulator in project `demo-verify-1797537762357`, using `saveReport` with the same hooks as `upload-action.ts:67-82`:

```
C1a after move: qm1_222 false qm1_333 true | 222 summary false
C1a recompute+backfill {"reports":2,"teams":2,"removed":0,"backfilled":1} | qm1_222 back? true | 222 reports 1 | 333 reports 1
C1b legacy re-upload after move -> duplicate? true | qm2_444 back? false
C1c envelope re-upload after move -> duplicate? false | qm3_111 back? true | qm3_666 true
```

**What that shows.**
- **Confirmed:** after a move, Recompute with "Include old-format reports" brings the original back. The same robot-match then counts for both teams. The cause is `store.ts:248` (a delete with no tombstone) together with `:184`.
- **Refuted in part:** the report said "any re-upload" brings it back. A re-upload in the *old format*, which is what every tablet and QR code sends today, is stopped by `legacyDuplicate`, because the stale match field is still there (C1b).
- Only a new-format envelope re-upload brings it back (C1c), and none happen until Task 15.
- **Latent:** nothing in `app/` or `components/` calls `correctReportAction`, so this is reachable only by calling the server action by hand.
- Severity is therefore Major (latent critical). It must be fixed before any correction UI ships.

**The fix.** Both reports' fixes are partly right; combine them.
- A bare tombstone in `reports/{id}` has two problems:
  - It would be returned by the `teamReports` query, and `parseStoredReports` would log it as "unreadable" on every derive.
  - It would also block the legitimate resubmission in #4.
- **Recommended:** keep a `voidedReports/{id}` doc holding a fingerprint of the voided payload (`scoutId` + `recordedAt`, or a hash). Then:
  - `saveReport` reads it in its transaction and rejects only a payload with the same fingerprint.
  - `backfillLegacyReports` adds voided ids to `have`.
  - `applyCorrection` deletes the stale `matches/{key}.{team}` field with `FieldValue.delete()` in the same transaction.
- Add an integration test that does correct → re-upload → backfill.
- **Size:** M (together with #4 and #19).

### #4 · Major (latent) · Confirmed: a resubmission after a void is dropped

**Evidence.**
- `verify-store.ts` printed `M1 resubmit after void -> duplicate? true | qm4_111 exists? false`.
- The client throws the resubmission away:
  - `match-scout-form.tsx:165-170` shows "already submitted" and resets the form.
  - `saved-qr-codes.tsx:58-63` removes the saved QR code from local storage.
- Main had the same check, "the match field exists means duplicate", but no way to void, so the void path is new.

**The fix.** The same change as #3. Deleting the legacy field during the correction makes `legacyDuplicate` reflect only data that was never migrated. The fingerprint lets a new payload through.

### #5 · Major · Partly confirmed: AllianceBar bars contradict the capped totals

**Evidence.**
- `alliance-bar.tsx:27-28` and `:129` size each robot by its uncapped `r.total`.
- The bold total, the range and P(win) use the capped bootstrap (`predict.ts:46-60` versus `:110-117`).
- `verify-components.ts` (scheduled qualification matches, 5 seeds):

| Season | Median gap, bar sum vs capped mean | p90 | Max | Longer bar is the predicted loser |
|---|---|---|---|---|
| 2025 | 1.5 % | 6.6 % | 22 % | 4/250 matches |
| 2026 | 0.2 % | — | — | 3/250 matches |

- `verify-playoff-bars.ts` used playoff-like alliances (the top 12 teams by expected points, 40 seeds of 2025): median gap 5.7 %, p90 11.2 %, and **the longer bar is the predicted loser in 57 of 240 matchups (24 %)**.

**Why the grade differs.**
- The report's 60-vs-90 example is extreme, and the printed totals, P(win) and the "Alliance limits take about N pts" note are all correct. So it is not critical.
- But it is more frequent than the reports suggest, exactly where caps bind (strong alliances, playoffs). So it is Major, not the minor that report 1 gave it.

**The fix.** Scale each robot's segments by `alliance.mean / robotSum` when the cap binds. Keep uncapped per-robot values in the table, labelled "before alliance limits". This is S-sized. Also see U1.

### #6 · Major · Confirmed: cross-check false alarms

**Evidence.** `verify-logic.ts` used fixture *truth* reports, which are perfect scouting, scored against our own OPR, over 20 seeds:

| Season | 30 teams × 12 matches | 30 × 8 | 40 × 12 |
|---|---|---|---|
| 2025 | 25 % flagged | 32 % | 37 % |
| 2026 | 21 % flagged | 35 % | 35 % |

The flag rule is `|gap| >= 5` at `external.ts:102`, applied to `headlineValue(points)`, which is the mean when functional (`:88`).

**Checking the fix** (`verify-m1-fix.ts`: 20 seeds, 30 × 12, one team's scoring halved as a real error):

| Rule | 2025 false alarms | 2025 caught | 2026 false alarms | 2026 caught |
|---|---|---|---|---|
| Current | 28 % | 12/14 | 23 % | 12/17 |
| All-match mean, gap ≥ 5 | 24 % | 12/15 | 19 % | 11/16 |
| Functional mean, gap ≥ max(5, N/4) | 13 % | 11/17 | 7 % | 10/20 |
| **All-match mean, gap ≥ max(5, N/4)** | **9 %** | **14/19** | **4 %** | **9/19** |

**Assessment.**
- Report 1's combined fix (which subsumes 4-M6's "use expected") is sound.
- The size-scaled threshold is the larger lever. The functional-versus-all-match mismatch is secondary.
- Also skip teams with fewer than `LOW_DATA_N` reports, and label the column "Scouted (expected)".

### #7 · Major · Confirmed: TBA OPR has no early-event gate

**Evidence.** `verify-logic.ts` stood in TBA OPR with our own fouls-included OPR (2026, 30 teams, 10 seeds, perfect scouting):

| After | Matches per team | `pickRating` returns | Own gate | Teams flagged |
|---|---|---|---|---|
| Q15 | 3 | `tba-opr` | would block | 179/300 (60 %) |
| Q30 | 6 | `tba-opr` | would block | 105/300 (35 %) |
| Q60 | 12 | `tba-opr` | — | 68/300 (23 %) |

The `MIN_OPR_MATCHES` gate exists only on the own-OPR branch (`external.ts:59`).

**The fix.**
- Pass `own` into the TBA branch and require at least 8 matches per team. This is sound.
- Use a low percentile of per-team counts, not `Math.min` (`opr.ts:94`), so one team that leaves early doesn't block the event.
- **What it breaks:** nothing. The cross-check just appears later, with the existing "No outside rating yet" message.

### #8 · Major · Confirmed: overconfident prediction with little data

**Evidence (code).**
- `predict.ts:80-83`: a robot with no rows draws from the event pool. A robot with 1 row always draws that same row, so it adds no spread.
- `match-view-client.tsx:164-169` renders `AllianceBar` whenever both alliances have teams.
- So with no summaries it shows "Red wins 50 %", "0 pts" and "2,000 simulated matches". With n = 1–2 per robot it shows a confident P(win) and a narrow range.
- Low-data badges appear only in the per-robot table (`alliance-bar.tsx:95`).

**The fix.**
- Render an `EmptyState` when every robot has n = 0 (S).
- Put "low data" next to P(win) when any n < 4 (S).
- For n < 3, mix the robot's draws with the event pool (shrinkage). This changes predictions, so it needs a test (M).

### #9 · Major · Confirmed: pit claims don't read real pit data

**Evidence.**
- `pit.ts:39-41` reads `capabilities[c.id]` at the top level only.
- The real 2026 capabilities in the emulator payload have these top-level keys: `['autoDescription','notes','movement','shooting','collection','climbing']`. I took them from the signed-out `team-viewer?event=2026wasam` response; none of `climbL2`, `climbL3`, `autoClimb` or `chute` is a top-level key.
- The form schema `lib/games/2026/pit-scout/schema.ts` nests them as `collection.chute`, `climbing.maxLevel` and `climbing.autoClimb`.
- For 2025, `floorCoral` and `algaeNet` don't exist in `lib/games/2025/pit-scout/schema.ts`.
- The Standings filter (`standings-client.tsx:54`) treats a missing claim as "No", so **choosing "Climbs to level 3" leaves zero teams**. That is a wrong answer, not just an empty panel.

**The fix.**
- Add an optional `read: (caps) => unknown` (or a `path`) to each pit capability in the season file. For example, `read: c => c.climbing?.maxLevel` compared against L2 or L3.
- Drop the 2025 ids that the form lacks.
- Add a test that runs `pitClaims` on the pit schema's parsed defaults.
- **Size:** S–M.

### #10 · Major · Confirmed: per-scout accuracy blames scouts for their partners

**Evidence.** `verify-logic.ts` used 2026, 30 teams, 8 synthetic scouts. Only scout-04 adds 20 fuel to every report.

| Scout | `scoutAccuracy` bias | Least-squares bias (ridge 1) |
|---|---|---|
| scout-04 (biased) | +17.3 | +17.3 |
| scout-03 (accurate) | +11.3 | +0.3 |
| scout-05 (accurate) | +10.3 | −0.3 |
| scout-02 (accurate) | +4.8 | −0.4 |
| scout-06 (accurate) | +4.1 | −0.7 |

- `scoutAccuracy` copies each alliance residual to every scout on it (`accuracy.ts:87-97`).
- Standings shows roster names next to these numbers (`standings-client.tsx:69, 130`).
- The heading says "shared with the alliance's other two scouts", but the table is sorted by |bias| and coloured, so accurate partners rank near the top.

**The fix.**
- Report 1's least-squares fix is sound and reuses `leastSquaresOpr`. I measured it above.
- Add a per-scout minimum alliance count; today the panel gates only on the total (`scout-accuracy-panel.tsx:28`).
- **Caveat:** scouts who always share an alliance remain inseparable. Say so when a scout has fewer than about 3 distinct partner sets.

### #11 · Major · Confirmed: on kickoff day, the old-form adapter drops all 2027 scoring

**Evidence.**
- `verify-kickoff.ts` used a filled-in 2027 season with one cell, plus an old-form payload that uses the cell id as its field name:

```
cells carried: {} | extra.legacy kept: {"legacy":{"auto":{"sample":2,...
derived points mean: 0 (true value would be 2*6 + 7*3 = 33, ...)
```

- `LEGACY_CELLS` and `LEGACY_ENDGAME` (`legacy.ts:36-47`) know only 2025 and 2026.
- Backfill skips ids that already have a report (`store.ts:184`). After someone fixes `legacy.ts`, neither "Recompute" nor "Include old-format reports" re-converts the zero-scored reports already stored.
- The raw values survive in `body.extra.legacy` and on the match doc, so the data isn't lost, but no code path re-reads them.
- Plan line 82 says the placeholder exists "so the year is registered and the form still works on kickoff day". The plan doesn't acknowledge that the dashboards would show 0 points.
- This is a valid consequence finding under the stated rules. It goes away if Task 15 lands before the first 2027 event.

**The fix.**
- For years without a `LEGACY_CELLS` entry, map `auto[cell.id]` and `teleop[cell.id]` by cell id, and endgame tiers by id.
- Add a "reconvert old-format reports" step to `recomputeEvent`. It re-runs `fromLegacyPayload` on `source === 'legacy'` reports from `extra.legacy`, and must never touch `source: 'correction'`.
- Add the step to the README's "Adding a season".
- **Size:** M.

### #12 · Major · Confirmed: pickers snap back with no pending state (a regression)

**Evidence (code).**
- `NativePicker` is controlled by server props (`page-parts.tsx:61`; `team-page-client.tsx:101-103`).
- `useSetParam` and `go` call `router.replace`, which re-renders a dynamic page. There is no `loading.tsx`, and the page's `<Suspense>` sits below the awaits, so its fallback never shows.
- Next 16 docs, `04-linking-and-navigating.md:169-171`: "the client must wait for the server response … impression that the app is not responding."
- Main's `team-viewer-client.tsx:56-62` called `setSelectedTeam(val)` before `router.replace`, so the old page responded instantly. This is a regression.
- Every team switch re-downloads the whole event: `curl -H "RSC: 1"` returned 456,606 bytes (43,620 gzipped) for 30 teams.

**The fix.**
- **Team page:** keep the selected team in client state and sync the URL with `window.history.replaceState`. Next 16 integrates this with `useSearchParams` (`04-linking-and-navigating.md:343-345`), and the page already holds every summary. Read the team from `useSearchParams`, not from the server prop.
- **Match View:** this one genuinely needs the server. Use `useTransition`, show an optimistic selected value and a pending style, and add `loading.tsx`.
- **Size:** M.

### #13 · Major · Confirmed: dark-mode contrast in sequential cells

**Evidence.**
- In dark mode the ramp flips (`globals.css:99-102`: seq-500 `#519ced`, seq-700 `#b6d5f8`).
- `coverage-matrix.tsx:72-82` uses `text-white` from step 2 up.
- Computed contrast: white on `#b6d5f8` is **1.51:1**, and white on `#519ced` is 2.87:1.
- The theme follows the system (`components/theme-provider.tsx:24-25`).
- The highest values, which are the most important ones, are the least readable.

**The fix.** Add a foreground token per step and reword the caption. S-sized and sound.

### #14 · Major · Partly confirmed: plug-in and custom form steps

**Evidence.**
- `derive.ts:34-53` finishes `points` before the plug-in runs at `:92-94`. Plug-in output goes only to `row.plugin`.
- `GeneratedMatchForm` always sends `extra: {}` (`generated-match-form.tsx:90`) and has no step slot.
- **Partly:** plug-in values do reach custom metrics through `row.plugin`, which is what the checklist row "→ derived metrics" promises. The gap is that state-dependent scoring can't reach `points`, AllianceBar or the prediction, and the form can't collect plug-in input.
- Spec line 148 promises custom steps.

**The fix.**
- Let `deriveRow` return a per-phase `points` addition, applied before the total is summed.
- Add a `steps`/`extraFields` slot to the form, ideally in Task 15.
- **Size:** M.

### #15 · Major (latent) · Confirmed: BurstTimer discards a burst with no estimate

**Evidence.**
- `burst-timer.tsx:45-48`: tapping start runs `setPending(null)`.
- No season uses `input: 'burst'` (2025 is exact, 2026 is estimate), and the form isn't wired to a page. It is latent until a 2027 season picks bursts.

**The fix.** Queue pending bursts, or save them with `estimate: null` and a "needs estimate" chip. S-sized.

### Minor findings (re-graded down, or minor as claimed)

- **#16 · Partly confirmed: silent team substitution.**
  - Confirmed in code (`team-page-client.tsx:46`).
  - In the emulator, `2025wasam` has 2 `teams` docs (948, 3268) and no summaries, so `?team=1983` would render 948.
  - The TBA import writes a `teams` doc for every registered team (`add-event.ts:96-98`). In production the trigger is therefore a carried-over or hand-edited `team` param, and the header shows the team actually displayed.
  - The fix as written is sound.
- **#17 · Confirmed: repeated params crash Match View.**
  - `curl 'http://127.0.0.1:3001/pre-match-dashboard?event=2026seasoncore&red=1&red=2'` returns `E{"digest":"4263821005","name":"TypeError","message":"(v ?? \"\").split…`. `blue=1,2,3&blue=4` does the same.
  - Only reachable from a hand-edited URL, because in-app navigation uses `URLSearchParams.set`. Minor.
  - Normalize with `Array.isArray(v) ? v[0] : v`, and type `searchParams` per `page.md:14`.
- **#18 · Partly confirmed: no error boundary.**
  - `?event=2025%2Fx` on all three pages gives "Value for argument documentPath…" and the page errors.
  - There is no `error.tsx` on main or in the worktree. Main's team-viewer and standings had try/catch.
  - Stale summaries don't crash anything: `predict.ts`, `coverage.ts` and `view.ts` use optional access throughout.
  - So in normal use the only trigger is a transient Firestore error. Minor.
  - The fix (`EVENT_RE` plus `app/(app)/error.tsx`) is sound.
- **#19 · Confirmed, Minor (was Major): `recomputeEvent` race.**
  - `verify-store.ts` (monkeypatched `db.batch` to upload between the read and the commit) printed `stored reports 2 | summary.reports 1 | points mean 40`, so the 90-fuel report is missing.
  - The window is the time between the reads and the commit, which is short. The summary also heals on that team's next upload. Low probability and self-healing, hence Minor.
  - The per-team transaction fix is sound but costs about 30–50 transactions. A cheaper option: after the commit, re-read the report counts and call `recomputeTeam` for any team whose count changed.
- **#20 · Confirmed: DistributionStrip sample mismatch.**
  - `distribution-strip.tsx:41` takes every row with a value. Stats use the functional sample, and `derive.ts:98` sets values to null only for no-shows.
  - The dots are real values, so this is a consistency problem, not a wrong number. Minor.
- **#21 · Confirmed: CoverageMatrix average.**
  - `coverage.ts:17-21` averages every played row, while its own comment says "over the metric's sample". It disagrees with the table for the same cell.
  - Both numbers are defensible; the inconsistency is the bug. The fix (`sampleRows`) is sound.
- **#22 · Partly confirmed: per-column shading.**
  - Per-column shading is confirmed (`coverage-matrix.tsx:35-37`). It is a defensible choice for per-cell RP thresholds, and the values are printed in every cell.
  - Only the caption is wrong. Fix the caption, and keep per-column shading.
- **#23 · Confirmed: `spreadDetail`.**
  - `stats.ts:45-46` defines `secondBest` as the second highest.
  - `foulPoints` is a tile metric with `direction: 'lower'` (`define-season.ts:293-294`), so its "2nd-best" is the second-worst.
  - It is a label inversion on one tile. Minor.
- **#24 · Confirmed: phase blue versus alliance blue.** The two blues are 1.20:1 apart in both themes (computed). The bars are labelled and edged in the alliance colour. Minor.
- **#25 · Confirmed: clipped label.**
  - Screenshot `shots-components/2025_full_land_team2804__per-match.png`: the Q27 label is cut.
  - Cause: the container is `height + 44` and the label isn't counted in it (`per-match-chart.tsx:78`, label at `:117`). Minor.
- **#26 · Confirmed: n hidden in TeamMetricTable.**
  - `team-metric-table.tsx:166` compares n with `summary.functional`, which isn't visible.
  - Standings shows the reliability column by default, so the information is nearby. Minor.
- **#27 and #28 · Partly confirmed.** Confirmed in code, but the generated form isn't used by any page (a known gap). These are API and usability gaps to close in Task 15, not current defects.
- **#29 · Confirmed: options with no effect.**
  - A grep finds no reader of `subPeriods`, `scoredInAuto` or `field.image` outside the type and `define-season.ts:348`. `PHASE_IDS` is fixed (`types.ts:9`).
  - None of them is wrong today; they are traps for a kickoff author. Rejecting them in `defineSeason` until implemented is S-sized and sound.
- **#30 and #31 · Confirmed: test gaps.**
  - `grep -rln "uploadMatchScoutData|fetchStatbotics|requireAdmin|scouting-admin|firestore.rules" tests` finds nothing. There is no `.github/workflows` on this branch.
  - The Statbotics gate itself is correct (`server/external.ts:43`), and rules were checked manually by report 2.
  - These are test debt, not defects, so Minor. Fold the tests into batches A and B.

---

## 3. Refuted and unclear

**Refuted: 4-M15, "BurstTimer freezes under the React Compiler".**
- `next.config.ts` has no `reactCompiler`, and `babel-plugin-react-compiler` is not installed in `node_modules`.
- Without the compiler, report 4's own probe shows the timer counting.
- This is not a defect in this build. The suggested fix (keep the elapsed time in state) is still cheap insurance, worth doing with #15.

**Partly refuted, inside #3:** report 2's claim that "any re-upload" brings a corrected report back. Old-format re-uploads, which is everything sent today, are blocked by the stale match field (C1b). Only new-format envelope re-uploads bring it back.

**U1 · Unclear (my own observation while checking #5): the cap model treats over-cap pieces as lost points.**
- `alliancePoints` (`predict.ts:51-58`) subtracts the excess at the cheapest phase value. For 2026's `autoTower` that is right: a third robot really scores nothing.
- For the 2025 reef, a robot that finds L4 full would score on L3 or L2 instead. Strong-alliance totals are therefore under-predicted. In report 1's top-six fixture, about 70 pts were removed where roughly 14 would be lost in reality.
- The fixture generator scores results with the same function (`fixtures.ts`, `fakeResult`), so the fixtures cannot reveal this.
- **What would settle it:** compare predicted against actual `score_breakdown` for real 2025 playoff matches. Alternatively, add an `overflowTo` field on capped cells and re-test.

---

## 4. Fix batches (suggested order)

| Order | Batch | Findings | Size | Notes |
|---|---|---|---|---|
| 1 | **A. Auth gate on server-rendered pages** | #1, plus rules and auth tests from #31 | M | Per-page `requireMember()` before reads; gate the layout roster; refresh after token rotation (or session cookies). Do this first: it is a live exposure on deployed pages. |
| 2 | **C. Team-page and table stat honesty** | #2, #20, #21, #23, #26, #22 (caption) | S–M | Mostly one-line changes in `team-page-client.tsx`, `stat-tiles.tsx`, `coverage.ts`, `distribution-strip.tsx` and `team-metric-table.tsx`. Fixes the critical wrong rank. |
| 3 | **B. Correction-flow integrity** | #3, #4, #19, plus the upload-action test (#30) | M | Voided-id record with fingerprint; clear the old-format field in the correction transaction; backfill honours voids; safer recompute. Must land before any correction UI. |
| 4 | **E. Match View prediction honesty** | #5, #8, and settle U1 | M | Cap-scaled bars; empty and low-data states; shrinkage for low n. |
| 5 | **D. Cross-check and scout-accuracy statistics** | #6, #7, #10 | M | All-match/expected ranking with an N-scaled threshold; matches gate on TBA OPR; least-squares per-scout bias. Replace the circular test (`scouting-opr.test.ts:70`). |
| 6 | **F. Page robustness and navigation** | #12, #16, #17, #18 | M | Client-side team selection; `useTransition` and `loading.tsx`; param normalization; `EVENT_RE`; `error.tsx`; honest unknown-team state. |
| 7 | **H. Colour and chart legibility** | #13, #24, #25 | S | Token changes in `globals.css`, the per-step foreground token, chart headroom. |
| 8 | **G. Kickoff readiness of the season core** | #11, #9, #14, #29 | L | Generic old-form mapping plus reconversion; pit capability readers; plug-in points and form slot; reject dead options. Deadline: before the first 2027 event (kickoff is in January). |
| 9 | **I. Form inputs before Task 15** | #15, #27, #28 (and 4-M15's state-based timer) | M | Burst queue, undo for large steps, draft API. Only matters once `/match-scout` switches to the generated form. |
