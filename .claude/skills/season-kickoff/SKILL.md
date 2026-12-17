---
name: season-kickoff
description: Configure the app for a newly revealed FRC game (BioCore in January 2027) - parallel game-manual research, statistics choices for metrics, caps and coverage, the season file with defineSeason() plus fixtures and tests, emulator test data, a full qa-review round, and a Statbotics re-check. Use on or after kickoff when the user wants to set up the new season, or to rehearse the pipeline on an old game before kickoff.
argument-hint: "[year] [game manual URL or local PDF path]"
---

# Season kickoff pipeline

The main session runs this skill. Subagents cannot spawn subagents, so the fan-out happens here. The aim, from the spec, is that kickoff day means **filling in a season file, not writing pages**.

Before starting:
- The season-agnostic core must be available: merged to `main`, or the `feat/season-core` worktree (`git worktree list`). Work in that checkout.
- Read `components/scouting/README.md` ("Adding a season") and the spec's "Kickoff-day checklist for BioCore" in `docs/superpowers/specs/2026-12-16-season-agnostic-core-design.md`.
- Get the official game manual URL or PDF from the user (or FIRST's site). Note its version and date.
- Create the run folder:
  ```
  MAIN=$(git worktree list --porcelain | awk 'NR==1{print $2}')
  RUN="$MAIN/agent-output/season-kickoff/$(date +%Y-%m-%d-%H%M)"; mkdir -p "$RUN"
  SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/kickoff-XXXXXX")
  ```

Standing rules: emulators only; live site read-only; no credentials or `.env*` contents printed; no scout names; no commits until the user asks. Binding decisions: keep ranks and scout defense ratings; no picklist, scout assignment or superscout; Statbotics off unless `STATBOTICS_ENABLED=true`; no 2026 data import.

## 1. Game-manual research (parallel)

Title: `<year> <game name> season brief`. Launch 4–5 `scouting-researcher` agents in one message, each in kickoff mode with one part of the manual:

| Slug | Part |
|---|---|
| `match_and_phases` | match timing, phases, timed sub-periods, anything whose value changes with time or game state |
| `scoring_and_caps` | game pieces, targets and levels, points per phase, caps and limits per alliance, whether pieces can be counted one at a time |
| `endgame_and_ranking_points` | endgame tiers (ordered?), shared or limited positions, ranking-point rules, cross-alliance or combinatorial scoring |
| `field_fouls_pit` | field layout and start zones, intake stations, foul and tech-foul values, robot rules that will differ between robots (the pit checklist) |
| `strategy_and_scouting` | early community analysis (Chief Delphi, team kickoff write-ups): what will separate robots, what scouts can and cannot count |

Prompt each with the manual URL or path, its version, the questions for that part, and "cite manual section numbers; mark TBA score_breakdown keys unknown unless published". Then launch `research-writer` for `reports/<title>.md`, asking it to end with an answer to every row of the kickoff checklist.

**Checkpoint:** show the user the checklist answers and open questions; correct anything before step 2.

## 2. Statistics choices

Launch `stats-analyst`:
```
Decision: metrics, input modes, caps and coverage rules for the <year> season file.
Inputs: reports/<title>.md and research_notes/<title>/. Checkout: <path>. RUN: <RUN>. SCRATCH: <SCRATCH>/stats.
Recommend: which cells to split; exact / estimate / burst per cell; trackMisses; capPerAlliance; comparable groups for the radar;
coverage rules; metric registry entries with direction; calibration mapping (as far as known); whether LOW_DATA_N,
PROVISIONAL_N, MIN_OPR_MATCHES, GAP_FLAG and the calibration settings still fit this game. Validate with a draft
defineSeason() in SCRATCH and the fixture generator. Return at most 150 words.
```

## 3. Season file

Launch `season-author`:
```
Year: <year>. Checkout to edit: <path>. RUN: <RUN>.
Inputs: reports/<title>.md, research_notes/<title>/, <RUN>/stats-*.md.
Allowed edits: lib/games/<year>/, lib/games/seasons.ts, tests/unit/. Keep placeholder: <true|false, as the user decided>.
Return at most 150 words.
```
If it reports a core gap (something `defineSeason()` cannot express), stop and discuss it with the user before anyone changes `lib/scouting/`.

## 4. Test data

Launch `test-data-builder` (needs the emulators running; ask the user to start them if not):
```
Checkout: <path>. RUN: <RUN>. Seed fresh <year> events: full, early (about 15 matches played), and 0.7 coverage.
Do not touch existing events. Return at most 150 words.
```

## 5. QA round

Run the `qa-review` skill on the checkout, with slices 1 (logic), 4 (components), 5 (live UI) and 6 (spec) at least, plus 2 and 3 if anything outside the season file changed. Ask slice 6 for the season-agnostic walkthrough: did the new season need anything beyond the season file, registry, fixtures and tests?

## 6. Re-check Statbotics

Statbotics' API has failed since mid-2026. Check public endpoints read-only, with no user or project details in the requests, for example `https://api.statbotics.io/v3/year/<year>` and `https://api.statbotics.io/v3/team_year/254/<year - 1>`. Record status codes and dates in `$RUN/statbotics.md`. If it works again, tell the user; turning on `STATBOTICS_ENABLED=true` is their decision.

## 7. Hand over

Summarise for the user in at most about 25 lines: checklist answers that were uncertain, the season file and test results, the QA summary path, the Statbotics result, and open questions. Ask before committing, removing `placeholder`, or opening a PR. Later, when the first events have run, repeat steps 2 and 5 with real data and review each field's fill rate and variance (spec milestone M6).
