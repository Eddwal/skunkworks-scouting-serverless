// Detects the local dev stack (Firebase emulators + next dev), starts only the
// pieces that are missing, and refreshes next dev's server-side data cache.
//
// Never runs `npm run emulators`: that script exports on exit into
// ./emulator-data and would overwrite it. We import from a temp COPY instead.

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { REPO_ROOT, OUTPUT_ROOT, getProjectId, parseHostPort } from './emulator-env.mjs';

export const EMULATOR_PORTS = { firestore: 8080, auth: 9099, storage: 9199 };

export function isPortOpen(port, host = '127.0.0.1', timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (open) => { socket.destroy(); resolve(open); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function httpOk(url, timeoutMs = 4000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    return res.status > 0 && res.status < 500;
  } catch {
    return false;
  }
}

async function waitFor(check, { timeoutMs, label, intervalMs = 1000 }) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for ${label}`);
}

function emulatorPorts() {
  // Honour emulators.env / shell overrides so detection matches what the seed uses.
  const pick = (name, fallback) => parseHostPort(process.env[name] || '')?.port || fallback;
  return {
    firestore: pick('FIRESTORE_EMULATOR_HOST', EMULATOR_PORTS.firestore),
    auth: pick('FIREBASE_AUTH_EMULATOR_HOST', EMULATOR_PORTS.auth),
    storage: pick('FIREBASE_STORAGE_EMULATOR_HOST', EMULATOR_PORTS.storage),
  };
}

export async function detectStack(baseUrl) {
  const ports = emulatorPorts();
  const emulators = {};
  for (const [name, port] of Object.entries(ports)) emulators[name] = await isPortOpen(port);
  const next = await httpOk(`${baseUrl}/login`);
  return { emulators, emulatorsUp: Object.values(emulators).every(Boolean), next, ports };
}

/**
 * Makes sure emulators and next dev are up. Reuses whatever is already
 * listening. Returns { started, stop } where stop() kills only what we started.
 */
export async function ensureStack({ baseUrl, log = console.log } = {}) {
  const logDir = path.join(OUTPUT_ROOT, 'stack-logs');
  fs.mkdirSync(logDir, { recursive: true });
  const children = [];
  const state = await detectStack(baseUrl);

  const anyEmu = Object.values(state.emulators).some(Boolean);
  if (state.emulatorsUp) {
    log(`[stack] Reusing running emulators (firestore :${state.ports.firestore}, auth :${state.ports.auth}, storage :${state.ports.storage}).`);
  } else if (anyEmu) {
    throw new Error(`Some emulator ports are taken but not all: ${JSON.stringify(state.emulators)}. ` +
      'Stop the partial stack or start the missing emulators yourself.');
  } else {
    const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['firebase'], { encoding: 'utf8' });
    if (which.status !== 0) throw new Error('firebase CLI not found on PATH (npm i -g firebase-tools). Java is also required for the emulators.');
    const args = ['emulators:start', '--only', 'auth,firestore,storage', '--project', getProjectId()];
    const src = path.join(REPO_ROOT, 'emulator-data');
    if (fs.existsSync(src)) {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'skunkworks-ui-qa-emu-'));
      fs.cpSync(src, copy, { recursive: true });
      args.push(`--import=${copy}`); // a COPY, and no --export-on-exit
      log(`[stack] Starting emulators from a copy of emulator-data: ${copy}`);
    } else {
      log('[stack] Starting emulators with no import (emulator-data/ not found); the seed creates what the UI needs.');
    }
    const out = fs.openSync(path.join(logDir, 'emulators.log'), 'w');
    const child = spawn('firebase', args, { cwd: REPO_ROOT, stdio: ['ignore', out, out] });
    children.push({ name: 'emulators', child });
    await waitFor(async () => (await detectStack(baseUrl)).emulatorsUp, { timeoutMs: 120_000, label: 'Firebase emulators' });
    log('[stack] Emulators ready.');
  }

  const port = new URL(baseUrl).port || '3000';
  if (!state.next && (await isPortOpen(Number(port)))) {
    // Something is listening; a fresh next dev can take a while to compile /login.
    log(`[stack] Port ${port} is open; waiting for ${baseUrl}/login to answer...`);
    await waitFor(() => httpOk(`${baseUrl}/login`, 60_000), { timeoutMs: 120_000, label: `${baseUrl}/login`, intervalMs: 3000 });
    state.next = true;
  }
  if (state.next) {
    log(`[stack] Reusing running next dev at ${baseUrl}.`);
  } else {
    const nextBin = path.join(REPO_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
    const out = fs.openSync(path.join(logDir, 'next-dev.log'), 'w');
    log(`[stack] Starting next dev on :${port} (log: ${path.relative(REPO_ROOT, path.join(logDir, 'next-dev.log'))})`);
    const env = { ...process.env };
    delete env.NODE_ENV; // next dev sets development itself
    const child = spawn(process.execPath, [nextBin, 'dev', '-p', port], { cwd: REPO_ROOT, stdio: ['ignore', out, out], env });
    children.push({ name: 'next dev', child });
    await waitFor(() => httpOk(`${baseUrl}/login`, 60_000), { timeoutMs: 180_000, label: 'next dev', intervalMs: 2000 });
    log('[stack] next dev ready.');
  }

  const stop = async () => {
    for (const { name, child } of children.reverse()) {
      if (child.exitCode !== null) continue;
      child.kill('SIGINT');
      const exited = await new Promise((r) => {
        const t = setTimeout(() => r(false), 15_000);
        child.once('exit', () => { clearTimeout(t); r(true); });
      });
      if (!exited) child.kill('SIGKILL');
      console.log(`[stack] Stopped ${name}.`);
    }
  };
  return { started: children.map((c) => c.name), stop };
}

/**
 * next dev keeps `unstable_cache` results across requests, in memory and in
 * .next/dev/cache/fetch-cache: the layout's events + scouts lists, the
 * per-event teams read by /standings and /team-viewer, and the scout
 * leaderboard (server action). Data written straight to Firestore (the seed)
 * does not invalidate them, and deleting the fetch-cache files is not enough
 * because of the in-memory layer.
 *
 * Supported refresh without a restart (verified in next 16.2.6,
 * dist/server/lib/incremental-cache/index.js, IncrementalCache.get): in dev,
 * a request carrying `Cache-Control: no-cache` (what a browser hard reload
 * sends) skips the cached read for FETCH-kind entries, which is what
 * unstable_cache uses; unstable_cache then runs the function and set() writes the
 * fresh result back. So one such request per cached read refreshes it for
 * every later request too. Dev only: `next start` ignores the header.
 * Server actions (the leaderboard) can't be hit this way; the runner sends the
 * same header on every browser request to the app instead.
 */
export async function bustDevCache(baseUrl, eventIds = []) {
  const paths = ['/dashboard'];
  for (const id of eventIds) {
    const q = encodeURIComponent(id);
    paths.push(`/standings?event=${q}`, `/team-viewer?event=${q}`);
  }
  const results = [];
  for (const p of paths) {
    const res = await fetch(baseUrl + p, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(60_000) });
    await res.text();
    results.push({ path: p, status: res.status });
  }
  return results;
}

/**
 * Confirms the server-rendered pages now reflect the latest seed: every seeded
 * event is in the layout's events list, and the team docs carry this seed
 * run's marker.
 */
export async function verifyFreshServerData(baseUrl, manifest) {
  const problems = [];
  const dash = await (await fetch(`${baseUrl}/dashboard`)).text();
  for (const ev of manifest.events) {
    if (!dash.includes(ev.id)) problems.push(`event ${ev.id} missing from the layout's events list`);
    if (!ev.teamDocs) continue;
    for (const page of ['standings', 'team-viewer']) {
      const html = await (await fetch(`${baseUrl}/${page}?event=${encodeURIComponent(ev.id)}`)).text();
      if (!html.includes(manifest.runId)) problems.push(`/${page}?event=${ev.id} is serving data from before seed run ${manifest.runId}`);
    }
  }
  return problems;
}
