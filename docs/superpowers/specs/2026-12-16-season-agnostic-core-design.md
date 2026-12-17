# Season-agnostic scouting core and component library

Status: draft for approval · 2026-12-16

Evidence: [reports/Season agnostic FRC scouting data.md](../../../reports/Season%20agnostic%20FRC%20scouting%20data.md), built from the notes in [research_notes/Season agnostic FRC scouting data/](../../../research_notes/Season%20agnostic%20FRC%20scouting%20data/). These cover top-team methodology, games 2016–2026, statistics, dashboards, this codebase, and the team's real 2026 data. This plan says what to build. The report says why, with sources.

## Why

The 2027 game, BioCore, is revealed at kickoff in early January. We know nothing about it. This repository is the foundation for it, and the 2026 REBUILT pages are a prototyping ground. We want three things ready before kickoff:
- a data model that accepts an unknown game
- a library of tested, config-driven components (inputs and displays)
- a core set of dashboards

On kickoff day the work should be **filling in a season file, not writing pages**.

Three problems with the codebase today stop that from happening:
1. **A season is about 12 hand-written files.** Field names are untyped strings repeated across the schema, form, analytics, viewer and radar, so a typo fails silently. `getGameConfig` silently falls back to 2026 for any unknown year.
2. **Numbers are frozen at upload.** Each upload adds to running totals on the team document (`app/actions/upload-action.ts:76-135`). Raw reports are never read back, so a fixed bug or a changed metric never reaches data already collected, and a bad report can't be corrected. Other effects:
   - No-shows are counted as played matches, which drags averages down.
   - The team with the most fouls shows as "Rank 1".
   - 2025 has no per-match history at all.
3. **The dashboards encode one game.** Shared pages hard-code 2026 fields, a fixed auto/teleop/endgame split and "pts" labels. The shared radar scales each axis to the event maximum separately, so a robot that scores mostly on L4 can look like an L1 robot.

Our own 2026 season (1,532 match entries from the deployed app) also shows what scouting really looks like at district events:
- **Reliability dominates.** 4.2% of robot-matches were no-shows and 4–7% had a robot die, so roughly one alliance in four had a failed robot.
- **Coverage drops when it matters most:** 71% of robot-matches were scouted at the District Championship, with a median of 8 matches per team.
- **Many fields carried no signal.**
- **A third of the notes recorded** breakdowns and defense the form couldn't capture.

## Goals

1. **Raw reports are the source of truth.** Every number on every screen is derived from raw reports plus a season file by one pure function, and can be recomputed at any time.
2. **A season is one typed file.** It declares vocabulary, scoring cells, input modes, a point table, a metric registry, ranking-point rules and a calibration map. Custom code is only an escape hatch for scoring that depends on game state.
3. **A component library** of about 14 display components and about 9 input components. None of them names a game piece. Each renders correctly from **both the 2025 and the 2026 season files with no code changes**.
4. **Three core dashboards assembled from that library**: Match View (pre-match), Team page, and Standings. A slimmer schedule and the scouting form reuse the same pieces.
5. **A kickoff-day checklist** (below) that configures all of the above for BioCore in a day.

## Non-goals

- Anything fuel-specific. Rebuilt is test data and a fixture, not a product.
- Location tracking by match scouts. 1678 dropped it because it cost accuracy elsewhere. The heatmap component accepts sparse data, but the form doesn't collect it by default.
- A home-grown rating model better than OPR. We import OPR (and EPA when Statbotics works) and use them as a cross-check.
- Importing the deployed app's 2026 data as fixtures (decided 2026-12-16: not for now). Fixtures stay seeded, through the real `derive()` pipeline.
- Changing the deployed 2026 app (scouting.skunkworks1983.com). It's a separate codebase; we read it for lessons only.
- A pick-list workflow (tiers, drag to rank, do-not-pick lists, draft mode), scout assignment or rotation tools, and a super-scout role. All out of scope for now (decided 2026-12-16). Picks are researched on Standings and the Team page. A pick list can be added later on top of the same table.
- Offline and QR transport. That is [2026-12-16-offline-scouting-design.md](2026-12-16-offline-scouting-design.md). This plan only fixes the shape of the report that travels through it (see Coordination).

