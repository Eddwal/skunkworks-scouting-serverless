---
name: ux-pass
description: Run a tablet-first usability and data-viz pass over several pages at once - check that a dev server, the emulators and seeded data are ready, launch one ux-critic per page in parallel, merge their suggestions into one short cross-page list with before/after HTML mockups, and ask the user what to build. Use when the user wants UX feedback, a design review, or "what should we improve" on more than one page; for a single page, launch the ux-critic agent directly.
argument-hint: "[pages, e.g. match-view,team,standings,schedule,form,gallery]"
---

# UX pass

The main session runs this skill. Subagents cannot spawn subagents, so the fan-out happens here. Over a single `ux-critic` run, it adds the readiness check, parallel critiques and one merged, cross-page list, so the same stat looks the same everywhere and nothing is changed for its own sake.

Standing rules: emulators only; live site read-only; credentials never printed; no scout names; no commits until the user asks. Binding decisions: keep ranks and scout defense ratings; no picklist, scout assignment or superscout.

## 1. Ready the app

1. Pick the checkout (usually the `feat/season-core` worktree until it merges; `git worktree list`).
2. Check, without changing anything: a dev server for that checkout (`lsof -nP -iTCP -sTCP:LISTEN`, then `lsof -a -p <pid> -d cwd -Fn`), Firestore on 127.0.0.1:8080 (`curl` prints `Ok`), Auth on 9099. If something is missing, ask the user to start it.
3. Data: a full event, an early event and an empty event for the season under review. If they are missing, run the `test-data-builder` agent first.
4. Run folder:
   ```
   MAIN=$(git worktree list --porcelain | awk 'NR==1{print $2}')
   RUN="$MAIN/agent-output/ux-pass/$(date +%Y-%m-%d-%H%M)"; mkdir -p "$RUN"
   SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/ux-pass-XXXXXX")
   ```

## 2. Critique in parallel

One message, one `ux-critic` per page (at most four at a time):
```
Page: <name and route, e.g. Match View /pre-match-dashboard>. Checkout: <path>. Dev server: <URL>.
Events: full <id>, early <id>, empty <id>. RUN: <RUN>. SCRATCH: <SCRATCH>/<page>.
Write <RUN>/ux-<page>.md and <RUN>/ux-<page>-before-after.html.
Known constraints or user concerns: <...>. Return at most 150 words.
```
For the component gallery, `component-dataviz-reviewer` is the better fit when the question is correctness of charts rather than usability.

## 3. Merge

Write `$RUN/summary.md`:
- At most five suggestions across all pages, ranked by benefit to students at an event against cost. Prefer one consistent change applied across pages over several local tweaks.
- For each: pages affected, the problem with evidence, the change, cost (S/M/L), and links to the mockup files.
- "Keep as is": what the critics agreed works.
- Anything that conflicts with the spec or a binding decision is dropped or rewritten to fit, with a note.

## 4. Ask

Show the user the list and the HTML paths, and ask which suggestions to build. Do not edit product code before they answer. After building, run `ui-qa-tester` on the changed pages (or the `qa-review` skill for larger changes).
