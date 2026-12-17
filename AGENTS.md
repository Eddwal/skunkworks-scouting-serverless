<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:agent-workflows -->
# Agents and workflows in this repo

Project subagents live in `.claude/agents/`, orchestration skills in `.claude/skills/`. Details, outputs and known follow-ups: `docs/agent-workflows.md`.

## Which to use
- Review or QA a change (branch, worktree, PR): skill `qa-review`. It runs the reviewer agents in parallel, then `finding-verifier`, then gives one ranked list.
- One review area only: `logic-reviewer` (lib/scouting statistics and logic), `server-security-reviewer` (server actions, rules, data integrity), `pages-reviewer` (Next pages and wiring), `component-dataviz-reviewer` (components/scouting and charts), `spec-conformance-checker` (spec and plan vs code; reruns tsc, tests, eslint).
- Research a scouting question with sources: skill `scouting-research` (`scouting-researcher` in parallel, then `research-writer`).
- The new game is revealed (kickoff): skill `season-kickoff`.
- Choose or check a number (threshold, cap, metric, calibration): `stats-analyst`.
- Usability or data-viz feedback with before/after mockups: `ux-critic` for one page, skill `ux-pass` for several.
- Check UI changes live at tablet sizes: `ui-qa-tester`.
- Write a season file (`lib/games/<year>/season.ts`): `season-author`. Seed emulator test data: `test-data-builder`.
- To test the installed PWA or offline behaviour on a tablet, see `docs/android-emulator.md`. Use a production build reached as `localhost` through `adb reverse`; never use `10.0.2.2`, because a production build there talks to real Firebase.

Subagents cannot spawn subagents. Any fan-out is run by the main session following a skill.

## Where outputs go
- `agent-output/<workflow>/<YYYY-MM-DD-HHMM>/` (gitignored): reports, screenshots, run notes.
- Scratch scripts go in a temp folder outside the checkout: `tsc`, eslint and `next build` pick up any `.ts` or `.mjs` file inside it.
- Research: `research_notes/<title>/` and `reports/<title>.md`.

## Standing rules
- Local Firebase emulators only (Firestore 127.0.0.1:8080, Auth 9099, Storage 9199); never real Firebase. The live site, `scouting.skunkworks1983.com`, is read-only.
- Never print or commit secrets, `.env*` contents or credentials. Emulator test accounts come from `scripts/ui-qa/seed.mjs`; read them inside scripts and never echo them.
- Scout names belong to students: keep them out of outputs ("scout A"). No user or project details in web searches or outside requests.
- No commits or pushes unless the user asks. Do not stop or restart dev servers or emulators that are already running.
- Tablets first (about 820–1280 px, touch, poor Wi-Fi): usability and clear data over polish; no change for its own sake.
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (see the block above).
- Until `feat/season-core` merges, `lib/scouting/`, `components/scouting/`, `lib/games/<year>/season.ts`, `scripts/seed-season.ts` and `tests/integration/` exist only on that branch (`git worktree list` shows its worktree).
<!-- END:agent-workflows -->

<!-- BEGIN:graphify -->
# Use the code graph first

`graphify-out/` holds a knowledge graph of this codebase (committed). Agents, subagents included, should use it to find their way around before broad `grep`/file-by-file reading. In Claude Code the `graphify` skill wraps the same commands.

- **Orient:** read `graphify-out/GRAPH_REPORT.md` (communities, hubs, surprising links) at the start of any code question or review.
- **Ask:** `graphify query "<question>" --budget 2000`, `graphify explain "<file or symbol>"`, `graphify path "A" "B"`.
- **Before changing code:** `graphify affected "<file or symbol>"` lists what imports or calls it. Reviewers use it to find callers of changed code.
- **Then read the source.** The graph is an index, not the truth: confirm every claim in the file before acting on it or reporting it. Edges marked INFERRED are guesses.
- **Freshness:** it was built on 2026-12-16 from `main`, so it does not include `feat/season-core` code until it is updated. After merging or a large change, run `graphify update .` (local re-extraction, no LLM). Commit the refreshed `graph.json`, `graph.html` and `GRAPH_REPORT.md` only when the user asks for a commit. Use `--force` only after refactors that delete code.
- **Ask the user first** before `graphify label`, `cluster-only` without `--no-label`, `add <url>` or `clone`: they call an LLM or the network.
- Machine-local graphify files (`cache/`, `cost.json`, `.graphify_*` except the build and labels files) are gitignored. Keep it that way.
<!-- END:graphify -->
