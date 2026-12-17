#!/usr/bin/env node
// Local dev stack for UI QA.
//
//   npm run ui:stack         Reuse or start the Auth/Firestore/Storage emulators (from a COPY of
//                            emulator-data) and `next dev`, then stay in the foreground.
//                            Ctrl-C stops only what this command started.
//   npm run ui:bust-cache    Refresh next dev's server data cache (unstable_cache) for the seeded
//                            events, then check the server pages show the latest seed.

import fs from 'node:fs';
import { requireLocalEmulatorEnv, getBaseUrl, SEED_MANIFEST } from './lib/emulator-env.mjs';
import { ensureStack, detectStack, bustDevCache, verifyFreshServerData } from './lib/stack.mjs';

requireLocalEmulatorEnv();
const args = process.argv.slice(2);
const baseUrl = getBaseUrl(args.includes('--base-url') ? args[args.indexOf('--base-url') + 1] : undefined);

if (args.includes('--bust-cache')) {
  const state = await detectStack(baseUrl);
  if (!state.next) { console.error(`[stack] next dev is not answering at ${baseUrl}.`); process.exit(1); }
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(SEED_MANIFEST, 'utf8')); } catch {}
  const ids = manifest?.events?.map((e) => e.id) ?? [];
  const res = await bustDevCache(baseUrl, ids);
  console.log(`[stack] refreshed: ${res.map((r) => `${r.path} (${r.status})`).join(', ')}`);
  if (manifest) {
    const problems = await verifyFreshServerData(baseUrl, manifest);
    if (problems.length) { console.error(`[stack] still stale:\n  ${problems.join('\n  ')}\n  Restart next dev if this persists.`); process.exit(1); }
    console.log(`[stack] server pages show seed run ${manifest.runId}.`);
  }
  process.exit(0);
}

const { started, stop } = await ensureStack({ baseUrl });
if (!started.length) {
  console.log('[stack] Everything was already running; nothing to keep alive.');
  process.exit(0);
}
console.log(`[stack] Started: ${started.join(', ')}. Press Ctrl-C to stop them.`);
const shutdown = async () => { await stop(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
setInterval(() => {}, 1 << 30);
