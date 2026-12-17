# Agent workflows

How Claude Code sessions develop and test this app with project subagents (`.claude/agents/`) and orchestration skills (`.claude/skills/`). This page is for people and for future agents.

Subagents cannot start other subagents, so every fan-out (several agents in parallel) is run by the main session following a skill. Each agent starts with no context; its definition file carries the project essentials, the rules and its output format.

## Workflows

| Workflow | Use it when | Run | Agents involved | Output |
|---|---|---|---|---|
| QA review | Before a PR or merge; after a big change; after kickoff | skill `qa-review` | `logic-reviewer`, `server-security-reviewer`, `pages-reviewer`, `component-dataviz-reviewer`, `ui-qa-tester`, `spec-conformance-checker` in parallel, then `finding-verifier` | `agent-output/qa-review/<stamp>/`: `1-logic.md` … `6-spec.md`, `7-verification.md`, `summary.md` |
| Scouting research | A question that needs outside sources (methodology, statistics, visualisation) | skill `scouting-research` | `scouting-researcher` in parallel, then `research-writer` | `research_notes/<title>/*.md`, `reports/<title>.md` |
| Season kickoff | The new game is revealed (BioCore, January 2027) | skill `season-kickoff` | researchers and writer, `stats-analyst`, `season-author`, `test-data-builder`, then the QA review | `reports/`, `research_notes/`, `lib/games/<year>/season.ts` and tests (uncommitted), `agent-output/season-kickoff/<stamp>/` |
| UX pass | Usability or data-viz feedback on several pages | skill `ux-pass` | `ux-critic` per page, optionally `component-dataviz-reviewer` | `agent-output/ux-pass/<stamp>/`: critiques, before/after HTML mockups, `summary.md` |
| One UX critique | One page or flow | agent `ux-critic` | — | critique and `ux-<page>-before-after.html` |
| Statistics check | Choosing a threshold, cap, metric or method | agent `stats-analyst` | — | `stats-<topic>.md` with simulations over fixture seeds |
| Test data | Pages or QA need seeded events | agent `test-data-builder` | — | events in the local emulators; `test-data.md` |
| Live tablet check | After UI changes, or slice 5 of a QA review | agent `ui-qa-tester` | — | `5-ui-live.md`, screenshots |
| Installed app and offline on a tablet | PWA install, service worker, offline and update checks | `scripts/android/pwa-emulator.sh` (see `docs/android-emulator.md`); optional pass of `ui-qa-tester` | — | Android tablet emulator against a production build on `localhost:3200`; never `10.0.2.2` |

## Output locations

- `agent-output/<workflow>/<YYYY-MM-DD-HHMM>/` in the main checkout: run notes, reports, screenshots, and copies of the scripts agents relied on (as `.txt`). Gitignored.
- Runnable scratch scripts live outside every checkout (a temp folder). A `.ts` or `.mjs` file inside a checkout gets picked up by `tsc` (`**/*.ts`), eslint and `next build`.
- Research stays in `research_notes/<title>/` and `reports/<title>.md`, which are meant to be kept.
- `ui-qa-output/` belongs to the older `scripts/ui-qa` runner.

## Conventions every agent follows

- Severity: critical, major, minor, nit. Every finding gives `file:line`, a concrete failure scenario, a suggested fix, and **Verified (how)** or **Suspected (why)**.
- Reviewers report only; builders (`season-author`, `test-data-builder`) edit only what their brief allows. Nobody commits or pushes unless the user asks.
- Local Firebase emulators only (Firestore 8080, Auth 9099, Storage 9199); experiments use their own `demo-*` project ids. The live site is read-only.
- Credentials and `.env*` contents are never printed or written. The seeded test accounts are read inside scripts from `scripts/ui-qa/seed.mjs`.
- Scout names never appear in outputs.
- Running dev servers and emulators are never stopped or restarted by an agent.
- Binding decisions: keep ranks and scout defense ratings; no picklist, scout assignment or superscout; Statbotics off unless `STATBOTICS_ENABLED=true`; no 2026 data import.

## Test data

- `scripts/seed-season.ts` (`npm run seed:season`, on `feat/season-core`) seeds fixture events through the real `derive()` pipeline. Use fresh event ids.
- `scripts/ui-qa/seed.mjs` (`npm run ui:seed`) with `scripts/ui-qa/fixtures/2026wasam.json` seeds the older scenarios (`2026wasam` mid-event, `2026uiqaearly`, `2026uiqaempty`) and the test accounts. It rewrites those shared events on every run; never use `--reset` without the user.

## Known follow-ups

1. `scripts/ui-qa/lib/flows.mjs` (and so `npm run ui:run`) targets the **old** pages. Once `feat/season-core` merges, update the flows for Match View, the Team page, Standings, Schedule and the `/dev/components` gallery, so the runner can replace the ad-hoc Playwright scripts in `ui-qa-tester`.
2. `scripts/ui-qa/` is not committed yet on the main checkout; commit it (without its output) so agents in worktrees can rely on it.
3. `tsc`, eslint and `next build` pick up any script inside a checkout. Consider excluding `agent-output/` in `tsconfig.json` and the eslint ignores, so scripts could live with their reports.
4. Statbotics: re-check in January 2027 (step 6 of `season-kickoff`).
5. After the first 2027 events, rerun `stats-analyst` and the QA review against real data (spec milestone M6: fill rate and variance per field).
