# Scouting component library

Season-agnostic inputs and displays. Every component renders from **any** season file with no code changes; the 2025 (countable, per-level) and 2026 (bulk, estimated) seasons are the two opposite test cases, and the 2027 placeholder is the "nothing declared yet" case.

- Gallery: `/dev/components?season=2025&state=full` (admin only). States: `full`, `early` (n = 2), `empty`.
- Smoke test: `tests/unit/components-render.test.tsx` renders every component × season × state.
- Spec: `docs/superpowers/specs/2026-12-16-season-agnostic-core-design.md`.

## Rules

1. **Nothing names a game piece.** Components read cells, metrics, tiers, zones and tags from the `Season`; labels come from the season file.
2. **Data in = match rows and team summaries** (from `derive()` in `lib/scouting/derive.ts`), plus the season. Never read raw reports or `teams/{team}.analytics`.
3. **Pages pass the year, not the season.** A `Season` holds formula functions, which can't cross from a server component to a client component. Server pages pass `year` plus plain summaries/rows; client components call `getSeason(year)`.
4. **Tablet first.** Touch targets ≥ 44 px (counters ≥ 64 px). Use container-adaptive grids (`repeat(auto-fit, minmax(...))`) where a component may sit in a narrow column.
5. **Every aggregate shows n** (`SampleSizeBadge`); below 4 matches is "low data", 4–7 "provisional".
6. **Every stat keeps a rank** from `rankAll()` / `rankTeams()`: among teams with data, ties as `T-`, ordered by the metric's `direction`. Never rank by hand.
7. **Values are labelled, not hover-only.** One shared scale per chart; no dual axes, no smoothing, no donuts, no radar area as a score.
8. **Colors** (tokens in `app/globals.css`):
   - Phases (auto, teleop, endgame) use categorical slots 1–3 in fixed order: `bg-phase-auto`, `bg-phase-teleop`, `bg-phase-endgame`.
   - Robot status uses the reserved status palette, always with an icon and a label: `STATUS_META` in `meta.tsx`.
   - Alliances: `alliance-red`, `alliance-blue`, with text labels.

## Pieces

| | Component | File |
|---|---|---|
| Input | ExactCounter, EstimateCounter | `inputs/counters.tsx` |
| Input | BurstTimer | `inputs/burst-timer.tsx` |
| Input | StatusPicker, TierPicker, ZonePicker, TagChips, RatingPicker, SeatPicker | `inputs/pickers.tsx` |
| Form | GeneratedMatchForm (emits a validated report) | `form/generated-match-form.tsx` |
| Display | SampleSizeBadge, StatWithRank, `spreadDetail()` | `displays/stat-tiles.tsx` |
| Display | TeamMetricTable | `displays/team-metric-table.tsx` |
| Display | PerMatchChart | `displays/per-match-chart.tsx` |
| Display | ReliabilityStrip, StatusLegend | `displays/reliability-strip.tsx` |
| Display | NotesFeed (pit claims kept separate) | `displays/notes-feed.tsx` |
| Display | DistributionStrip (dots per match, median, 2nd-worst to 2nd-best) | `displays/distribution-strip.tsx` |
| Display | StartZoneMap (one team: shaded by share; an alliance: who starts where, conflicts flagged) | `displays/start-zone-map.tsx` |
| Display | AllianceBar (six robots on one axis, range, P(win); takes a `predictMatch()` result) | `displays/alliance-bar.tsx` |
| Display | CoverageMatrix (robots × cells, alliance row checked against per-cell RP rules) | `displays/coverage-matrix.tsx` |
| Display | ExternalCrossCheck (scouted rank vs EPA / TBA OPR / our OPR, gaps of 5+ flagged) | `displays/external-cross-check.tsx` |
| Display | ScoutAccuracyPanel (scouted vs official, per category and per scout) | `displays/scout-accuracy-panel.tsx` |
| Display | ConstrainedRadar (1–2 robots, 3–6 comparable cells, one scale, values printed) | `displays/constrained-radar.tsx` |
| Display | LocationHeatmap (sparse field locations, counts printed) | `displays/location-heatmap.tsx` |
| Page | Panel, EmptyState, NativePicker, `useSetParam()` | `page-parts.tsx` |

## Adding a component

1. Take `season`, rows and/or summaries as props; derive everything else with helpers in `lib/scouting/view.ts`.
2. Add it to the gallery (`app/(app)/dev/components/gallery-client.tsx`) with a `Section` that says what it needs from the season.
3. Add it to `tests/unit/components-render.test.tsx`.
4. Look at it in the gallery for all three seasons and all three states, at 1280×800 and 800×1280.

## Adding a season (kickoff day)

Copy `lib/games/2027/season.ts`, fill it in with the kickoff checklist in the spec, register it in `lib/games/seasons.ts`, and run `npm test`. `defineSeason()` rejects duplicate ids, points for phases a cell can't be scored in, and unknown metric references; `cellHelpers(cells)` makes cell-id typos compile errors.
