// Safety rails shared by the UI QA scripts.
//
// Everything under scripts/ui-qa/ must only ever touch the LOCAL Firebase
// emulators and a LOCAL `next dev` server. These helpers hard-fail (exit 1)
// otherwise, before any Firebase SDK is loaded.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

export function fail(message) {
  console.error(`\n[ui-qa] REFUSING TO RUN: ${message}\n`);
  process.exit(1);
}

/** Splits "host:port" / "[::1]:port" / "http://host:port" into { host, port }. */
export function parseHostPort(value) {
  const v = String(value).trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const m = v.match(/^\[([^\]]+)\]:(\d+)$/) || v.match(/^([^:]+):(\d+)$/);
  if (!m) return null;
  return { host: m[1].toLowerCase(), port: Number(m[2]) };
}

export function isLocalHost(host) {
  return LOCAL_HOSTS.has(String(host).toLowerCase().replace(/^\[|\]$/g, ''));
}

/**
 * Requires the *_EMULATOR_HOST variables to be set AND to point at this
 * machine. The Admin SDK talks to production when they are unset, so an unset
 * variable is fatal too. Also pins STORAGE_EMULATOR_HOST (what
 * @google-cloud/storage actually reads) to the same local host.
 */
export function requireLocalEmulatorEnv(names = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  const hosts = {};
  for (const name of names) {
    const raw = process.env[name];
    if (!raw) {
      fail(`${name} is not set. These scripts only write to the local emulators.\n` +
        '  Run them through npm (npm run ui:seed), which loads scripts/ui-qa/emulators.env.');
    }
    const hp = parseHostPort(raw);
    if (!hp) fail(`${name}="${raw}" is not host:port.`);
    if (!isLocalHost(hp.host)) fail(`${name}="${raw}" does not point at localhost.`);
    hosts[name] = `${hp.host === '::1' ? '[::1]' : hp.host}:${hp.port}`;
  }
  if (hosts.FIREBASE_STORAGE_EMULATOR_HOST) {
    const pre = process.env.STORAGE_EMULATOR_HOST;
    if (pre) {
      const hp = parseHostPort(pre);
      if (!hp || !isLocalHost(hp.host)) fail(`STORAGE_EMULATOR_HOST="${pre}" does not point at localhost.`);
    }
    process.env.STORAGE_EMULATOR_HOST = `http://${hosts.FIREBASE_STORAGE_EMULATOR_HOST}`;
  }
  // Never let a service-account key or ADC file reach these scripts.
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  return hosts;
}

/**
 * Service-account fields that can never authenticate against real Google
 * APIs: a throwaway RSA key generated for this process and an unregistered
 * client email. The emulators ignore credentials. Passing this to cert()
 * means that if a call were ever routed to production it would be rejected,
 * instead of silently falling back to gcloud Application Default Credentials.
 * (firebase-admin's Firestore/Storage wrappers only accept cert or ADC
 * credentials, so a custom getAccessToken() object is not an option.)
 */
export function inertServiceAccount(projectId) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return { projectId, clientEmail: 'ui-qa-emulator-only@invalid.example', privateKey };
}

/** Fails unless http://host/ answers like the Firebase emulator it claims to be. */
export async function assertEmulatorResponds(kind, hostPort) {
  const url = `http://${hostPort.replace('0.0.0.0', '127.0.0.1')}/`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  } catch (err) {
    fail(`${kind} emulator is not reachable at ${url} (${err.cause?.code || err.message}).\n` +
      '  Start the stack first: npm run ui:stack');
  }
  const body = await res.text();
  const headerText = [...res.headers.entries()].flat().join(' ');
  const ok =
    (kind === 'firestore' && body.trim() === 'Ok') ||
    (kind === 'auth' && body.includes('authEmulator')) ||
    (kind === 'storage' && /x-firebase-storage-version|x-goog-upload/i.test(headerText));
  if (!ok) fail(`${url} does not look like the ${kind} emulator (status ${res.status}).`);
}

/** Reads one key from .env.local / .env without loading anything else into process.env. */
function readDotEnvKey(name) {
  for (const file of ['.env.local', '.env']) {
    let text;
    try { text = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'); } catch { continue; }
    const line = text.split('\n').find((l) => l.trim().startsWith(`${name}=`));
    if (line) return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  }
  return null;
}

/**
 * Project id the app reads (NEXT_PUBLIC_FIREBASE_PROJECT_ID), so the seed
 * writes into the same emulator namespace the app queries. Falls back to
 * .firebaserc. The emulators run in single-project mode with this id.
 */
export function getProjectId() {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  const fromEnv = readDotEnvKey('NEXT_PUBLIC_FIREBASE_PROJECT_ID');
  if (fromEnv) return fromEnv;
  try {
    const rc = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.firebaserc'), 'utf8'));
    if (rc.projects?.default) return rc.projects.default;
  } catch {}
  return 'skunkworks-scouting';
}

/** Storage bucket the app uploads pit photos to. */
export function getStorageBucket() {
  const fromEnv = readDotEnvKey('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET');
  if (fromEnv) return fromEnv;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'firebase.json'), 'utf8'));
    if (cfg.storage?.bucket) return cfg.storage.bucket;
  } catch {}
  return `${getProjectId()}.firebasestorage.app`;
}

/** Base URL of the app under test; must be local. */
export function getBaseUrl(override) {
  const raw = override || process.env.UI_QA_BASE_URL || 'http://localhost:3000';
  let u;
  try { u = new URL(raw); } catch { fail(`Base URL "${raw}" is not a URL.`); }
  if (!isLocalHost(u.hostname)) fail(`Base URL "${raw}" is not local. The UI routine only runs against next dev on this machine.`);
  return u.origin;
}

export const OUTPUT_ROOT = path.join(REPO_ROOT, 'ui-qa-output');
export const SEED_MANIFEST = path.join(OUTPUT_ROOT, 'seed-manifest.json');
