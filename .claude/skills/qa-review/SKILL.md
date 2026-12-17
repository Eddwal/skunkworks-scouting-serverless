---
name: qa-review
description: Run one clean-context QA round on a change, with parallel reviewer subagents (logic, server and security, pages, components and data viz, live tablet UI, spec conformance), then independent verification of every critical and major finding, then one ranked list for the user. Use when the user asks to review, QA, audit or check a branch, worktree or set of changes, for example feat/season-core before a PR, or a new season file after kickoff.
argument-hint: "[checkout path or branch] [slices: logic,server,pages,components,ui,spec]"
---

# QA review round

The main session runs this skill. Subagents cannot spawn subagents, so all fan-out happens here. Reviewers report only; nobody fixes or commits until the user says so.

Standing rules for every step: local Firebase emulators only (Firestore 127.0.0.1:8080, Auth 9099, Storage 9199); the live site is read-only; never print `.env*` contents or credentials (test accounts come from `scripts/ui-qa/seed.mjs`, parsed inside scripts, never echoed); scout names stay out of reports; no git command that changes state; do not stop or restart running dev servers or emulators.

## 1. Find the target and the change set

1. Target checkout: what the user named, else the current one. `git worktree list` shows the main checkout (first line) and worktrees such as the one for `feat/season-core`.
2. Base: `origin/main`, without fetching. Record `git -C <target> rev-parse --short origin/main`.
3. Change set:
   ```
   git -C <target> status --short
   git -C <target> diff --stat origin/main
   git -C <target> ls-files --others --exclude-standard
   ```
   Write the combined file list to `$RUN/changed.txt` (step 2 creates `RUN`).
4. Local services, without changing anything:
   - `lsof -nP -iTCP -sTCP:LISTEN | grep -E 'node|java'`, then `lsof -a -p <pid> -d cwd -Fn` to see which checkout each dev server serves.
   - `curl -s http://127.0.0.1:8080/` prints `Ok` when Firestore is up; Auth answers on 9099.
   - Seeded events: list them read-only, or ask the user.
5. Know what earlier rounds found: skim the newest `agent-output/qa-review/*/summary.md`, if any, and pass the open items on to the reviewers as "re-check".

## 2. Create the run folders

```
MAIN=$(git worktree list --porcelain | awk 'NR==1{print $2}')
RUN="$MAIN/agent-output/qa-review/$(date +%Y-%m-%d-%H%M)"
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/qa-review-XXXXXX")   # or the session scratchpad
mkdir -p "$RUN"
```
`agent-output/` is gitignored. Scripts go in `SCRATCH`, never in a checkout: `tsconfig.json` includes `**/*.ts` and eslint lints everything, so a stray script breaks `tsc`, lint and `next build`. Reviewers copy the scripts they relied on to `$RUN/scripts/<slice>/*.txt`.

Write `$RUN/run.md`: target, branch, base sha, number of changed files, servers and ports, seeded events, the slices chosen and skipped (with reasons), and `SCRATCH`.

## 3. Choose the slices

| # | Slice | Agent | Report | Run it when the change touches |
|---|---|---|---|---|
| 1 | Domain logic and statistics | `logic-reviewer` | `1-logic.md` | `lib/scouting/**` (not `server/`), `lib/games/**`, fixtures, their unit tests |
| 2 | Server, data and security | `server-security-reviewer` | `2-server-security.md` | `lib/scouting/server/**`, `app/actions/**`, `lib/firebase/**`, `*.rules`, seed scripts, `tests/integration/**`, server pages that read data |
| 3 | Pages and Next.js wiring | `pages-reviewer` | `3-pages.md` | `app/**` pages, layouts and client components, `hooks/**`, nav, links |
| 4 | Component library and data viz | `component-dataviz-reviewer` | `4-components.md` | `components/scouting/**`, `app/globals.css`, the gallery |
| 5 | Live tablet UI | `ui-qa-tester` | `5-ui-live.md` | any UI change, when a dev server for the target, the emulators and seeded data are available |
| 6 | Spec conformance and checks | `spec-conformance-checker` | `6-spec.md` | any milestone or `feat/season-core` change, or a changed spec or plan |

