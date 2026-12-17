# Season-agnostic Core Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Work task by task, and run `npm test` (and `npx tsc --noEmit`) at the end of each one.

**Goal:** Every number on every screen comes from raw reports plus one typed season file, through one pure `derive()`. A tested component library and three core dashboards render from the 2025 and 2026 season files with no code changes, so BioCore (2027) is a season file on kickoff day, not new pages.

**Architecture:**
- **`lib/scouting/`** holds pure, season-agnostic code: types, `defineSeason()`, the report envelope (zod), `derive()`, statistics and ranks, OPR. All of it is unit-tested, with no Firebase and no React.
- **`lib/games/<year>/season.ts`** is one typed season file per year: vocabulary, scoring cells, input modes, a point table, a metric registry, ranking-point rules and a calibration map. `lib/games/seasons.ts` registers them, and `getSeason()` throws for an unknown year.
- **`lib/scouting/server/`** is the only Firestore code. It reads reports, re-derives one team's summary on upload, recomputes a whole event, and applies corrections. It is server-only and uses the Admin SDK.
- **`components/scouting/`** holds inputs and displays. They take match rows, team summaries and registry entries, and never name a game piece.
- **Dashboards** (Match View, Team page, Standings, Schedule) are assembled only from `components/scouting/`.

**Tech Stack:** Next.js 16.2.6 (App Router, Turbopack), React 19, zod 4, recharts 3, Tailwind 4 + shadcn/base-ui, firebase-admin 14, Vitest 4, tsx (dev, for seed scripts).

**Spec:** `docs/superpowers/specs/2026-12-16-season-agnostic-core-design.md`. Read it first. This plan argues from it.

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before touching routing, caching or server actions (AGENTS.md).
- **Decisions (2026-12-16), not up for change in this plan:**
  - Keep an in-event rank on every stat.
  - Keep the scout defense ratings (1–5, a written anchor per level, "not rated" kept separate).
  - No pick-list workflow, no scout-assignment tools and no super scout.
  - No import of the deployed app's 2026 data.
  - Statbotics is optional and off by default.
- **Ranks:**
  - One shared function, `rankTeams()`.
  - N = teams with data for that stat.
  - Competition ranking with ties shown as `T-`.
  - Order follows the metric's `direction`.
  - n is shown beside every rank.
  - Provisional styling below 4 matches.
- **Points are never stored.** They are always counts × the season's point table.
- **No-shows** count toward reliability and are excluded from every other sample.
- **Coexistence:** until the M3 pages replace them, the upload also keeps writing the legacy `matches/{matchKey}.{team}` field and `teams/{team}.analytics`. The legacy pages keep working throughout.
- **Offline plan:** PR C changes `match-scout-form.tsx` (QR fallback, drafts). This plan does not edit that file until Task 16. The upload action keeps its signature and also accepts the new envelope.
- **Tablet first:**
  - Touch targets ≥ 44 px (counters ≥ 64 px).
  - Value labels, not hover-only tooltips.
  - One shared scale per chart.
  - n on every aggregate.
- **Delivery:** one PR per milestone, only when the user asks. Branch `feat/season-core` (worktree `../skunkworks-scouting-season-core`).

## Review Focus
1. **Recompute is idempotent.** Deriving the same reports twice gives the same summary (apart from `derivedAt`). Pinned in Task 4.
2. **Ranks.** Teams without data are not counted in N, ties share a rank, and the fewest fouls ranks 1st. Pinned in Task 1.
3. **"Not rated" defense** never averages in as 0. Pinned in Task 4.
4. **No-shows** lower reliability, but never lower "when functional" means. Pinned in Task 4.
5. **Legacy payloads** from tablets not yet updated, and QR codes saved before the update, still upload and still derive. Pinned in Task 3 (adapter tests).
6. **Unknown year** throws. It never silently falls back to 2026. Pinned in Task 1.

---

## M1: Data foundation (PR 1)

### Task 1: Core types, `defineSeason`, registry, statistics and ranks
**Files:** create `lib/scouting/types.ts`, `lib/scouting/define-season.ts`, `lib/scouting/stats.ts`, `lib/scouting/rank.ts`, `lib/games/seasons.ts`; tests `tests/unit/scouting-stats.test.ts`, `tests/unit/scouting-rank.test.ts`, `tests/unit/seasons.test.ts`.
- [x] `Season` type with:
  - phases
  - cells (piece × target × level, the phases the cell can be scored in, input mode, `trackMisses`, `capPerAlliance`, `comparable` group)
  - endgame tiers (ordered, with points)
  - start zones (polygons in 0–1 field coordinates)
  - intake sources, support actions, failure tags, defense dimensions with five anchors each
  - foul values, metrics, ranking-point rules, calibration
  - an optional plug-in