## What we collect, and why

The rule for keeping a field: it must change a decision (match strategy or alliance selection), a scout must be able to record it while watching a robot, and some screen must read it. After every event we review each field's fill rate and variance and cut or fix the dead ones. 2026 carried at least five dead fields.

### Fixed core: every season, never configured

| Field | Shape | Why |
|---|---|---|
| Envelope | event, comp level, match, station, team, original team (substitute), **scout id from the roster**, timestamp, app version, season-file version | Ties each report to the official match. A real scout id enables per-scout accuracy checks without double-scouting; 101 reports filed as "Other" defeated that in 2026. The versions let recompute know what produced each report. |
| Robot status | one of `normal · partial · drive-only · dead · no-show`, plus `tipped` and an optional phase where trouble started | Reliability is the top factor in every source. 1678 multiplied pick value by the share of matches that worked. One enum replaces 2026's three died flags, which contradicted each other (auto 44, teleop 102, overall 67). |
| Failure tags | multi-select: intake, scorer, drivetrain, brownout/comms, mechanism, other | 106 of 538 notes in 2026 were about breakdowns. Tags make "died 2 of 9 (intake, comms)" possible without reading notes. |
| Auto mobility | boolean | The same bonus every year since 2016, renamed each time. |
| Start zone | one of the season's zones | Shows auto conflicts between partners, which public stats can't see. All 1,532 entries had it in 2026. |
| Endgame | tier attempted + tier achieved, from the season's ordered tiers | Every game has ordered endgame tiers. "Attempted vs achieved" is FIRST/1678's core item. A climb field that's 98% "none" for one season costs one tap. |
| Fouls | minor count, major count, card (none/yellow/red) | Points come from the season table, never stored. 2026 stored points and its auto and teleop foul fields were identical copies. |
| Intake sources | multi-select from season vocabulary | Matters for compatibility (two robots competing for one station). Kept small, and reviewed after the first event: the 2026 booleans fired on 2.5% of entries or fewer. |
| Defense ratings | scout ratings on a 1–5 scale. The season declares the dimensions (2026 used defend shot, steal and protect; the default is a single "defense" rating). "Not rated" is stored as distinct from 1. Each level has a written anchor shown on the input. | **Kept by decision (2026-12-16).** They are the team's defense signal, and DPR and CCWM don't measure defense. The fixes target 2026's problems: <br>• Anchors reduce drift between scouts ("my 5 is not your 5"). <br>• A separate "not rated" stops blanks averaging in as zeros; 80% of 2026 entries were 0. <br>• Input and display use the same 1–5 scale; 2026 displayed ratings "/10". <br>• Averages show n, and later can be adjusted per scout using the scout id. |
| Defense context | played on (one of the 3 opposing teams, optional), was defended (boolean) | Answers "who defended whom", which practitioners use alongside ratings. It also lets the team page compare a scorer's output when defended vs undefended. |
| Note | one short free-text line | Scouts use notes for what the form misses. Most 2026 notes were 7 words; keep it to one line. |

### Configured per season

| Field | Shape | Why |
|---|---|---|
| Scoring cells | count per declared cell = piece × target × level × phase, made and (if the cell opts in) missed | Covers both ends of the range: 2025 coral counted per level, and 2026 single-target bulk fuel. Split levels only where points or a ranking point depend on the split. "Counting misses puts scoring in context," but it costs attention, so it's opt-in per cell. |
| Input mode per cell | `exact` counter, `estimate` counter (+1/+5/+10), or `burst` (timed window plus an estimate) | High-volume pieces force estimates: 2026 scouts logged in steps of 5. The official score corrects them later (Calibration). |
| Support actions | optional counters such as feeding or passing | 2026 added a non-scoring role; QRScout and ScoutingPASS both added counters for it. |

