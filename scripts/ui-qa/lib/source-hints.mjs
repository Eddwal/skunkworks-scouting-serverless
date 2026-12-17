// Best-effort "where is this in the code?" for a finding: search the app's
// source for the element's visible text, label or surrounding card title and
// return file:line candidates. Read-only; a hint, not a guarantee.

import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './emulator-env.mjs';

const ROOTS = ['app', 'components', 'lib', 'hooks'];
const GENERIC = new Set(['next', 'back', 'cancel', 'done', 'select', 'submit', 'save', 'ok', 'close', 'yes', 'no', 'n/a', 'auto', 'teleop', 'endgame', 'team', 'notes', 'event']);
// Where each page's code lives, so hints prefer the page being tested.
const ROUTE_DIRS = {
  '/dashboard': ['app/(app)/dashboard', 'lib/apps.ts'],
  '/standings': ['app/(app)/standings', 'lib/games/2026/standings'],
  '/team-viewer': ['app/(app)/team-viewer', 'lib/games/2026/team-viewer', 'components/ui/stat-with-rank'],
  '/pre-match-dashboard': ['app/(app)/pre-match-dashboard', 'components/pre-match', 'lib/games/2026/pre-match', 'lib/games/2026/team-viewer', 'components/ui/stat-with-rank'],
  '/schedule': ['app/(app)/schedule'],
  '/match-scout': ['app/(app)/match-scout', 'components/match-scouting', 'lib/games/2026/match-scout', 'components/ui/stepper'],
  '/pit-scout': ['app/(app)/pit-scout', 'components/pit-scouting', 'lib/games/2026/pit-scout'],
  '/manage-users': ['app/(app)/manage-users', 'components/admin-auth-guard'],
};
let index = null;

function loadIndex() {
  if (index) return index;
  index = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(ent.name)) index.push({ file: path.relative(REPO_ROOT, p), lines: fs.readFileSync(p, 'utf8').split('\n') });
    }
  };
  for (const r of ROOTS) if (fs.existsSync(path.join(REPO_ROOT, r))) walk(path.join(REPO_ROOT, r));
  return index;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {string[]} needles  candidate strings (visible text, labels, card titles), most specific first
 * @param {string} route      page route like "/pre-match-dashboard", to prefer that page's files
 * @param {string[]} extra    code patterns (e.g. 'type="monotone"') to point at inside the matched files
 */
export function sourceHints(needles, route = '', extra = []) {
  const files = loadIndex();
  const dirs = ROUTE_DIRS[route] || [];
  const found = [];
  for (const raw of needles) {
    const n = String(raw || '').trim();
    if (n.length < 3 || /^[\d.\s%]+$/.test(n) || GENERIC.has(n.toLowerCase())) continue;
    // Whole-word match: "Died" must not hit "totalMatchesAutoDied".
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRe(n)}(?![A-Za-z0-9_])`);
    const hits = [];
    for (const f of files) {
      f.lines.forEach((line, i) => {
        if (!re.test(line)) return;
        let score = 0;
        if (dirs.some((d) => f.file.startsWith(d))) score += 4;
        if (f.file.startsWith('components/ui/')) score -= 1;
        if (/^lib\/games\/20(2[0-57-9])/.test(f.file)) score -= 3; // other game years
        if (/^\s*(\/\/|\*)/.test(line)) score -= 2; // comments
        hits.push({ at: `${f.file}:${i + 1}`, file: f.file, score });
      });
    }
    hits.sort((a, b) => b.score - a.score);
    for (const h of hits.slice(0, 2)) if (!found.some((x) => x.at === h.at)) found.push(h);
    if (found.length >= 2) break;
  }
  for (const pat of extra) {
    for (const h of [...found]) {
      const f = files.find((x) => x.file === h.file);
      const i = f?.lines.findIndex((l) => l.includes(pat));
      if (i >= 0 && !found.some((x) => x.at === `${f.file}:${i + 1}`)) found.unshift({ at: `${f.file}:${i + 1}`, file: f.file, score: 9 });
    }
  }
  return found.slice(0, 3).map((h) => h.at);
}

/** Every file:line containing one of the literal code patterns (optionally only under some paths). */
export function codeSearch(patterns, under = null, max = 4) {
  const out = [];
  for (const f of loadIndex()) {
    if (under && !under.some((u) => f.file.startsWith(u))) continue;
    if (/^lib\/games\/20(2[0-57-9])/.test(f.file)) continue;
    f.lines.forEach((line, i) => { if (patterns.some((p) => line.includes(p))) out.push(`${f.file}:${i + 1}`); });
  }
  return out.slice(0, max);
}

/** shadcn/base-ui components mark their root with data-slot; map that to the component file. */
export function componentHint(selector) {
  const slots = [...String(selector || '').matchAll(/data-slot=([a-z-]+)/g)].map((m) => m[1]);
  for (const s of slots.reverse()) {
    const base = s.split('-')[0];
    for (const cand of [s, base]) {
      const p = `components/ui/${cand}.tsx`;
      if (fs.existsSync(path.join(REPO_ROOT, p))) return p;
    }
  }
  return null;
}
