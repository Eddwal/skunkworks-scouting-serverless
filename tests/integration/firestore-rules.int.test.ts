import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';

const EVENT = 'events/2026rules';
const PIT = { eventId: '2026rules', teamId: '101', scoutId: 'scout-01', capabilities: { auto: true } };

/** Written by the server only (Admin SDK). */
const SERVER_ONLY = [
  EVENT,
  `${EVENT}/matches/2026rules_qm1`,
  `${EVENT}/reports/2026rules_qm1_101_scout-01`,
  `${EVENT}/teamSummaries/101`,
  `${EVENT}/corrections/c1`,
  `${EVENT}/external/101`,
  `${EVENT}/scoutStats/scout-01`,
  'scouts/scout-01',
];
const TEAM = `${EVENT}/teams/101`;
/** No rule mentions these, so nobody may even read them. */
const UNLISTED = [`${EVENT}/voidedReports/r1`, 'users/someone'];

let env: RulesTestEnvironment;
let member: Firestore;
let signedOut: Firestore;

beforeAll(async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
  env = await initializeTestEnvironment({
    // Its own project: rules are loaded per project, so other emulator data keeps its rules.
    projectId: `demo-rules-${Date.now()}`,
    firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') },
  });
  member = env.authenticatedContext('member').firestore() as unknown as Firestore;
  signedOut = env.unauthenticatedContext().firestore() as unknown as Firestore;
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (admin) => {
    const db = admin.firestore() as unknown as Firestore;
    for (const path of [...SERVER_ONLY, ...UNLISTED]) await setDoc(doc(db, path), { value: 1 });
    await setDoc(doc(db, TEAM), { ...PIT, analytics: { matchCount: 3 } });
  });
});

afterAll(() => env.cleanup());

describe('firestore.rules', () => {
  it.each([...SERVER_ONLY, TEAM])('%s: only signed-in members can read', async (path) => {
    await assertSucceeds(getDoc(doc(member, path)));
    await assertFails(getDoc(doc(signedOut, path)));
  });

  it.each(SERVER_ONLY)('%s: members cannot write', async (path) => {
    await assertFails(setDoc(doc(member, path), { value: 2 }));
    await assertFails(setDoc(doc(member, `${path}-new`), { value: 2 }));
    await assertFails(updateDoc(doc(member, path), { value: 2 }));
    await assertFails(deleteDoc(doc(member, path)));
  });

  it.each(UNLISTED)('%s: closed to members', async (path) => {
    await assertFails(getDoc(doc(member, path)));
    await assertFails(setDoc(doc(member, path), { value: 2 }));
  });

  it('pit scouting: members can write the pit fields of a team, and nothing else', async () => {
    await assertSucceeds(setDoc(doc(member, `${EVENT}/teams/102`), { ...PIT, teamId: '102' }));
    await assertSucceeds(updateDoc(doc(member, TEAM), { capabilities: { auto: false } }));
    await assertFails(updateDoc(doc(member, TEAM), { analytics: { matchCount: 99 } }));
    await assertFails(setDoc(doc(member, `${EVENT}/teams/103`), { ...PIT, teamId: '102' })); // Another team's id.
    await assertFails(deleteDoc(doc(member, TEAM)));
  });

  it('signed-out visitors cannot write anything', async () => {
    for (const path of [...SERVER_ONLY, ...UNLISTED]) await assertFails(setDoc(doc(signedOut, path), { value: 2 }));
    await assertFails(setDoc(doc(signedOut, `${EVENT}/teams/102`), { ...PIT, teamId: '102' }));
  });
});
