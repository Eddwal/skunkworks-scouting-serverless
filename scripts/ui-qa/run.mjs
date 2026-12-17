#!/usr/bin/env node
// UI QA runner: drives the app with Playwright at tablet sizes, runs automated
// usability checks on every screen, and writes screenshots + a report.
//
//   npm run ui:run                      # all screens, all viewports (uses the running stack, starts what's missing)
//   npm run ui:qa                       # seed first, then run (same flags)
//   npm run ui:run -- --quick           # tablet-landscape only, mid-event scenario only
//   npm run ui:run -- --viewports tablet-portrait --only match-scout,pit-scout
//
// Flags:
//   --viewports a,b      tablet-landscape, tablet-portrait, phone (default: all three; phone is a secondary pass)
//   --scenarios a,b      mid, early, empty (default: all seeded)
//   --only a,b           only screens whose id starts with one of these (e.g. standings,team-viewer,admin)
//   --no-admin           skip the admin screens
//   --browser name       chromium (default) or webkit (closest to iPad Safari)
//   --seed               run the seed first (what `npm run ui:qa` does); extra seed flags: --seed-args "--pit none"
//   --headed             show the browser
//   --keep-stack         don't stop emulators / next dev that this run started
//   --allow-external     don't block requests to non-local hosts (blocked by default)
//   --fail-on level      exit 2 if any issue at or above critical|major|minor
//   --keep N             keep the newest N runs in ui-qa-output/runs (default 5)
//   --base-url URL       default http://localhost:3000 (must be local)
//
// Output: ui-qa-output/runs/<timestamp>/{report.md, report.json, screenshots/<viewport>/*.png}
//         ui-qa-output/latest -> that run. The directory is gitignored.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { requireLocalEmulatorEnv, getBaseUrl, isLocalHost, fail, REPO_ROOT, OUTPUT_ROOT, SEED_MANIFEST } from './lib/emulator-env.mjs';
import { ensureStack, bustDevCache, verifyFreshServerData } from './lib/stack.mjs';
import { collectFindings } from './lib/page-checks.mjs';
import { buildPlan, urlFor } from './lib/flows.mjs';
import { issuesForShot, writeReports, SEVERITIES } from './lib/report.mjs';