- [x] `defineSeason()` checks ids at compile time and at runtime (no duplicate ids; points only for declared phases), and adds the **core metrics** every season gets:
  - points total, auto, teleop and endgame
  - fouls, foul points given
  - mobility rate, endgame success, functional rate
  - one rating metric per defense dimension
- [x] `stats.ts`:
  - `summarize(values)` → n, mean, median, min, max, second best, second worst, last-4 mean
  - `countLabel(k, n)`
  - `sampleLevel(n)`: `low` below 4, `provisional` for 4–7, `ok` from 8
- [x] `rank.ts`: `rankTeams(entries, direction)` → `{ rank, tied, of }` per team. It uses competition ranking, skips null values and sets `of` = the number of teams with data. `formatRank()` returns strings like `T-7th of 29`.
- [x] `getSeason(year)` throws for an unregistered year. `listSeasons()` returns every registered season.

### Task 2: 2025, 2026 and 2027 season files
**Files:** create `lib/games/2025/season.ts`, `lib/games/2026/season.ts`, `lib/games/2027/season.ts`.
- [x] **2025 Reefscape:** coral L1–L4 in auto and teleop, exact counts. Algae in processor and net. Endgame tiers none/park/shallow/deep. Points from the manual (marked `verify`). Coral levels L1–L4 marked comparable. Calibration keys mapped from TBA's 2025 breakdown.
- [x] **2026 Rebuilt:** fuel in hub, estimate mode, 1 point each (`verify`). Feeding as a support action. Defense dimensions: defend shot, steal, protect.
- [x] **2027 BioCore:** a placeholder with the core fields only, so the year is registered and the form still works on kickoff day.

### Task 3: Report envelope, season body schema, legacy adapter
**Files:** create `lib/scouting/report.ts`, `lib/scouting/legacy.ts`; test `tests/unit/scouting-report.test.ts`.
- [x] `reportSchema` (envelope + core) and `buildReportSchema(season)`, which validates the cell, phase, tier, zone, tag and dimension ids against the season.
- [x] `reportId(matchKey, team)` returns ids like `qm12_1983`.
- [x] `fromLegacyPayload(season, payload)` converts the old 2025/2026 form and QR shapes into a report:
  - The status is derived from `noShow` and the died flags.
  - Coral and fuel fields map to cells.
  - `climbStatus` maps to a tier.
  - Notes are carried over.
  - Unknown fields go to `extra`.

### Task 4: `derive()`
**Files:** create `lib/scouting/derive.ts`, `tests/unit/fixtures/generate.ts`; test `tests/unit/scouting-derive.test.ts`.
- [x] `deriveMatchRow(report, season)` gives points per phase, foul points, one value per metric (`null` = not applicable), and the plug-in hook.
- [x] `deriveTeamSummary(team, rows, season)` gives:
  - per-metric statistics over the metric's sample (`functional` / `played` / `all`)
  - reliability (status counts, failure tags, the matches it died in)
  - P(functional) and expected contribution
  - endgame per tier, attempted vs achieved
  - start-zone counts
  - defense (rated-only means, n rated, played-on, defended vs undefended output)
  - notes
  - compact rows
  - `seasonVersion`
- [x] `derive(reports, season)` → `{ matchRows, teamSummaries }`. Duplicate report ids: the last write wins.
- [x] Fixture generator: a deterministic, seeded event of N teams × M matches for any season (status mix, no-shows, ratings with "not rated").
- [x] Tests:
  - both seasons
  - no-shows excluded from "when functional"
  - "not rated" not averaged in
  - the same input gives the same output
  - ranks over summaries

### Task 5: Storage, upload, recompute, corrections
**Files:**
- Create `lib/scouting/server/store.ts`, `app/actions/scouting-admin.ts`.
- Modify `app/actions/upload-action.ts`, `firestore.rules`, `lib/revalidate-dashboards.ts`.
- [x] Upload:
  - Accept a legacy payload or an envelope.
  - Validate against `buildReportSchema(season)` on the server.
  - In one transaction, write `reports/{id}`, keep the legacy writes, and keep the duplicate check and scout-stats semantics.
  - Then re-derive that team's summary from all of its reports and write `teamSummaries/{team}`.