Skip a slice only when nothing in its area changed, and say so in `run.md`. If slice 5 lacks data, run the `test-data-builder` agent first (ask the user before anything that rewrites shared events). If slice 5 lacks a dev server, ask the user to start one rather than starting it yourself. Add the optional Android PWA pass to slice 5 only when the change touches install, offline or service-worker code and the user agrees (see `docs/android-emulator.md`).

## 4. Launch the reviewers in parallel

Send every chosen reviewer in **one message** (several Agent tool calls), `subagent_type` set to the agent name. Fill in this template for each:

```
Target checkout: <absolute path> (branch <branch>; base origin/main@<sha>; changes <committed|uncommitted>)
RUN folder: <absolute RUN>. Write your report to <RUN>/<n>-<slice>.md.
SCRATCH folder: <absolute SCRATCH>/<slice>. Put scripts there, never in a checkout.
Changed files: <RUN>/changed.txt (<N> files). Your slice covers: <globs or file list>.
Local services: dev server for this checkout at http://localhost:<port> (or "none"); Firestore emulator <up|down>; Auth emulator <up|down>.
Seeded events: <ids and what each contains> (or "unknown: list them read-only").
Other reviewers cover: <the other slices>. Skip those areas unless a finding crosses over.
Re-check from earlier rounds: <IDs and one line each, or "none">.
User concerns: <anything the user asked about, or "none">.
Do not edit code. Return at most 150 words.
```

Slice-specific lines to add:
- 1 logic: "Use 20+ fixture seeds for any rate; score `truth` for false alarms."
- 2 server: "Experiments in your own `demo-qa-server-<timestamp>` project with fetch stubbed; anonymous curl only against the local dev server."
- 3 pages: "Use anonymous curl against <dev server URL> to inspect RSC payloads; list hostile params tried."
- 4 components: "Gallery at <dev server URL>/dev/components; screenshot at 1180×820 and 820×1180."
- 5 ui: "Do not run `npm run ui:seed`, `ui:qa` or `--reset`. Events to use: <ids>. Roles: admin and non-admin."
- 6 spec: "Spec <path>, plan <path>. Skip `next build` if a dev server uses this folder."

## 5. Collect

When each reviewer returns, check that its report exists in `RUN` and has a counts line. If one failed or was blocked, note it in `run.md`; relaunch it once if the blocker is fixable (a missing server or data the user can provide).

## 6. Verify critical and major findings

Launch `finding-verifier` with:
```
RUN folder: <absolute RUN>. Reports: <list of report files>. Target checkout: <path>, base origin/main@<sha>.
SCRATCH folder: <absolute SCRATCH>/verify. Local services: <as above>.
Re-check every critical and major finding, merge duplicates, write <RUN>/7-verification.md. Return at most 150 words.
```

## 7. Merge into one ranked list

Write `$RUN/summary.md`:
1. Header: target, base, slices run and skipped, counts by severity after verification.
2. **Confirmed critical**, then **confirmed major**, then **unclear** critical/major. Each item: canonical ID (plus merged IDs), one-line claim, `file:line`, how it was verified, suggested fix.
3. **Minor** findings grouped by slice, each marked Verified or Suspected as the reviewer reported (not independently verified). Nits: count and a pointer to the reports.
4. **Refuted**, one line each with why, so nobody re-reports them.
5. **Not covered**: slices skipped, checks blocked, data missing.
Rank within a severity by impact on students at an event, then by how cheap the fix is. Respect the binding decisions: never propose cutting ranks or defense ratings; no picklist, scout assignment or superscout; Statbotics off by default; no 2026 import.

## 8. Report to the user and stop

In the chat, at most about 25 lines: counts, every confirmed critical and major in one line each, the path to `summary.md`, and anything not covered. Then **ask** which findings to fix and whether to commit. Do not fix, commit or push before the user answers.

If the user asks for fixes: fix in the main session (or brief a builder agent), then re-run only the affected slices plus `finding-verifier` on the fixed IDs, as a new run folder.
