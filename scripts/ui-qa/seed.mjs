#!/usr/bin/env node
// Deterministic test data for UI QA. Writes to the LOCAL Firebase emulators only,
// and refuses to run (exit 1) unless every emulator host is local and answering.
//
//   npm run ui:seed                                   # all scenarios
//   npm run ui:seed -- --scenario mid                 # one scenario (or a comma list)
//   npm run ui:seed -- --pit none --photos none       # override pit/photo coverage
//   npm run ui:seed -- --scenario mid --event 2025wasam   # apply "mid" to another imported event's schedule
//   npm run ui:seed -- --reset                        # wipe the emulators' Firestore/Auth/Storage first
//
// Scenarios (each lives in its own event, so all three can be visited in one UI run):
//   empty  2026uiqaempty  Event imported before the schedule is out: roster team docs with names,
//                         no matches, event.teams = [] (add-event.ts derives teams from matches).
//   early  2026uiqaearly  Synthetic 30-team pool, 60-qual schedule, 6 quals played and scouted,
//                         pit data for about a third of teams, no photos.
//   mid    2026wasam      The real 58-qual 2026wasam schedule (fixtures/2026wasam.json), 40 played.
//                         Realistic spread plus: an exact tie, a zero-scoring team, three unscouted
//                         teams, a roster-only team, no-shows, deaths, fouls, a red and a yellow card,
//                         a substitute, long notes, a long nickname, a team with no nickname, and pit
//                         data with/without photos (landscape, portrait, panorama).
//
// The event is deleted and rewritten each time, so results are the same on every run (only the
// _uiQaSeedRun marker on team docs changes; the UI runner uses it to detect stale server caches).
// Analytics are folded exactly like app/actions/upload-action.ts + lib/games/2026/analytics.ts.
//
// Users (Auth emulator):  test@test.com / test123 (no claims)   admin@test.com / test1234 (admin: true)
// Scouts: 8 roster scouts (uiqa-scout-01..08). Other emulator data is left alone unless --reset.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  requireLocalEmulatorEnv, assertEmulatorResponds, getProjectId, getStorageBucket, inertServiceAccount,
  fail, OUTPUT_ROOT, SEED_MANIFEST,
} from './lib/emulator-env.mjs';

// ---- 1. Safety first: refuse unless every emulator host is local and answering.
const hosts = requireLocalEmulatorEnv();
await assertEmulatorResponds('firestore', hosts.FIRESTORE_EMULATOR_HOST);
await assertEmulatorResponds('auth', hosts.FIREBASE_AUTH_EMULATOR_HOST);
await assertEmulatorResponds('storage', hosts.FIREBASE_STORAGE_EMULATOR_HOST);

// Only now load the Admin SDK, with a credential that cannot authenticate anywhere real.
const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const { getAuth } = await import('firebase-admin/auth');
const { getStorage } = await import('firebase-admin/storage');

const PROJECT_ID = getProjectId();
const BUCKET = getStorageBucket();
const app = initializeApp({ projectId: PROJECT_ID, storageBucket: BUCKET, credential: cert(inertServiceAccount(PROJECT_ID)) }, 'ui-qa-seed');
const db = getFirestore(app);
const auth = getAuth(app);
const storage = getStorage(app);
const local = (hp) => `http://${hp.replace('0.0.0.0', '127.0.0.1')}`;