### Pit: a short checklist

Collect: photo (required, since drive teams identify robots by sight; only 69% of 2026 robots had one), drivetrain, endgame capability claim, auto routines (start zone + a short description), plus at most a few season-specific capabilities that **actually differ between robots**. 2026 pit capabilities such as swerve (97%), floor pickup (92%) and bump (89%) were nearly universal and didn't help tell robots apart. Every screen labels pit claims as claims, next to what matches showed.

### Imported every season

- **The Blue Alliance (TBA):** match results with `score_breakdown`, plus OPR and component OPR. The official alliance score is the only ground truth that exists every season. Today the TBA import throws match scores away.
- **Our own OPR**, computed from the TBA match scores we already import (least squares over the event's matches), plus component OPR for the calibration-mapped breakdown fields. That way we don't depend on any one rating service.
- **Prior for teams we haven't scouted:** their OPR at earlier events this season, from TBA.
- **Statbotics: optional, and not relied on.** Checked 2026-12-16:
  - `api.statbotics.io/v3` answers at its root but returns HTTP 500 with an empty body on every data endpoint (team, team_year, event, team_event, year; 2025 and 2026 data alike).
  - `statbotics.io` returns 402 "DEPLOYMENT_DISABLED".
  - GitHub issues #414 and #418 report the same outage since 2026-06-15, with only brief recoveries; the last commit was 2026-06-13.
  - The deployed 2026 app already showed "Statbotics EPA unavailable".

  Statbotics gets an adapter behind the same external-rating interface, off by default, that fails quietly to "unavailable". Re-check it in January; if it's back, its EPA is the best early-event prior, since roughly 40% of a team's EPA after eight matches still comes from the previous season.

### Scoreboard OCR (2026 only)

The deployed app's scoreboard OCR was how 2026 got per-robot fuel counts: hundreds of identical balls were too fast to count by hand. It is a counting tool for one bulk-piece game, not part of the core. The season-agnostic equivalent is the calibration map against TBA's `score_breakdown`. If BioCore also has pieces a scout can't count, revisit OCR as a plug-in.

### Kept by decision (2026-12-16)

- **In-event ranks on every stat**, including reliability and defense ratings. The research warns that small gaps at 8–14 matches are often noise. The answer is to make ranks correct and show their context, not to remove them (see "Ranks" under Statistics).
- **Scout defense ratings** (see Defense ratings above).

### Cut

- DPR/CCWM as defense
- dual axes and smoothed lines
- donuts
- radar area as a score
- pit-reported performance numbers
- `isValid` and other fields nobody reads

## Data model

```
events/{eventId}/reports/{compLevel}{match}_{team}   raw report: fixed core + season body (JSON), immutable except via a correction
events/{eventId}/corrections/{id}                     who changed which field, when and why (reports are corrected by replacing, the history is kept here)
events/{eventId}/teamSummaries/{team}                 derived; stamped with season-file version and derived-at time
events/{eventId}/matches/{matchKey}                   schedule + imported TBA result and score_breakdown
events/{eventId}/external/{team}                      external ratings by source (TBA OPR/cOPR, our OPR, EPA when available), with fetched-at time
```

- **One pure function, `derive(reports, season) → { matchRows, teamSummaries }`.** A match row is one row per robot per match: status, counts per cell, derived points per phase, tags and note. It's the unit every chart reads.
- **On upload,** the server validates the report against the envelope schema plus the season's zod schema, then re-derives **that team's** summary from that team's raw reports (about 12 reads). That's a full recompute for one team, not a running total.
- **An admin "Recompute event" action** re-derives every team after a season-file change or a correction. Summaries with an older season-file version show a "stale" badge until then.
- **Comparisons across the event** (ranks, tiers, distributions) are computed at read time from the 30–50 summary documents, with the existing `unstable_cache` tags.
- **Points are always derived** from counts × the season's point table. Nothing stores points.
- **No-shows** count toward reliability and are excluded from "when functional" statistics.

Why not compute everything at read time? It would cost roughly 400–600 report reads per cache miss, and every upload would invalidate the cache. That's affordable, but the per-team recompute is just as correct, cheaper, and keeps pages fast on venue Wi-Fi.

## Season file

One TypeScript file per year, `lib/games/<year>/season.ts`, built with a typed `defineSeason()` so metric ids are checked by the compiler:

- **Vocabulary:**
  - phases, with optional timed sub-periods
  - game pieces, targets and levels
  - **scoring cells** (with input mode, `trackMisses` and an optional cap per alliance)
  - endgame tiers (ordered)
  - start zones (as polygons on the field image)
  - intake sources and support actions
  - the field image
- **Point table:** per cell and phase, endgame tiers, and minor/major foul values.
- **Metric registry:** for each metric, an `id`, label, unit, phase, formula over cells, `direction` (higher or lower is better), allowed aggregations, and chart roles (table column, per-match series, coverage cell, radar-eligible).
- **Ranking-point rules** as small expressions: threshold, all robots, per level.
- **Calibration map:** which TBA `score_breakdown` keys correspond to which cells, and which points can't be attributed to a robot.
- **Plug-in (optional):** code for state-dependent, combinatorial or cross-alliance scoring.

The scouting form is **generated** from the vocabulary using the input components. A season can still swap in a custom step component where the generated one doesn't fit.

`getGameConfig` throws for an unregistered year instead of falling back to 2026.

The **2025 season file** (countable, per-level) and the **2026 season file** (bulk, estimated) are written first. They act as two opposite test cases that every component must pass.

## Component library

All components live in `components/scouting/`. Each takes only match rows and team summaries, plus the season's registry entries. **Nothing names a game piece.** All components follow these rules:
- tablet-first, with touch targets of at least 44 px
- value labels instead of hover-only tooltips
- one shared scale per chart
- an `n` shown on every aggregate

### Inputs (the scouting form is generated from these)

| Component | Notes |
|---|---|
| ExactCounter | Large −/+ buttons, at least 64 px; the count is readable at arm's length. |
| EstimateCounter | +1 / +5 / +10 and −1. |
| BurstTimer | Hold or tap to open a window, then pick an estimate. Records start and end time. |
| StatusPicker | The core status enum, failure tags, and the phase where trouble started. |
| TierPicker | Ordered tiers, attempted vs achieved. |
| ZonePicker | Tap a zone on the field image (start zone, and optional sparse locations). |
| TagChips | Multi-select, used for intake sources and failure tags. |
| RatingPicker | 1–5 plus "not rated", with each level's written anchor shown; one per defense dimension declared by the season. |
| SeatPicker | Each scout picks their own station once, and the team fills in from the schedule. Matches the earlier prototype. Scouts choose for themselves; nobody assigns them. |

### Displays (build order = strength of evidence ÷ how much season config they need)

| # | Component | Needs from the season | Evidence |
|---|---|---|---|
| 1 | SampleSizeBadge | none | moderate |
| 1b | StatWithRank: value, in-event rank and n on one tile. Replaces `components/ui/stat-with-rank.tsx`. Ranking rules are under "Ranks" below | registry (direction, unit) | kept by decision |
| 2 | TeamMetricTable: sortable, filterable, inline bars, a rank per metric, n badges | registry (label, unit, direction, aggregation) | strong |
| 3 | PerMatchChart: phase-stacked columns in match order, failure markers, metric selector | phases, registry, point table | strong |
| 4 | ReliabilityStrip: one cell per match, colored by status, "k of n" | none | strong |
| 5 | NotesFeed: notes and tags, newest first, pit claims kept separate | tag vocabulary | strong |
| 6 | AllianceBar: six robots on one axis, phase-stacked expected contribution, totals with interval and P(win) | phases, point table, caps | strong (view) / moderate (prediction) |
| 7 | DistributionStrip: dots per match, median, second-best and second-worst, min and max | registry | moderate |
| 8 | StartZoneMap: frequency per zone, partner conflicts | field image, zones | moderate |
| 9 | ExternalCrossCheck: scouted rank vs external rating rank (OPR by default, EPA when available), flags gaps of 5 or more, shows the source and when it was fetched | calibration map | moderate |
| 10 | ScoutAccuracyPanel: scouted vs official residual per match and per scout (after about 10 matches) | calibration map | moderate |
| 11 | CoverageMatrix: robots × cells (average per match and % of matches with at least one), alliance row checked against ranking-point thresholds | cells, RP rules | weak to moderate |
| 12 | LocationHeatmap: accepts sparse data | field image, zone grid | weak |
| 13 | ConstrainedRadar: 1–2 robots, 3–6 cells in the same unit, one absolute scale, values printed. Only rendered when the season marks those cells as comparable | comparable-cell flag | weak |

A **gallery route** (`/dev/components`, admin-only) renders every component with 2025 and 2026 fixture data, plus empty and early-event states. It is both the library's catalogue and the target for the UI-QA screenshot routine (`scripts/ui-qa`), whose checks (touch targets, clipping, empty states, chart labels) then apply to every component.

Fixtures run through the real `derive()` pipeline. Today the seed scripts write aggregates straight into team documents, so demo charts show data that real uploads never produce.

### Statistics the components show

| Statistic | Rule |
|---|---|
| Per-match values | Always visible. |
| n | On every aggregate. Below 4 matches is shown as "low data"; 4–7 as provisional. These thresholds are our judgment. |
| Typical | median, with the mean beside it |
| Ceiling and floor | second-best and second-worst match, labelled that way rather than as percentiles |
| Reliability | lead with the count, "died 1 of 8 (Q23, intake)", with the rate and rank beside it. With only 8 matches, a team that died once could really fail anywhere from 2% to 47% of the time, so the count comes first. |
| Defense ratings | average of rated matches only, on 1–5, with the number of rated matches beside it (e.g. "3.4 · rated in 3"), plus rank |
| Expected contribution | P(functional) × mean-when-functional, with both factors shown |
| Form | last 4 matches vs the event average; no trend slopes |
| Ranks | **Every stat keeps an in-event rank.** Rules: <br>• Rank among teams **with data** for that stat, and use that count as "of N"; today's code counts distinct values, which gave "Rank 20 of 22" when 29 teams had data. <br>• Use competition ranking with ties marked "T-" (e.g. "T-7th of 29"), so tied teams share a rank rather than being 1 and 2. <br>• Order by the registry's `direction`, so the fewest fouls ranks 1st. <br>• Show n next to the rank, and give provisional styling below 4 matches. <br>One shared function for this replaces both current rank implementations. |
| Prediction | per-cell caps from the season, bootstrapped from each robot's own matches, then recalibrated against real alliance scores after 15–20 matches |

## Dashboards

- **Match View** (replaces Pre-Match):
  - AllianceBar, six ReliabilityStrips, StartZoneMap, each robot's endgame tier and how often it succeeded, and a strategist's "watch for" note
  - CoverageMatrix only when the season declares a coverage rule
  - opens on the next match, links to our next match, and can be printed
- **Team page** (replaces Team Viewer):
  - header (photo, drivetrain, pit claims kept separate) with SampleSizeBadge
  - PerMatchChart, DistributionStrip, ReliabilityStrip, StartZoneMap, NotesFeed, ExternalCrossCheck
- **Standings:**
  - TeamMetricTable: sort by any metric, filter by capability, ranks and n in every cell, with our team highlighted
  - ExternalCrossCheck
  - CoverageMatrix as a heatmap across all teams, when the season declares coverage cells
- **Schedule:** opens at the current match; teams and matches link to the Team page and Match View.

The earlier before/after prototypes still hold up, including their rank labels ("T-7th of 29", out of the teams with data); add n beside each rank.

## Milestones

| | When | Scope | Done when |
|---|---|---|---|
| M1 | before kickoff | Report envelope and status enum. `defineSeason`. 2025 and 2026 season files. `derive()`. Per-team recompute on upload and an admin "Recompute event". Server-side validation. Unknown year throws. | Unit tests: `derive()` on fixtures from both seasons. No-shows are excluded from "when functional" stats. Ranks: N = teams with data, ties share a rank, fouls rank lower-is-better. "Not rated" defense isn't averaged in. Recompute is idempotent. |
| M2 | before kickoff | Input components + generated form. Displays 1–5. Gallery route. | Every component renders from both season files with no code changes. UI-QA run on the gallery is clean at tablet sizes. |
| M3 | before kickoff | Match View and Team page assembled from the library. TBA match results + score_breakdown import. | Pages contain no season-specific code. A 2026 fixture event looks right end to end. |
| M4 | kickoff → first event | Displays 6–10, Standings, TBA OPR/cOPR import plus our own OPR, the Statbotics adapter (off by default), scout-accuracy panel. | On a fixture event, Standings sorts by every metric with correct ranks, and the cross-check flags show. |
| M5 | kickoff week | BioCore season file from the checklist below; plug-in only if needed. | BioCore form and dashboards working on a hand-made fixture event. |
| M6 | after each event | Field review: fill rate and variance per field; cut or fix. | A short list of changes before the next event. |

## Kickoff-day checklist for BioCore

| Decision | Default if unsure | Configures |
|---|---|---|
| Register 2027 explicitly | (required) | everything |
| Phases: any timed sub-periods where values change? | auto / teleop / endgame only | PerMatchChart, AllianceBar |
| Scoring cells: which piece × target × level combinations differ in points or matter for a ranking point? | merge levels that are worth the same and no ranking point needs separated | form, TeamMetricTable, CoverageMatrix |
| Piece volume: can a scout count one at a time? | `exact` if countable; otherwise `estimate` or `burst` + calibration | form, ScoutAccuracyPanel |
| Point table: auto, teleop and endgame value per cell; minor and major foul values | from the manual | AllianceBar, points mode |
| Endgame: ordered tiers? scored in auto too? shared or limited positions? | ordered tier + attempted | TierPicker, AllianceBar caps |
| Ranking-point rules: threshold, all robots, or per level? | write as rules; anything that depends on game state goes in the plug-in | CoverageMatrix, prediction |
| Coverage view: does a ranking point or strategy need distinct targets or levels covered? | CoverageMatrix if yes; radar only for 3–6 cells that share a unit | CoverageMatrix, ConstrainedRadar |
| Field image, start zones, intake sources, support actions | small multi-selects; counters only for support actions that score indirectly | ZonePicker, StartZoneMap, TagChips |
| Calibration: which TBA breakdown keys map to which cells; which points can't be attributed to a robot | map at least auto, teleop, endgame and fouls | ScoutAccuracyPanel, ExternalCrossCheck |
| Pit checklist: which capabilities will really differ between robots? | photo, drivetrain, endgame capability, auto routines | team header |
| Pattern breaks: value depends on game state, one alliance scores for the other, combinations? | write a plug-in; don't fork pages | derived metrics |

## Coordination

- **Offline plan** ([plan](../plans/2026-12-16-offline-scouting.md)): QR codes and phone upload should carry the new report envelope (versioned, with scout id and status enum) rather than raw form values. The upload server action is shared between the two plans, so M1 should land on top of the offline work or be agreed with whoever is changing that upload code, not built in parallel.
- **UI-QA routine** (`scripts/ui-qa`, paused): resume it to finish the agent definition and docs, then point it at the gallery route as part of M2.

## Open questions

None right now. Decided 2026-12-16:
- No 2026 data import for now.
- No pick-list workflow, scout assignment tools or super scout.
- Ranks and scout defense ratings are kept.
- Don't depend on Statbotics (it's down; re-check in January).