- [x] `recomputeEvent(eventId)` (admin) re-derives every team in batches and returns counts.
- [x] `correctReport(eventId, reportId, report, reason)` (admin):
  - Writes `corrections/{id}` with before, after, who, when and why.
  - Replaces the report (moving it if the team changed).
  - Re-derives the affected teams.
- [x] Rules: `reports`, `corrections`, `teamSummaries` and `external` can be read by signed-in clients and written only from the server.
- [x] Revalidate the `summaries-{eventId}` tag.

### Task 6: Seeding through `derive()`
**Files:** create `scripts/seed-season.ts` and the npm script `seed:season`; add the devDependency `tsx`.
- [x] Generate fixture reports for an emulator event with any season. Write the reports, run them through the same store code as the server, and write the summaries. Never write aggregates directly.

## M2: Component library (PR 2)

### Task 7: Inputs
**Files:** `components/scouting/inputs/*`
- [x] ExactCounter, EstimateCounter, BurstTimer, StatusPicker, TierPicker, ZonePicker, TagChips, RatingPicker, SeatPicker.
- [x] Each is controlled (`value` / `onChange`) and has no form-library dependency.

### Task 8: Generated match form
**Files:** `components/scouting/form/*`
- [x] Steps are generated from the season's phases: auto (mobility, start zone, cells), teleop (cells, support), endgame (tier, status, fouls, defense, note).
- [x] It emits a validated envelope.
- [x] It isn't wired into `/match-scout` yet (Task 16).

### Task 9: Displays 1–5
**Files:** `components/scouting/displays/*`
- [x] SampleSizeBadge, StatWithRank (replaces `components/ui/stat-with-rank.tsx`), TeamMetricTable, PerMatchChart, ReliabilityStrip, NotesFeed.

### Task 10: Gallery
**Files:** `app/(app)/dev/components/*`
- [x] Admin-only. It renders every input and display with 2025 and 2026 fixtures, plus empty and early-event (n = 2) states.

## M3: Match View and Team page (PR 3)

### Task 11: Read layer
**Files:** `lib/scouting/server/read.ts`
- [x] Cached getters for an event's summaries, one team's rows, the schedule and TBA results, tagged per event.

### Task 12: TBA results import
- [x] The event import also stores `result` (scores, winning alliance and `score_breakdown`) on `matches/{matchKey}`.
- [x] An admin "Refresh results" action does the same during an event. *(The existing "Refresh Matches" button runs the import, which now stores results and refreshes outside ratings.)*

### Task 13: Team page
- [x] Assembled from: header (photo, drivetrain, pit claims labelled as claims) + SampleSizeBadge, StatWithRank tiles, PerMatchChart, DistributionStrip (#7, pulled forward), ReliabilityStrip, StartZoneMap, NotesFeed.

### Task 14: Match View
- [x] Assembled from:
  - AllianceBar (#6, pulled forward; expected contribution with an interval)
  - six ReliabilityStrips
  - StartZoneMap (#8, pulled forward)
  - each robot's endgame tier and success rate
  - a "watch for" note
- [x] It opens on the next match and can be printed.

### Task 15: Schedule and form switch-over
- [x] The schedule opens at the current match and links to the Team page and Match View.
- [ ] Once offline PR C has merged, rebase onto it and switch `/match-scout` to the generated form.
- [ ] Remove the legacy analytics, viewers, radar and `generate-year`, and add a season template.

## M4: Standings and external ratings (PR 4)

### Task 16: Standings
- [x] TeamMetricTable over every registry metric, with our team highlighted and a capability filter.
- [x] CoverageMatrix as a heatmap when the season declares coverage cells.

### Task 17: External ratings
- [ ] TBA OPR, DPR and cOPR. *(OPR and DPR are fetched on import; TBA cOPR is not fetched yet. Our own cOPR from the calibration map covers it.)*
- [x] Our own OPR (least squares over imported results) and cOPR for the calibration-mapped keys.
- [x] The Statbotics adapter, off by default (env flag), which fails quietly to "unavailable".
- [x] Stored in `external/{team}` with a source and fetch time.

### Task 18: Remaining displays
- [x] ExternalCrossCheck (#9), ScoutAccuracyPanel (#10), CoverageMatrix (#11), LocationHeatmap (#12), ConstrainedRadar (#13).

### Task 19: Prediction
- [x] Per-cell caps, a bootstrap from each robot's own matches, and P(win) on the AllianceBar.
- [x] Recalibration against real alliance scores after 15 matches with results.