// ---- 2. CLI
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = args[i + 1];
  if (!v || v.startsWith('--')) fail(`--${name} needs a value`);
  return v;
};
if (args.includes('--help') || args.includes('-h')) {
  const text = fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n');
  console.log(text.slice(1, text.findIndex((l) => l.startsWith('import'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}
const ALL_SCENARIOS = ['empty', 'early', 'mid'];
const scenarioArg = opt('scenario', 'all');
const scenarios = scenarioArg === 'all' ? ALL_SCENARIOS : scenarioArg.split(',');
for (const s of scenarios) if (!ALL_SCENARIOS.includes(s)) fail(`unknown scenario "${s}" (use ${ALL_SCENARIOS.join(', ')} or all)`);
const targetEvent = opt('event', null);
if (targetEvent && (scenarios.length !== 1 || scenarios[0] === 'empty')) fail('--event works with exactly one of --scenario early|mid');
const LEVELS = ['none', 'some', 'all'];
const pitOverride = opt('pit', null);
const photoOverride = opt('photos', null);
if (pitOverride && !LEVELS.includes(pitOverride)) fail(`--pit must be one of ${LEVELS.join('|')}`);
if (photoOverride && !LEVELS.includes(photoOverride)) fail(`--photos must be one of ${LEVELS.join('|')}`);
const BASE_SEED = Number(opt('seed', '2026'));
const RESET = args.includes('--reset');

// ---- 3. Deterministic helpers
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashStr = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
function makeRng(label) {
  const rnd = mulberry32(BASE_SEED ^ hashStr(label));
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return { rnd, gauss, pick, shuffle };
}
const iso = (epochSec) => new Date(epochSec * 1000).toISOString();
const byNum = (a, b) => Number(a) - Number(b);

// ---- 4. Fixed fixtures
const RUN_ID = `uiqa-${Date.now().toString(36)}`; // lets the runner tell fresh server renders from cached ones
const WASAM = JSON.parse(fs.readFileSync(new URL('./fixtures/2026wasam.json', import.meta.url), 'utf8'));

// Synthetic team pool for the made-up events: 3-, 4- and 5-digit numbers to exercise widths.
const SYNTHETIC_POOL = ['360', '488', '492', '948', '949', '1294', '1318', '1425', '1540', '1983', '2046', '2412', '2522',
  '2910', '2976', '3049', '3268', '3681', '4089', '4131', '4180', '4469', '4911', '5937', '6350', '7461', '8032', '9036',
  '9442', '10014'];
const ROSTER_ONLY = '10255'; // registered, never on the qual schedule

// Nicknames are invented (test data, not TBA data), except our own team.
const INVENTED = ['Circuit Breakers', 'Gear Grinders', 'Voltage Vultures', 'Torque Titans', 'Bolt Brigade', 'Cyber Coyotes',
  'Iron Owls', 'Sprocket Rockets', 'Quantum Quokkas', 'Servo Sharks', 'Pneumatic Pandas', 'Ratchet Rangers', 'Binary Bison',
  'Kinetic Kestrels', 'Flux Foxes', 'Static Stingrays', 'Hex Bolt Herons', 'Chain Reaction', 'Encoder Eagles', 'Gyro Geckos',
  'Mecha Moose', 'Turbo Turtles', 'Axle Otters', 'Diode Dragons', 'Pulley Pumas', 'Rivet Raccoons', 'Spline Sparrows',
  'Tensor Tigers', 'Widget Wolves', 'Zip Tie Zebras', 'Bearing Bears', 'Cam Lock Cougars', 'Late Registration'];
const LONG_NICKNAME = 'The Remarkably Long-Named Robotics Collective of the Greater Puget Sound';
const NICKNAME_OVERRIDES = { '1983': 'Skunk Works', '10014': LONG_NICKNAME, '9317': LONG_NICKNAME, [ROSTER_ONLY]: 'Late Registration' };
const NO_NICKNAME = new Set(['8248']); // tests the "Team 8248" fallback
const ALL_KNOWN_TEAMS = [...new Set([...SYNTHETIC_POOL, ROSTER_ONLY, ...WASAM.quals.flatMap((m) => [...m.redTeams, ...m.blueTeams])])].sort(byNum);
function teamNames(team) {
  if (NO_NICKNAME.has(team)) return {};
  const nickname = NICKNAME_OVERRIDES[team] || INVENTED[Math.max(0, ALL_KNOWN_TEAMS.indexOf(team)) % (INVENTED.length - 1)];
  return { name: `${nickname} Sponsors & Area High School`, nickname };
}

const SCOUTS = [
  ['uiqa-scout-01', 'Ava Chen'], ['uiqa-scout-02', 'Ben Ortiz'], ['uiqa-scout-03', 'Chloe Park'],
  ['uiqa-scout-04', 'Diego Ramirez'], ['uiqa-scout-05', 'Eli Johnson'], ['uiqa-scout-06', 'Fatima Khan'],
  ['uiqa-scout-07', 'Gus Lee'], ['uiqa-scout-08', 'Alexandria Montgomery-Fitzgerald'],
];

// Claim name: app/actions/rbac.ts checks customClaims.admin; hooks/use-auth.tsx exposes token claims.
const USERS = [
  { email: 'test@test.com', password: 'test123', displayName: 'Test User', admin: false },
  { email: 'admin@test.com', password: 'test1234', displayName: 'UI QA Admin', admin: true },
];

const NOTES = [
  'Fast cycles, shoots from range', 'Got stuck on the bump twice', 'Strong defense, pinned an opponent for 20s',
  'Intake jammed late in teleop', 'Very consistent auto', 'Tipped near the trench, recovered',
  'Slow to line up shots', 'Great driver, avoided contact', 'Missed most shots from the far zone',
  'Brownout in the last 30s', 'Fed partner robot instead of scoring',
];
const LONG_NOTE = 'Robot started in the wrong spot and drove into the hub during auto, then spent most of teleop ' +
  'herding fuel toward its partners instead of shooting. Drive team said a CAN wire came loose after the first ' +
  'collision; they fixed it in the queue but the shooter still under-fired. Worth checking with their pit crew ' +
  'before alliance selection: they look much better on video from Friday.';
const URL_NOTE = 'Video: https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLuiqaVeryLongPlaylistIdThatDoesNotWrapNicely_2026wasam_qm17_blue2';

// ---- 5. Analytics fold: mirrors app/actions/upload-action.ts + lib/games/2026/analytics.ts
function emptyAnalytics() {
  return { matchCount: 0, uptime: { autoDeadCount: 0, teleopDeadCount: 0 }, fouls: { major: 0, minor: 0, yellowCards: 0, redCards: 0 }, notes: [] };
}
function foldReport(a, data) {
  a.matchCount += 1;
  if (data.auto?.died === true) a.uptime.autoDeadCount += 1;
  if (data.teleop?.died === true) a.uptime.teleopDeadCount += 1;
  a.fouls.major += (Number(data.auto?.majorFouls) || 0) + (Number(data.teleop?.majorFouls) || 0);
  a.fouls.minor += (Number(data.auto?.minorFouls) || 0) + (Number(data.teleop?.minorFouls) || 0);
  if (data.endgame?.yellowCard) a.fouls.yellowCards += 1;
  if (data.endgame?.redCard) a.fouls.redCards += 1;
  const n = data.endgame?.notes;
  if (n && n.trim().length > 0) a.notes.push({ title: data.matchSetup.matchKey, content: n.trim() });
  // processAnalytics (2026)
  const autoFuel = data.auto?.fuelScored || 0;
  const teleopFuel = data.teleop?.fuelScored || 0;
  a.totalAutoFuelScored = (a.totalAutoFuelScored || 0) + autoFuel;
  a.totalTeleopFuelScored = (a.totalTeleopFuelScored || 0) + teleopFuel;
  a.totalOverallFuelScored = (a.totalOverallFuelScored || 0) + autoFuel + teleopFuel;
  a.totalMatchesAutoMoved = (a.totalMatchesAutoMoved || 0) + (data.auto?.moved ? 1 : 0);
  a.totalMatchesAutoDied = (a.totalMatchesAutoDied || 0) + (data.auto?.died ? 1 : 0);
  const c = a.matchCount;
  a.avgAutoFuelScored = a.totalAutoFuelScored / c;
  a.avgTeleopFuelScored = a.totalTeleopFuelScored / c;
  a.avgOverallFuelScored = a.totalOverallFuelScored / c;
  a.autoMovedPercentage = (a.totalMatchesAutoMoved / c) * 100;
  a.autoDiedPercentage = (a.totalMatchesAutoDied / c) * 100;
  // calculateMatchPoints (2026)
  a.matchHistory = a.matchHistory || [];
  a.matchHistory.push({ matchKey: data.matchSetup.matchKey, auto: autoFuel, teleop: teleopFuel, endgame: 0, total: autoFuel + teleopFuel });
  return a;
}

// ---- 6. Schedule generation (synthetic events)
function eventStartEpoch(dateStr) {
  // Quals start 09:00 Pacific on day 2 (UTC-8 in early March).
  return Math.floor(new Date(`${dateStr}T09:00:00-08:00`).getTime() / 1000) + 24 * 3600;
}
function generateQuals(eventId, teams, rounds, rng, startEpoch) {
  const perRound = Math.floor(teams.length / 6);
  const matches = [];
  for (let r = 0; r < rounds; r++) {
    const order = rng.shuffle(teams);
    for (let m = 0; m < perRound; m++) {
      const n = matches.length + 1;
      const six = order.slice(m * 6, m * 6 + 6);
      const lunch = n > 30 ? 75 * 60 : 0;
      matches.push({
        matchKey: `${eventId}_qm${n}`, compLevel: 'qm', setNumber: 1, matchNumber: n,
        time: startEpoch + (n - 1) * 7 * 60 + lunch,
        redTeams: six.slice(0, 3), blueTeams: six.slice(3, 6),
      });
    }
  }
  return matches;
}

// ---- 7. Pit data + photos
function pitData(team, rng, scout, updatedAt, eventId) {
  const can = (p) => rng.rnd() < p;
  const row = (pCan, pAuto) => { const c = can(pCan); return { can: c, auto: c && can(pAuto) }; };
  return {
    eventId, teamId: team, year: '2026', updatedAt, scoutId: scout[0], scoutName: scout[1],
    robot: {
      length: rng.pick([26, 27.5, 28, 30, 32]), width: rng.pick([26, 27, 28, 30]), height: rng.pick([20, 24, 28, 36, 42]),
      weight: Math.round(95 + rng.rnd() * 30), driveType: rng.pick(['Swerve', 'Swerve', 'Swerve', 'Tank / West Coast', 'Mecanum']),
      driveMotor: rng.pick(['Kraken X60', 'Kraken X60', 'NEO Vortex', 'NEO', 'Falcon 500']), hopperCapacity: rng.pick([0, 8, 20, 35, 50, 60]),
    },
    capabilities: {
      autoDescription: rng.pick(['', 'Leaves, shoots preload, grabs 8 from the depot.', 'Two-piece from center line, then drives to trench.', 'Just drives forward.']),
      notes: rng.pick(['', 'Very organised pit, spare swerve modules ready.', 'Shooter rebuilt Friday night; not tested yet.', 'Climber is a ratchet winch.']),
      movement: { move: { can: true, auto: can(0.85) }, trench: row(0.7, 0.4), bump: row(0.6, 0.3) },
      shooting: { shoot: row(0.85, 0.6) },
      collection: { floor: row(0.8, 0.5), depot: row(0.6, 0.4), chute: row(0.5, 0.2) },
      climbing: { maxLevel: rng.pick(['No Climb', 'L1', 'L2', 'L3', 'L3']), autoClimb: can(0.2) },
    },
  };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(width, height, paint) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const o = y * (width * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** A cartoon robot photo: floor, chassis, bumpers in alliance colour, wheels, an arm. */
function robotPhoto(team, shape) {
  const [w, h] = shape === 'portrait' ? [360, 480] : shape === 'panorama' ? [800, 200] : [480, 360];
  const seed = hashStr(team);
  const hue = [(seed & 0x7f) + 60, ((seed >> 7) & 0x7f) + 60, ((seed >> 14) & 0x7f) + 60];
  const bumper = seed & 1 ? [200, 40, 40] : [40, 70, 200];
  const cx = w / 2, cy = h * 0.62, bw = Math.min(w * 0.55, h * 0.9), bh = bw * 0.45;
  return png(w, h, (x, y) => {
    if (y > h * 0.8) return [70, 70, 75];
    const inBody = Math.abs(x - cx) < bw / 2 && Math.abs(y - cy) < bh / 2;
    const inBumper = Math.abs(x - cx) < bw / 2 + 8 && Math.abs(y - (cy + bh / 2)) < 10;
    const wheel = [cx - bw / 3, cx + bw / 3].some((wx) => (x - wx) ** 2 + (y - (cy + bh / 2 + 6)) ** 2 < (bh * 0.22) ** 2);
    const arm = Math.abs(x - (cx + bw * 0.15)) < 10 && y < cy && y > cy - bh * 1.4;
    if (wheel) return [25, 25, 25];
    if (inBumper) return bumper;
    if (inBody || arm) return hue;
    return [215 - (y % 40 < 2 ? 15 : 0), 222, 230];
  });
}
async function uploadPhoto(eventId, team, shape) {
  // Same path the pit scout form uses (pit-scout-form.tsx), with a fixed download token.
  const file = storage.bucket(BUCKET).file(`events/${eventId}/pitScout/${team}.png`);
  const token = `uiqa-${eventId}-${team}`;
  await file.save(robotPhoto(team, shape), { resumable: false, metadata: { contentType: 'image/png', metadata: { firebaseStorageDownloadTokens: token } } });
  return `${local(hosts.FIREBASE_STORAGE_EMULATOR_HOST)}/v0/b/${BUCKET}/o/${encodeURIComponent(file.name)}?alt=media&token=${token}`;
}

// ---- 8. Writes
async function commitAll(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    for (const [ref, data] of ops.slice(i, i + 400)) batch.set(ref, data);
    await batch.commit();
  }
}

async function resetEmulators() {
  // Emulator-only REST endpoints: these paths do not exist on production hosts.
  const fsUrl = `${local(hosts.FIRESTORE_EMULATOR_HOST)}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
  const authUrl = `${local(hosts.FIREBASE_AUTH_EMULATOR_HOST)}/emulator/v1/projects/${PROJECT_ID}/accounts`;
  for (const url of [fsUrl, authUrl]) {
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) fail(`reset failed: DELETE ${url} -> ${res.status}`);
  }
  await storage.bucket(BUCKET).deleteFiles({ force: true }).catch(() => {});
  console.log('[seed] reset: emulator Firestore, Auth and Storage wiped');
}

async function passwordWorks(email, password) {
  const url = `${local(hosts.FIREBASE_AUTH_EMULATOR_HOST)}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-only`;
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: false }) });
  return res.ok;
}

async function seedUsersAndScouts() {
  for (const u of USERS) {
    let rec;
    try { rec = await auth.getUserByEmail(u.email); } catch { rec = null; }
    if (!rec) {
      rec = await auth.createUser({ email: u.email, password: u.password, displayName: u.displayName });
    } else if (!(await passwordWorks(u.email, u.password))) {
      // Only touch the password when it's wrong: changing it revokes live sessions.
      await auth.updateUser(rec.uid, { password: u.password });
    }
    const has = rec.customClaims?.admin === true;
    if (has !== u.admin) {
      const claims = { ...(rec.customClaims || {}) };
      if (u.admin) claims.admin = true; else delete claims.admin;
      await auth.setCustomUserClaims(rec.uid, Object.keys(claims).length ? claims : null);
    }
  }
  await commitAll(SCOUTS.map(([id, name]) => [db.collection('scouts').doc(id), { name, createdAt: '2026-03-01T17:00:00.000Z' }]));
}

const SCENARIO_DEFS = {
  empty: { id: '2026uiqaempty', name: 'UI QA Empty — Schedule Not Released', startDate: '2026-03-13', played: 0, pit: 'none', photos: 'none' },
  early: { id: '2026uiqaearly', name: 'UI QA Early — Day 1 Morning', startDate: '2026-03-06', played: 6, rounds: 12, pit: 'some', photos: 'none' },
  mid: { id: WASAM.event.id, name: WASAM.event.name, fixture: WASAM, played: 40, pit: 'some', photos: 'some' },
};

async function loadExistingEvent(eventId) {
  const ref = db.collection('events').doc(eventId);
  const snap = await ref.get();
  if (!snap.exists) fail(`event ${eventId} does not exist in the emulator`);
  const ms = await ref.collection('matches').get();
  const matches = ms.docs.map((d) => {
    const m = d.data();
    return { matchKey: m.matchKey, compLevel: m.compLevel, setNumber: m.setNumber, matchNumber: m.matchNumber, time: m.time, redTeams: m.redTeams || [], blueTeams: m.blueTeams || [] };
  });
  const ts = await ref.collection('teams').get();
  const names = {};
  for (const d of ts.docs) names[d.id] = { name: d.data().name, nickname: d.data().nickname };
  return { eventDoc: snap.data(), matches, names, roster: [...new Set([...(snap.data().teams || []), ...Object.keys(names)])] };
}

async function seedScenario(key) {
  const def = SCENARIO_DEFS[key];
  const rng = makeRng(key);
  const pitLevel = pitOverride || def.pit;
  const photoLevel = photoOverride || def.photos;
  const eventId = targetEvent || def.id;
  const evRef = db.collection('events').doc(eventId);
  let eventDoc, matches, rosterTeams;
  const names = {};

  if (targetEvent) {
    // Reuse an existing (imported) event's schedule and names; replace all scouting data.
    const ex = await loadExistingEvent(eventId);
    ({ eventDoc, matches } = ex);
    rosterTeams = ex.roster;
    Object.assign(names, ex.names);
    await db.recursiveDelete(evRef.collection('scoutStats'));
    await db.recursiveDelete(evRef.collection('teams'));
    // Match docs are rewritten below with set() (no merge), which drops old reports.
  } else {
    await db.recursiveDelete(evRef);
    if (def.fixture) {
      matches = def.fixture.quals.map((m) => ({ ...m }));
      rosterTeams = [...new Set(matches.flatMap((m) => [...m.redTeams, ...m.blueTeams])), ROSTER_ONLY];
    } else if (def.rounds) {
      matches = generateQuals(eventId, SYNTHETIC_POOL, def.rounds, rng, eventStartEpoch(def.startDate));
      rosterTeams = [...SYNTHETIC_POOL];
    } else {
      matches = [];
      rosterTeams = [...SYNTHETIC_POOL, ROSTER_ONLY];
    }
    for (const t of rosterTeams) Object.assign(names, { [t]: teamNames(t) });
    const ev = def.fixture?.event || {};
    const startDate = ev.startDate || def.startDate;
    eventDoc = {
      name: ev.name || def.name, city: ev.city || 'Bellevue', startDate,
      endDate: ev.endDate || new Date(new Date(startDate).getTime() + 2 * 86400e3).toISOString().slice(0, 10),
      // Mirrors app/actions/events/add-event.ts: teams come from the match list.
      teams: [...new Set(matches.flatMap((m) => [...m.redTeams, ...m.blueTeams]))],
      importedAt: '2026-03-01T17:00:00.000Z', importedBy: 'ui-qa-seed',
    };
  }
  await storage.bucket(BUCKET).deleteFiles({ prefix: `events/${eventId}/pitScout/`, force: true }).catch(() => {});

  const quals = matches.filter((m) => m.compLevel === 'qm').sort((a, b) => a.matchNumber - b.matchNumber);
  const played = quals.slice(0, Math.min(def.played, quals.length));
  const scheduledTeams = [...new Set(quals.flatMap((m) => [...m.redTeams, ...m.blueTeams]))];
  const appearances = {};
  for (const m of played) for (const t of [...m.redTeams, ...m.blueTeams]) appearances[t] = (appearances[t] || 0) + 1;

  // Edge cases (mid only), chosen from the scheduled teams deterministically.
  const special = {};
  if (key === 'mid') {
    const s = [...scheduledTeams].sort(byNum);
    const pickN = (i) => s[Math.floor((i * s.length) / 10) % s.length];
    special.unscouted = [pickN(1), pickN(5), pickN(8)];
    special.zero = pickN(3);
    special.noShow = pickN(6);
    special.pitNoMatches = special.unscouted[0];
    // Exact tie: two other teams that have played the same number of matches.
    const taken = new Set([...special.unscouted, special.zero, special.noShow]);
    const free = s.filter((t) => !taken.has(t) && appearances[t] >= 3);
    for (let i = 0; i < free.length && !special.tie; i++) {
      const j = free.findIndex((t, k) => k > i + 2 && appearances[t] === appearances[free[i]]);
      if (j !== -1) special.tie = [free[i], free[j]];
    }
  }
  const specialTeams = new Set([...(special.unscouted || []), ...(special.tie || []), special.zero, special.noShow].filter(Boolean));

  // Team skill model.
  const skill = {};
  for (const t of scheduledTeams) {
    skill[t] = {
      auto: Math.max(0, 1 + 6 * rng.rnd()), tele: Math.max(2, 4 + 34 * rng.rnd() ** 1.4),
      rel: 0.72 + 0.27 * rng.rnd(), foul: rng.rnd(), move: 0.7 + 0.3 * rng.rnd(),
    };
  }
  if (special.zero) Object.assign(skill[special.zero], { auto: 0, tele: 0, rel: 0.35, move: 0.3 });

  // 1) Build every report in match order. 2) Apply the deterministic edge cases.
  // 3) Fold them into analytics in match order, exactly like repeated uploads would.
  const reports = [];
  const playedCount = {};
  let scoutIdx = 0, subDone = false;
  for (const m of played) {
    const teamsInMatch = [...m.redTeams, ...m.blueTeams];
    for (const scheduled of teamsInMatch) {
      if (special.unscouted?.includes(scheduled)) continue; // scouting coverage gap
      const nth = (playedCount[scheduled] = (playedCount[scheduled] || 0) + 1);
      const s = skill[scheduled];
      const scout = SCOUTS[scoutIdx++ % SCOUTS.length];
      let teamId = scheduled;
      let isSubstitute = false;
      if (key === 'mid' && !subDone && m.matchNumber >= 23 && scheduled === m.blueTeams[2] && !specialTeams.has(scheduled)) {
        // The robot on the field wasn't the scheduled one; the scout marked a substitute.
        teamId = scheduledTeams.find((t) => !teamsInMatch.includes(t) && !specialTeams.has(t)) || scheduled;
        isSubstitute = teamId !== scheduled; subDone = true;
      }
      const noShow = scheduled === special.noShow && (nth === 3 || nth === 6);
      const autoDied = !noShow && rng.rnd() > s.rel + 0.15;
      const teleDied = !noShow && rng.rnd() > s.rel + 0.08;
      const moved = !noShow && rng.rnd() < s.move;
      let autoFuel = moved && !autoDied ? Math.max(0, Math.round(s.auto + 1.5 * rng.gauss())) : 0;
      let teleFuel = noShow ? 0 : teleDied ? Math.round(s.tele * 0.3 * rng.rnd()) : Math.max(0, Math.round(s.tele + 6 * rng.gauss()));
      if (scheduled === special.zero) { autoFuel = 0; teleFuel = 0; }
      const foulMaj = rng.rnd() < s.foul * 0.15 ? 1 : 0;
      const foulMin = rng.rnd() < s.foul * 0.5 ? 1 + (rng.rnd() < 0.3 ? 1 : 0) : 0;
      let notes = rng.rnd() < 0.22 ? rng.pick(NOTES) : '';
      if (noShow) notes = 'No show: robot never left the queue.';
      reports.push({
        eventId,
        matchSetup: { matchKey: m.matchKey, scheduledTeamId: scheduled, isSubstitute, substituteTeamId: isSubstitute ? teamId : '', noShow },
        auto: { moved, died: autoDied, majorFouls: 0, minorFouls: rng.rnd() < s.foul * 0.1 ? 1 : 0, fuelScored: autoFuel },
        teleop: { majorFouls: foulMaj, minorFouls: foulMin, died: teleDied, fuelScored: teleFuel },
        endgame: { yellowCard: rng.rnd() < 0.015, redCard: false, notes },
        teamId, year: '2026', scoutId: scout[0], scoutName: scout[1], updatedAt: iso(m.time + 9 * 60),
      });
    }
  }
  const reportsOf = (t) => reports.filter((r) => r.teamId === t);
  if (key === 'mid') {
    if (special.tie) {
      // tie[1] gets tie[0]'s scoring match by match (fouls/notes stay its own).
      const [a, b] = special.tie.map(reportsOf);
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        b[i].auto = { ...b[i].auto, moved: a[i].auto.moved, died: a[i].auto.died, fuelScored: a[i].auto.fuelScored };
        b[i].teleop = { ...b[i].teleop, died: a[i].teleop.died, fuelScored: a[i].teleop.fuelScored };
      }
    }
    // Cards: one red, one yellow, on fixed teams.
    const sorted = [...scheduledTeams].filter((t) => !specialTeams.has(t)).sort(byNum);
    const red = reportsOf(sorted[4])[3];
    if (red) { Object.assign(red.endgame, { redCard: true, yellowCard: false }); red.teleop.majorFouls = 2; }
    const yellow = reportsOf(sorted[9])[1];
    if (yellow) yellow.endgame.yellowCard = true;
    // Long notes on the top scorer, so the team viewer and pre-match notes show them.
    const avg = (t) => { const rs = reportsOf(t); return rs.reduce((n, r) => n + r.auto.fuelScored + r.teleop.fuelScored, 0) / (rs.length || 1); };
    const top = [...new Set(reports.map((r) => r.teamId))].sort((x, y) => avg(y) - avg(x) || byNum(x, y))[0];
    const tr = reportsOf(top);
    if (tr[1]) tr[1].endgame.notes = LONG_NOTE;
    if (tr[3]) tr[3].endgame.notes = URL_NOTE;
  }
  const analytics = {};
  const reportsByMatch = {};
  const scoutCounts = {};
  for (const r of reports) {
    (reportsByMatch[r.matchSetup.matchKey] ||= {})[r.teamId] = r;
    analytics[r.teamId] = foldReport(analytics[r.teamId] || emptyAnalytics(), r);
    scoutCounts[r.scoutId] = (scoutCounts[r.scoutId] || 0) + 1;
  }

  // Pit coverage.
  const rankedByTotal = Object.entries(analytics).sort((a, b) => b[1].avgOverallFuelScored - a[1].avgOverallFuelScored || byNum(a[0], b[0])).map(([t]) => t);
  const pitTeams = new Set();
  const photoShapes = {};
  if (pitLevel !== 'none') {
    for (const t of [...scheduledTeams].sort(byNum)) {
      if (special.unscouted?.includes(t) && t !== special.pitNoMatches) continue;
      if (pitLevel === 'all' || t === special.pitNoMatches || rng.rnd() < (key === 'early' ? 0.35 : 0.62)) pitTeams.add(t);
    }
    if (rankedByTotal[0]) pitTeams.add(rankedByTotal[0]); // the top team always has pit data
  }
  if (photoLevel !== 'none') {
    const shapes = ['landscape', 'portrait', 'landscape', 'panorama'];
    let i = 0;
    for (const t of [...pitTeams].sort(byNum)) {
      const isTop = t === rankedByTotal[0];
      if (photoLevel === 'all' || isTop || rng.rnd() < 0.55) photoShapes[t] = isTop ? 'landscape' : shapes[i++ % shapes.length];
    }
  }

  // Assemble writes.
  const ops = [];
  if (!targetEvent) ops.push([evRef, eventDoc]);
  for (const m of matches) ops.push([evRef.collection('matches').doc(m.matchKey), { ...m, ...(reportsByMatch[m.matchKey] || {}) }]);
  const teamDocs = [...new Set([...rosterTeams, ...Object.keys(analytics)])].sort(byNum);
  const pitScout = SCOUTS[2];
  const pitTime = iso((def.fixture ? quals[0].time : eventStartEpoch(def.startDate || '2026-03-01')) - 20 * 3600);
  for (const t of teamDocs) {
    const doc = { ...(names[t] || {}), eventId, teamId: t, year: '2026', _uiQaSeedRun: RUN_ID };
    for (const k of Object.keys(doc)) if (doc[k] === undefined) delete doc[k];
    if (pitTeams.has(t)) {
      Object.assign(doc, pitData(t, rng, pitScout, pitTime, eventId));
      doc.photoUrl = photoShapes[t] ? await uploadPhoto(eventId, t, photoShapes[t]) : '';
    }
    if (analytics[t]) doc.analytics = analytics[t];
    ops.push([evRef.collection('teams').doc(t), doc]);
  }
  for (const [id, count] of Object.entries(scoutCounts)) {
    const name = SCOUTS.find((s) => s[0] === id)[1];
    ops.push([evRef.collection('scoutStats').doc(id), { name, matchCount: count, updatedAt: iso((played.at(-1)?.time || 0) + 600) }]);
  }
  await commitAll(ops);

  const label = (m) => (m ? { key: m.matchKey, label: `Quals ${m.matchNumber}` } : null);
  const unplayed = quals.slice(played.length);
  const withUnscouted = special.unscouted && unplayed.find((m) => [...m.redTeams, ...m.blueTeams].some((t) => special.unscouted.includes(t)));
  return {
    scenario: key, id: eventId, name: eventDoc.name, reusedExistingEvent: !!targetEvent,
    teamDocs: teamDocs.length, eventTeams: (eventDoc.teams || []).length,
    teamsWithData: Object.keys(analytics).length,
    quals: quals.length, playedQuals: played.length,
    reports: reports.length,
    firstMatch: label(quals[0]),
    nextUnplayedMatch: label(unplayed[0]),
    matchWithUnscoutedTeam: label(withUnscouted),
    teams: {
      top: rankedByTotal[0] || null,
      topHasPhoto: !!photoShapes[rankedByTotal[0]],
      withPitAndPhoto: Object.keys(photoShapes).sort(byNum),
      withPitNoPhoto: [...pitTeams].filter((t) => !photoShapes[t]).sort(byNum),
      scoutedNoPit: rankedByTotal.find((t) => !pitTeams.has(t)) || null,
      unscouted: special.unscouted || [],
      pitButNoMatches: special.pitNoMatches || null,
      zeroScoring: special.zero || null,
      noShow: special.noShow || null,
      tie: special.tie || [],
      tieExact: !!special.tie && analytics[special.tie[0]]?.avgOverallFuelScored === analytics[special.tie[1]]?.avgOverallFuelScored,
      rosterOnly: rosterTeams.filter((t) => !scheduledTeams.includes(t)),
      longNickname: teamDocs.find((t) => names[t]?.nickname === LONG_NICKNAME) || null,
      noNickname: teamDocs.find((t) => !names[t]?.nickname) || null,
    },
    pit: pitLevel, photos: photoLevel,
  };
}

// ---- 9. Run
if (RESET) await resetEmulators();
await seedUsersAndScouts();
const events = [];
for (const s of scenarios) {
  const summary = await seedScenario(s);
  events.push(summary);
  console.log(`[seed] ${s.padEnd(5)} ${summary.id}: ${summary.teamDocs} team docs (${summary.teamsWithData} with match data), ` +
    `${summary.quals} quals (${summary.playedQuals} played, ${summary.reports} reports), pit=${summary.pit} photos=${summary.photos}`);
}

// Merge into the manifest so seeding one scenario keeps the others' entries.
let previous = { events: [] };
try { previous = JSON.parse(fs.readFileSync(SEED_MANIFEST, 'utf8')); } catch {}
const byScenario = Object.fromEntries((previous.events || []).map((e) => [e.scenario, e]));
for (const e of events) byScenario[e.scenario] = { ...e, runId: RUN_ID };
const manifest = {
  runId: RUN_ID, seededAt: new Date().toISOString(), projectId: PROJECT_ID, seed: BASE_SEED,
  users: USERS.map(({ email, password, admin }) => ({ email, password, admin })),
  scouts: SCOUTS.map(([id, name]) => ({ id, name })),
  events: ALL_SCENARIOS.map((s) => byScenario[s]).filter(Boolean),
};
fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
fs.writeFileSync(SEED_MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`[seed] users: ${USERS.map((u) => `${u.email}${u.admin ? ' (admin)' : ''}`).join(', ')}; ${SCOUTS.length} scouts`);
console.log(`[seed] manifest: ${path.relative(process.cwd(), SEED_MANIFEST)}`);
console.log('[seed] next dev caches server reads (unstable_cache). `npm run ui:run` refreshes them; or run `npm run ui:bust-cache`.');
process.exit(0);
