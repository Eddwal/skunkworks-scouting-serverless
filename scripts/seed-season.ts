/**
 * Seeds a fixture event into the Firestore EMULATOR through the real
 * derive() pipeline: schedule, teams, raw reports, then summaries computed by
 * the same store code the server runs. Never writes aggregates directly.
 *
 *   npm run seed:season -- --season 2026 --event 2026demo --teams 30 --coverage 0.85
 *   npm run seed:season -- --season 2025 --event 2025demo --played-through 20
 *
 * Refuses to run without FIRESTORE_EMULATOR_HOST (defaults to 127.0.0.1:8080).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getSeason } from '@/lib/games/seasons';
import { generateEvent } from '@/lib/scouting/fixtures';
import { importReports, refs } from '@/lib/scouting/server/store';

const { values: args } = parseArgs({
  options: {
    season: { type: 'string', default: '2026' },
    event: { type: 'string' },
    teams: { type: 'string', default: '30' },
    matches: { type: 'string', default: '10' },
    coverage: { type: 'string', default: '0.85' },
    'played-through': { type: 'string' },
    seed: { type: 'string' },
    project: { type: 'string' },
  },
});

function projectIdFromEnv(): string {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    const m = /^NEXT_PUBLIC_FIREBASE_PROJECT_ID=(.*)$/m.exec(fs.readFileSync(p, 'utf8'));
    if (m) return m[1].trim().replace(/^"|"$/g, '');
  }
  return 'skunkworks-scouting';
}

async function main() {
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error(`Refusing to seed: FIRESTORE_EMULATOR_HOST=${process.env.FIRESTORE_EMULATOR_HOST} is not a local emulator`);
  }
  const season = getSeason(args.season!);
  const eventId = args.event ?? `${season.year}demo`;
  if (!eventId.startsWith(season.year)) throw new Error(`Event ${eventId} is not a ${season.year} event`);
  const projectId = args.project ?? projectIdFromEnv();

  initializeApp({ projectId });
  const db = getFirestore();

  const ev = generateEvent(season, {
    eventId,
    teams: Number(args.teams),
    matchesPerTeam: Number(args.matches),
    coverage: Number(args.coverage),
    playedThrough: args['played-through'] ? Number(args['played-through']) : undefined,
    seed: args.seed ? Number(args.seed) : undefined,
  });

  const batch = db.batch();
  batch.set(refs.event(db, eventId), {
    name: `${season.name} demo (${eventId})`,
    startDate: '2026-03-01',
    endDate: '2026-03-03',
    city: 'Demo',
    teams: ev.teams,
    importedAt: new Date().toISOString(),
    importedBy: 'seed-season',
  }, { merge: true });
  for (const m of ev.schedule) {
    batch.set(refs.match(db, eventId, m.matchKey), {
      matchKey: m.matchKey,
      compLevel: 'qm',
      matchNumber: m.matchNumber,
      setNumber: 1,
      time: m.time,
      redTeams: m.red,
      blueTeams: m.blue,
      // Fake official result (null for unplayed matches), shaped like TBA's.
      result: ev.results[m.matchKey] ?? null,
    }, { merge: true });
  }
  for (const t of ev.teams) {
    batch.set(refs.event(db, eventId).collection('teams').doc(t), {
      teamId: t,
      eventId,
      name: `Team ${t}`,
      nickname: `Team ${t}`,
      year: season.year,
    }, { merge: true });
  }
  await batch.commit();

  const res = await importReports(db, season, eventId, ev.reports);
  console.log(
    `Seeded ${eventId} (${season.name}) in project ${projectId}: ${ev.teams.length} teams, ` +
      `${ev.schedule.length} matches (${Object.keys(ev.results).length} with results), ${res.reports} reports, ${res.teams} team summaries.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
