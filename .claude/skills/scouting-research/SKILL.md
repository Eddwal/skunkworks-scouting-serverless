---
name: scouting-research
description: Run a research sweep on an FRC scouting question with parallel scouting-researcher subagents and one research-writer synthesis, producing cited notes in research_notes/<title>/ and a decision-ready report in reports/<title>.md. Use when the user wants to know what top teams do, which data or statistics are worth collecting or showing, how to visualise scouting data, or anything else that needs sources from Chief Delphi, team whitepapers, FIRST, The Blue Alliance or Statbotics.
argument-hint: "[research question or report title]"
---

# Scouting research sweep

The main session runs this skill. Subagents cannot spawn subagents, so the fan-out happens here.

Example of the finished output: `reports/Season agnostic FRC scouting data.md`, built from the six notes in `research_notes/Season agnostic FRC scouting data/`. Read its opening before starting, so the new sweep does not redo it.

Rules for every step: never put the user's, team's or project's details into a web search or an outside request; scout names stay out of notes (counts only); never print `.env*` contents or credentials; the live site is read-only; no commits unless the user asks. Binding decisions apply to the recommendations: keep ranks and scout defense ratings (fix, don't cut); no picklist, scout assignment or superscout; Statbotics optional and off by default (TBA OPR instead); no 2026 data import.

## 1. Frame it

1. Agree a title with the user, phrased as the question (it becomes `research_notes/<title>/` and `reports/<title>.md` in the main checkout, the first path in `git worktree list`).
2. Note who will read it and what decision it serves (for example "what the 2027 season file should declare", "which chart for reliability").
3. Check existing `reports/` and `research_notes/` for overlap; reuse rather than redo.

## 2. Split it into 4–6 sub-topics

Non-overlapping, each with 2–5 concrete sub-questions and a file slug. The last sweep used:

| Slug | Covered |
|---|---|
| `methodology_top_teams` | what top teams collect and how they rank it by decision value |
| `season_agnostic_model` | what recurs across games 2016–2026; how configurable systems split core and season config |
| `analytics_statistics` | OPR, component OPR, EPA, sample sizes, what is trustworthy at 8–14 matches |
| `visualization_dashboards` | pre-match views, team analysis, pick-list displays, radar charts |
| `codebase_current_model` | how this repository models seasons today (read the code; no web) |
| `live_data_observations` | what the deployed app actually collected (main session, step 4) |

## 3. Launch researchers in parallel

One message, one Agent call per sub-topic, `subagent_type: scouting-researcher`:
```
Title folder: research_notes/<title>/  (main checkout: <absolute path>)
Your file: research_notes/<title>/<slug>.md
Your sub-topic: <one line>
Questions:
1. ...
2. ...
Why it matters: <the decision this serves>
Already known (do not redo): <pointers to existing notes or reports>
Other researchers cover: <other slugs>
Return at most 150 words.
```

## 4. Optional: look at the live site (main session only, read-only)

Only if the user agrees and the Chrome extension tools are available. The deployed app at `scouting.skunkworks1983.com` is a different, older codebase; it holds the team's real season data.
- Read pages and the app's own GET endpoints only. No form submissions, no admin actions, no clicks that change anything.
- Record counts, field fill rates and patterns. Never record scout or student names, and never copy data into the repository as fixtures (no 2026 import).
- Write `research_notes/<title>/live_data_observations.md` in the same format as the researchers' notes.

## 5. Synthesise

When all notes exist, launch `research-writer`:
```
Notes: research_notes/<title>/ (all files). Report: reports/<title>.md (main checkout: <absolute path>).
Audience and decision: <...>
House style: reports/Season agnostic FRC scouting data.md.
Return at most 150 words.
```

## 6. Check and hand over

1. Spot-check three key numbers in the report against the notes and their links.
2. Tell the user, in at most about 15 lines: the headline answer, the top recommendations, the weakest evidence, and the two paths.
3. Do not commit. Ask whether the findings should change the spec or plan.