// ---------- options ----------
const argv = process.argv.slice(2);
const has = (f) => argv.includes(`--${f}`);
const val = (f, d) => { const i = argv.indexOf(`--${f}`); return i === -1 ? d : argv[i + 1]; };
const list = (f, d) => (val(f, null)?.split(',').map((s) => s.trim()).filter(Boolean)) || d;
if (has('help') || has('h')) {
  const text = fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n');
  console.log(text.slice(1, text.findIndex((l) => l.startsWith('import'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const VIEWPORTS = {
  'tablet-landscape': { width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true, isMobile: false },
  'tablet-portrait': { width: 820, height: 1180, deviceScaleFactor: 2, hasTouch: true, isMobile: false },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true, secondary: true },
};
const quick = has('quick');
const viewportNames = list('viewports', quick ? ['tablet-landscape'] : Object.keys(VIEWPORTS));
for (const v of viewportNames) if (!VIEWPORTS[v]) fail(`unknown viewport "${v}" (${Object.keys(VIEWPORTS).join(', ')})`);
const scenarios = list('scenarios', quick ? ['mid'] : ['mid', 'early', 'empty']);
const only = list('only', null);
const browserName = val('browser', 'chromium');
const failOn = val('fail-on', null);
if (failOn && !SEVERITIES.includes(failOn)) fail(`--fail-on must be one of ${SEVERITIES.join(', ')}`);
const keepRuns = Number(val('keep', '5'));

// ---------- safety ----------
requireLocalEmulatorEnv();
const BASE = getBaseUrl(val('base-url', undefined));

// Known local noise. Keep each entry justified; anything else is reported.
const CONSOLE_ALLOW = [
  // App Check: in dev the SDK uses a debug token, but reCAPTCHA Enterprise / the App Check exchange
  // can't succeed from localhost (and this harness blocks external requests). Every page logs it
  // locally; it is not a UI defect. See QA_REPORT.md #17.
  /appCheck\/recaptcha-error/i,
  /App Check token error/i,
  /AppCheck:/i,
  // Chrome's own message when the harness aborts a blocked external request.
  /Failed to load resource: net::ERR_BLOCKED_BY_CLIENT/i,
];
const REQUEST_ALLOW = [
  // Navigations cancel in-flight RSC prefetches, Firestore Listen/Write long-polls and image loads.
  (r) => /ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(r.failure),
  // Blocked on purpose (see blockExternal below); summarised once in the harness notes.
  (r) => /ERR_BLOCKED_BY_CLIENT|blockedbyclient/i.test(r.failure),
];

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const rel = (p) => path.relative(REPO_ROOT, p);
const harness = [];
const note = (m) => { harness.push(m); console.log(`[ui-qa] ${m}`); };

async function settle(page, waitFor) {
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForFunction(() => {
    const t = document.body?.innerText || '';
    return t.trim().length > 0 && !/Verifying authentication|Redirecting to (login|dashboard)|Loading (Standings|Team Viewer|Dashboard|event|form|matches)/i.test(t);
  }, null, { timeout: 30_000 }).catch(() => {});
  if (waitFor?.selector) await page.locator(waitFor.selector).first().waitFor({ timeout: 15_000 }).catch(() => {});
  if (waitFor?.text) await page.getByText(waitFor.text, { exact: false }).first().waitFor({ timeout: 15_000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
  await sleep(500); // Firestore snapshots and client effects
  // Recharts measures its container (ResizeObserver) before drawing, so a chart can exist with an
  // empty <svg> for a moment. Wait until every chart has drawn axes or marks; a chart that never
  // does is reported by the chart checks.
  await page.waitForFunction(() => [...document.querySelectorAll('[data-slot=chart], .recharts-wrapper')].every((c) =>
    c.querySelector('.recharts-cartesian-axis-tick, .recharts-polar-angle-axis-tick, .recharts-line-dot, .recharts-dot, .recharts-rectangle, .recharts-radar-polygon, .recharts-sector')),
  null, { timeout: 5000, polling: 200 }).catch(() => {});
  await sleep(200);
}

async function loginInPage(page, user) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.locator('#email').waitFor({ timeout: 60_000 });
  await page.fill('#email', user.email);
  await page.fill('#password', user.password);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/dashboard/, { timeout: 60_000 });
  await settle(page);
}

// ---------- main ----------
const t0 = Date.now();
const startedAt = new Date().toISOString();
const stack = await ensureStack({ baseUrl: BASE, log: (m) => console.log(m) });
let exitCode = 0;
// Inside the run, throw instead of exiting, so `finally` can stop what we started.
const abort = (msg) => { throw Object.assign(new Error(msg), { harness: true }); };
try {
  if (has('seed')) {
    const seedArgs = (val('seed-args', '') || '').split(' ').filter(Boolean);
    const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts/ui-qa/seed.mjs'), ...seedArgs], { stdio: 'inherit', env: process.env });
    if (r.status !== 0) abort('seed failed');
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(SEED_MANIFEST, 'utf8')); } catch { abort(`no seed manifest at ${rel(SEED_MANIFEST)}. Run: npm run ui:seed (or npm run ui:qa)`); }

  // Server cache: refresh next dev's unstable_cache entries for the seeded events, then verify.
  await bustDevCache(BASE, manifest.events.map((e) => e.id));
  const stale = await verifyFreshServerData(BASE, manifest);
  if (stale.length) note(`Server pages still stale after the cache refresh (${stale.join('; ')}). Restart next dev if results look old.`);
  else note(`Server cache refreshed; pages show seed run ${manifest.runId}.`);

  const plan = buildPlan(manifest, { scenarios, admin: !has('no-admin') });
  const filter = (items) => (only ? items.filter((i) => only.some((o) => i.id.startsWith(o))) : items);
  const users = { user: manifest.users.find((u) => !u.admin), admin: manifest.users.find((u) => u.admin) };

  const outDir = path.join(OUTPUT_ROOT, 'runs', stamp());
  fs.mkdirSync(outDir, { recursive: true });
  const { chromium, webkit } = await import('playwright');
  const browserType = { chromium, webkit }[browserName];
  if (!browserType) abort('--browser must be chromium or webkit');
  const browser = await browserType.launch({ headless: !has('headed') });
  console.log(`[ui-qa] ${browserName} ${browser.version()}; output ${rel(outDir)}`);

  const blockedHosts = new Set();
  const ignoredConsole = new Map(); // allow-list pattern -> count, reported so the noise stays visible
  const shots = [];

  async function newContext(viewportName, storageState) {
    const vp = VIEWPORTS[viewportName];
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, hasTouch: vp.hasTouch,
      isMobile: browserName === 'chromium' ? vp.isMobile : undefined,
      reducedMotion: 'reduce', // recharts honours it: charts render without animation, so marks are measurable
      serviceWorkers: 'block', // a SW would bypass the routing below and serve stale pages
      storageState, locale: 'en-US', timezoneId: 'America/Los_Angeles',
    });
    ctx.setDefaultTimeout(20_000);
    await ctx.route(() => true, (route) => {
      const req = route.request();
      const u = new URL(req.url());
      if (!/^https?:$/.test(u.protocol)) return route.fallback();
      if (!isLocalHost(u.hostname) && !has('allow-external')) { blockedHosts.add(u.host); return route.abort('blockedbyclient'); }
      // Bypass next dev's server data cache on every page/RSC/server-action request (see lib/stack.mjs).
      if (u.origin === BASE && ['document', 'fetch', 'xhr'].includes(req.resourceType())) {
        return route.fallback({ headers: { ...req.headers(), 'cache-control': 'no-cache' } });
      }
      return route.fallback();
    });
    // The active scout lives in localStorage (hooks/use-scouts.tsx); preselect one so forms are ready.
    await ctx.addInitScript((scoutId) => { try { if (!localStorage.getItem('skunkworks_active_scout')) localStorage.setItem('skunkworks_active_scout', scoutId); } catch {} }, manifest.scouts[0].id);
    return ctx;
  }

  // Log in once per role. Firebase keeps the session in IndexedDB, so the state must include it.
  const states = {};
  for (const role of ['user', 'admin']) {
    if (role === 'admin' && (has('no-admin') || !filter(plan.admin).length)) continue;
    if (role === 'user' && !filter(plan.user).length) continue;
    const ctx = await newContext('tablet-landscape');
    const page = await ctx.newPage();
    try {
      await loginInPage(page, users[role]);
      states[role] = await ctx.storageState({ indexedDB: true });
    } catch (err) {
      note(`Login as ${users[role].email} failed: ${err.message.split('\n')[0]}`);
      await page.screenshot({ path: path.join(outDir, `login-${role}-failed.png`) }).catch(() => {});
    }
    await ctx.close();
  }
  if (!Object.keys(states).length) abort('could not log in with any seeded user; see ui-qa-output for a screenshot');

  for (const viewportName of viewportNames) {
    const vp = VIEWPORTS[viewportName];
    const shotDir = path.join(outDir, 'screenshots', viewportName);
    fs.mkdirSync(shotDir, { recursive: true });
    for (const role of ['user', 'admin']) {
      const items = filter(role === 'admin' ? plan.admin : plan.user);
      if (!items.length || !states[role]) continue;
      const ctx = await newContext(viewportName, states[role]);
      const page = await ctx.newPage();
      let buf = { console: [], pageErrors: [], failedRequests: [] };
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const text = m.text();
        const allowed = CONSOLE_ALLOW.find((re) => re.test(text));
        if (allowed) { ignoredConsole.set(String(allowed), (ignoredConsole.get(String(allowed)) || 0) + 1); return; }
        buf.console.push({ text, location: m.location()?.url ? `${m.location().url}:${m.location().lineNumber}` : '' });
      });
      page.on('pageerror', (e) => buf.pageErrors.push(String(e.stack || e.message || e).split('\n').slice(0, 3).join(' ')));
      page.on('requestfailed', (r) => {
        const rec = { method: r.method(), url: r.url(), failure: r.failure()?.errorText || 'failed' };
        if (!REQUEST_ALLOW.some((fn) => fn(rec))) buf.failedRequests.push(rec);
      });
      page.on('response', (r) => {
        const u = new URL(r.url());
        if (r.status() >= 400 && isLocalHost(u.hostname)) buf.failedRequests.push({ method: r.request().method(), url: r.url(), failure: `HTTP ${r.status()}` });
      });

      for (const item of items) {
        const url = urlFor(BASE, item);
        const capture = async (id, opts = {}) => {
          const scoutingForm = opts.scoutingForm === undefined ? item.scoutingForm : opts.scoutingForm;
          const findings = await page.evaluate(collectFindings, { minTarget: 44, scoutingMinTarget: 48, scoutingFormSelector: scoutingForm || null });
          const fold = path.join(shotDir, `${id}.png`);
          const style = 'nextjs-portal { display: none !important; }'; // dev-tools badge, not part of the app
          await page.screenshot({ path: fold, animations: 'disabled', caret: 'hide', style });
          let full = null;
          if (opts.full !== false && findings.viewport.docH > vp.height + 8) {
            full = path.join(shotDir, `${id}.full.jpg`);
            await page.screenshot({ path: full, fullPage: true, type: 'jpeg', quality: 72, animations: 'disabled', caret: 'hide', style,
              clip: { x: 0, y: 0, width: vp.width, height: Math.min(findings.viewport.docH, 7000) } });
          }
          const shot = {
            id, route: item.route, url: page.url().replace(BASE, ''), viewport: viewportName, role, secondary: !!vp.secondary,
            note: opts.note || item.note || '', event: item.event ? { id: item.event.id, scenario: item.event.scenario, teamsWithData: item.event.teamsWithData } : null,
            expect: opts.expect || item.expect || null, tieTeams: item.tieTeams || null,
            screenshots: { fold: path.relative(outDir, fold), full: full && path.relative(outDir, full) },
            findings, ...buf,
          };
          buf = { console: [], pageErrors: [], failedRequests: [] };
          shot.issues = issuesForShot(shot);
          delete shot.findings.text;
          shots.push(shot);
          const bad = shot.issues.filter((i) => i.severity === 'critical' || i.severity === 'major').length;
          console.log(`[ui-qa] ${viewportName.padEnd(16)} ${id.padEnd(32)} ${shot.issues.length} issues${bad ? ` (${bad} critical/major)` : ''}`);
        };
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
          await settle(page, item.waitFor);
          if (new URL(page.url()).pathname === '/login') {
            note(`${viewportName}: session not restored from storage state; logging in again as ${users[role].email}`);
            await loginInPage(page, users[role]);
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            await settle(page, item.waitFor);
          }
          if (item.kind === 'flow') await item.run(page, capture);
          else await capture(item.id);
        } catch (err) {
          const id = `${item.id}.error`;
          const p = path.join(shotDir, `${id}.png`);
          await page.screenshot({ path: p }).catch(() => {});
          const msg = `${item.kind === 'flow' ? 'Flow' : 'Page'} "${item.id}" stopped: ${err.message.split('\n')[0]}`;
          const shot = { id, route: item.route, url: page.url().replace(BASE, ''), viewport: viewportName, role, secondary: false, screenshots: { fold: path.relative(outDir, p) }, stepErrors: [msg], ...buf, findings: null };
          buf = { console: [], pageErrors: [], failedRequests: [] };
          shot.issues = issuesForShot(shot);
          shots.push(shot);
          console.log(`[ui-qa] ${viewportName.padEnd(16)} ${id.padEnd(32)} FAILED: ${msg}`);
        }
      }
      await ctx.close();
    }
  }
  await browser.close();
  if (ignoredConsole.size) harness.push(`Ignored known-noise console errors: ${[...ignoredConsole].map(([re, n]) => `${re} x${n}`).join(', ')}`);
  if (blockedHosts.size) harness.push(`Blocked requests to external hosts (the harness only talks to localhost): ${[...blockedHosts].sort().join(', ')}`);

  const run = {
    startedAt, durationMs: Date.now() - t0, baseUrl: BASE, browser: browserName, repoRoot: REPO_ROOT, runDir: outDir,
    viewports: viewportNames.map((n) => ({ name: n, ...VIEWPORTS[n] })), seed: { runId: manifest.runId, events: manifest.events.map(({ scenario, id, name, teamsWithData, playedQuals, quals }) => ({ scenario, id, name, teamsWithData, playedQuals, quals })) },
    harness, shots,
  };
  const { issues, counts } = writeReports(outDir, run);

  // latest -> this run; prune old runs.
  const latest = path.join(OUTPUT_ROOT, 'latest');
  try { fs.rmSync(latest, { force: true, recursive: false }); } catch {}
  try { fs.symlinkSync(path.relative(OUTPUT_ROOT, outDir), latest); } catch {}
  const runsDir = path.join(OUTPUT_ROOT, 'runs');
  const old = fs.readdirSync(runsDir).sort().reverse().slice(keepRuns);
  for (const d of old) fs.rmSync(path.join(runsDir, d), { recursive: true, force: true });

  console.log(`\n[ui-qa] ${shots.length} screens, ${Math.round((Date.now() - t0) / 1000)}s. Issues: ${counts.critical} critical, ${counts.major} major, ${counts.minor} minor.`);
  for (const i of issues.filter((x) => x.severity === 'critical' || x.severity === 'major').slice(0, 12)) {
    console.log(`  [${i.severity}] ${i.check} ${i.pages.join(',')}: ${i.message.slice(0, 160)}`);
  }
  console.log(`\n[ui-qa] Report: ${rel(path.join(outDir, 'report.md'))}  (also ${rel(latest)}/report.md)`);
  if (failOn && issues.some((i) => SEVERITIES.indexOf(i.severity) <= SEVERITIES.indexOf(failOn))) exitCode = 2;
} catch (err) {
  console.error(`\n[ui-qa] ${err.harness ? 'Stopped' : 'Crashed'}: ${err.harness ? err.message : err.stack}`);
  exitCode = 1;
} finally {
  if (!has('keep-stack')) await stack.stop();
}
process.exit(exitCode);
