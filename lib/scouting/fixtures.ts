import { deriveMatchRow } from './derive';
import { alliancePoints } from './predict';
import { REPORT_SCHEMA_VERSION, STATIONS, emptyCore, type Report, type Station } from './report';
import type { MatchResult } from './schedule';
import { hashString, seededRandom } from './stats';
import type { PhaseId, RobotStatus, Season } from './types';

/**
 * Deterministic fixture events for any season: a schedule plus raw reports
 * that look like real district scouting (no-shows, robots that die, defense
 * that is mostly "not rated", estimated bulk counts in steps of 5).
 * Fixtures go through the real derive(); nothing writes aggregates directly.
 */

export interface FixtureMatch {
  matchKey: string;
  matchNumber: number;
  red: string[];
  blue: string[];
  /** Unix seconds, spaced 7 minutes apart. */
  time: number;
}

export interface FixtureEvent {
  eventId: string;
  teams: string[];
  schedule: FixtureMatch[];
  /** Scouted reports (coverage applied). */
  reports: Report[];
  /** What really happened in every played robot-match, scouted or not. */
  truth: Report[];
  /** Official-style results for played matches, keyed by match key. */
  results: Record<string, MatchResult>;
  /** Per-team "truth" used to make the reports (for tests and fake TBA results). */
  profiles: Record<string, TeamProfile>;
}

export interface TeamProfile {
  /** Mean count per match for each cell and phase it can be scored in. */
  rates: Record<string, Partial<Record<PhaseId, number>>>;
  /** Miss rate for cells that track misses. */
  missRate: number;
  pNoShow: number;
  pDead: number;
  pPartial: number;
  pDriveOnly: number;
  pMobility: number;
  /** Index of the endgame tier it goes for. */
  endgameTier: number;
  pEndgameSuccess: number;
  pDefends: number;
  defenseSkill: number;
  zone: string | null;
  intake: string[];
  fouls: number;
  support: Record<string, number>;
}

export interface FixtureOptions {
  eventId?: string;
  teams?: number;
  matchesPerTeam?: number;
  /** Share of robot-matches that get a report (real coverage drops toward 0.7). */
  coverage?: number;
  /** Only matches up to this number have been played. */
  playedThrough?: number;
  seed?: number;
  scouts?: number;
}

const NOTES = [
  'Fast cycles, smooth driver',
  'Slow to line up',
  'Dropped pieces a few times',
  'Got stuck on a field element',
  'Played good defense late',
  'Intake jammed mid-match',
  'Lost comms for a few seconds',
  'Very consistent auto',
  'Pinned for a while',
  'Missed endgame by a second',
];

/** Plausible team numbers: stable for a seed, spread like a district. */
function teamNumbers(rand: () => number, n: number): string[] {
  const set = new Set<number>();
  while (set.size < n) set.add(Math.floor(rand() * 9900) + 100);
  return [...set].sort((a, b) => a - b).map(String);
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}

/** Poisson-ish count with mean `mu` (sum of Bernoulli trials, fine for small means). */
function countAround(rand: () => number, mu: number): number {
  if (mu <= 0) return 0;
  const sd = Math.sqrt(mu) * 0.9;
  // Box–Muller
  const u = Math.max(rand(), 1e-9);
  const v = rand();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(0, Math.round(mu + z * sd));
}

export function makeProfile(season: Season, rand: () => number): TeamProfile {
  const strength = rand(); // 0 weak .. 1 strong
  const rates: TeamProfile['rates'] = {};
  // Some teams specialise within a comparable group (an L4 robot vs an L1 robot).
  const specialty = rand();
  season.cells.forEach((cell, i) => {
    const r: Partial<Record<PhaseId, number>> = {};
    const groupBias = cell.comparable ? 0.3 + 1.4 * Math.max(0, 1 - Math.abs(specialty - i / Math.max(1, season.cells.length - 1)) * 2) : 1;
    for (const phase of cell.phases) {
      let base: number;
      if (cell.input === 'estimate' || cell.input === 'burst') base = phase === 'auto' ? 6 + strength * 14 : 15 + strength * 70;
      else if ((cell.points[phase] ?? 0) >= 10) base = strength > 0.55 ? 0.7 : 0.15; // single big action, e.g. an auto climb
      else base = phase === 'auto' ? 0.2 + strength * 1.2 : 0.4 + strength * 3.2;
      r[phase] = base * groupBias * (0.6 + rand() * 0.8);
    }
    rates[cell.id] = r;
  });
  const tiers = season.endgame.tiers.length;
  return {
    rates,
    missRate: 0.15 + rand() * 0.35,
    pNoShow: rand() < 0.15 ? 0.12 : 0.02,
    pDead: 0.02 + (1 - strength) * 0.08,
    pPartial: 0.05 + rand() * 0.08,
    pDriveOnly: 0.01 + rand() * 0.03,
    pMobility: 0.7 + strength * 0.3,
    endgameTier: tiers <= 1 ? 0 : Math.min(tiers - 1, Math.floor(strength * tiers + rand() * 0.8)),
    pEndgameSuccess: 0.55 + strength * 0.4,
    pDefends: rand() < 0.3 ? 0.45 : 0.06,
    defenseSkill: 1 + rand() * 4,
    zone: season.startZones.length ? pick(rand, season.startZones).id : null,
    intake: season.intakeSources.filter(() => rand() < 0.45).map((s) => s.id),
    fouls: 0.2 + rand() * 0.9,
    support: Object.fromEntries(season.supportActions.map((a) => [a.id, rand() < 0.3 ? 5 + rand() * 20 : 0])),
  };
}

function schedule(rand: () => number, eventId: string, teams: string[], matchesPerTeam: number): FixtureMatch[] {
  const total = Math.ceil((teams.length * matchesPerTeam) / 6);
  const out: FixtureMatch[] = [];
  let pool: string[] = [];
  const start = 1767000000; // fixed, so fixtures never depend on the clock
  for (let m = 1; m <= total; m++) {
    const six: string[] = [];
    while (six.length < 6) {
      if (pool.length === 0) pool = [...teams].sort(() => rand() - 0.5);
      const t = pool.shift()!;
      if (!six.includes(t)) six.push(t);
      else pool.push(t);
    }
    out.push({ matchKey: `${eventId}_qm${m}`, matchNumber: m, red: six.slice(0, 3), blue: six.slice(3), time: start + m * 420 });
  }
  return out;
}

function roundTo(n: number, step: number) {
  return Math.max(0, Math.round(n / step) * step);
}

function makeReport(
  season: Season,
  rand: () => number,
  eventId: string,
  match: FixtureMatch,
  team: string,
  station: Station,
  profile: TeamProfile,
  scoutId: string,
  opponents: string[],
): Report {
  const core = emptyCore(season);
  const r = rand();
  let status: RobotStatus = 'normal';
  if (r < profile.pNoShow) status = 'no-show';
  else if (r < profile.pNoShow + profile.pDead) status = 'dead';
  else if (r < profile.pNoShow + profile.pDead + profile.pDriveOnly) status = 'drive-only';
  else if (r < profile.pNoShow + profile.pDead + profile.pDriveOnly + profile.pPartial) status = 'partial';
  core.status = status;

  const cells: Report['body']['cells'] = {};
  const support: Report['body']['support'] = {};
  if (status !== 'no-show') {
    const scale = status === 'normal' ? 1 : status === 'partial' ? 0.6 : status === 'dead' ? rand() * 0.5 : 0;
    if (status === 'dead' || status === 'partial' || status === 'drive-only') {
      core.troublePhase = rand() < 0.25 ? 'auto' : 'teleop';
      core.failureTags = season.failureTags.filter(() => rand() < 0.3).map((t) => t.id).slice(0, 2);
      if (core.failureTags.length === 0 && season.failureTags.length) core.failureTags = [pick(rand, season.failureTags).id];
    }
    core.tipped = rand() < 0.015;
    core.mobility = rand() < profile.pMobility * (status === 'dead' && core.troublePhase === 'auto' ? 0.3 : 1);
    core.startZone = profile.zone && rand() < 0.85 ? profile.zone : season.startZones.length ? pick(rand, season.startZones).id : null;
    for (const cell of season.cells) {
      for (const phase of cell.phases) {
        const mu = (profile.rates[cell.id]?.[phase] ?? 0) * scale;
        let made = countAround(rand, mu);
        if (cell.input === 'estimate' || cell.input === 'burst') made = roundTo(made, 5);
        if ((cell.points[phase] ?? 0) >= 10) made = Math.min(made, 1);
        const missed = cell.trackMisses ? countAround(rand, (made * profile.missRate) / (1 - profile.missRate)) : 0;
        if (made > 0 || missed > 0) (cells[cell.id] ??= {})[phase] = { made, missed };
      }
    }
    for (const a of season.supportActions) {
      const n = roundTo(countAround(rand, (profile.support[a.id] ?? 0) * scale), 5);
      if (n > 0) support[a.id] = n;
    }
    const tiers = season.endgame.tiers;
    if (profile.endgameTier > 0 && status !== 'dead' && rand() < 0.85) {
      const attempted = tiers[profile.endgameTier].id;
      const ok = rand() < profile.pEndgameSuccess * scale;
      const fallback = rand() < 0.5 ? 0 : Math.max(0, profile.endgameTier - 1);
      core.endgame = { attempted, achieved: ok ? attempted : tiers[fallback].id };
    }
    core.intakeSources = profile.intake.filter(() => rand() < 0.8);
    const fouls = countAround(rand, profile.fouls);
    const major = rand() < 0.25 ? Math.min(1, fouls) : 0;
    core.fouls = { minor: fouls - major, major, card: rand() < 0.01 ? 'yellow' : 'none' };
    if (rand() < profile.pDefends) {
      core.defense.playedOn = pick(rand, opponents);
      for (const d of season.defense) {
        // Scouts skip some dimensions: those stay "not rated", never 0.
        if (rand() < 0.7) {
          core.defense.ratings[d.id] = Math.max(1, Math.min(5, Math.round(profile.defenseSkill + (rand() - 0.5) * 1.6)));
        }
      }
    }
    core.defense.wasDefended = rand() < 0.2;
  }
  if (status === 'no-show') core.note = rand() < 0.5 ? 'Not on the field' : '';
  else if (rand() < 0.3 || status !== 'normal') core.note = pick(rand, NOTES);

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    eventId,
    matchKey: match.matchKey,
    station,
    team,
    scheduledTeam: null,
    scoutId,
    recordedAt: new Date((match.time + 300) * 1000).toISOString(),
    appVersion: 'fixture',
    season: season.year,
    seasonVersion: season.version,
    source: 'fixture',
    core,
    body: { cells, support, bursts: [], extra: {} },
  };
}

export function generateEvent(season: Season, opts: FixtureOptions = {}): FixtureEvent {
  const eventId = opts.eventId ?? `${season.year}fixture`;
  const seed = opts.seed ?? hashString(eventId);
  const rand = seededRandom(seed);
  const teams = teamNumbers(rand, opts.teams ?? 24);
  const profiles = Object.fromEntries(teams.map((t) => [t, makeProfile(season, seededRandom(seed ^ hashString(t)))]));
  const sched = schedule(rand, eventId, teams, opts.matchesPerTeam ?? 10);
  const playedThrough = opts.playedThrough ?? sched.length;
  const coverage = opts.coverage ?? 1;
  const scouts = Array.from({ length: opts.scouts ?? 8 }, (_, i) => `scout-${String(i + 1).padStart(2, '0')}`);

  const reports: Report[] = [];
  const truth: Report[] = [];
  const results: Record<string, MatchResult> = {};
  for (const match of sched) {
    if (match.matchNumber > playedThrough) break;
    const seats: [Station, string, string[]][] = [
      ...match.red.map((t, i) => [STATIONS[i], t, match.blue] as [Station, string, string[]]),
      ...match.blue.map((t, i) => [STATIONS[3 + i], t, match.red] as [Station, string, string[]]),
    ];
    const played: Report[] = [];
    seats.forEach(([station, team, opponents], i) => {
      const scout = scouts[(i + match.matchNumber) % scouts.length];
      const report = makeReport(season, rand, eventId, match, team, station, profiles[team], scout, opponents);
      played.push(report);
      truth.push(report);
      if (rand() < coverage) reports.push(report);
    });
    results[match.matchKey] = fakeResult(season, rand, played);
  }
  return { eventId, teams, schedule: sched, reports, truth, results, profiles };
}

/**
 * An official-looking result from what really happened: each alliance scores
 * its robots' points (alliance caps applied) plus the other alliance's fouls, plus a little noise for
 * points no robot can be credited with. Breakdown keys follow the season's
 * calibration map.
 */
function fakeResult(season: Season, rand: () => number, played: Report[]): MatchResult {
  const rows = played.map((r) => deriveMatchRow(r, season));
  const side = (alliance: 'red' | 'blue') => rows.filter((r) => r.station?.startsWith(alliance));
  const make = (alliance: 'red' | 'blue') => {
    const mine = side(alliance);
    const theirs = side(alliance === 'red' ? 'blue' : 'red');
    const fouls = theirs.reduce((s, r) => s + r.foulPointsGiven, 0);
    const extra = Math.round(rand() * 4);
    const nonFoul = alliancePoints(season, mine) + extra;
    const breakdown: Record<string, number> = { totalPoints: nonFoul + fouls, foulPoints: fouls };
    for (const e of season.calibration.entries) {
      if (e.subtract?.length || e.keys.length !== 1 || e.keys[0] in breakdown) continue;
      breakdown[e.keys[0]] = Math.round(mine.reduce((s, r) => s + (r.values[e.metric] ?? 0), 0));
    }
    return { score: nonFoul + fouls, breakdown };
  };
  const red = make('red');
  const blue = make('blue');
  return { red, blue, winner: red.score > blue.score ? 'red' : blue.score > red.score ? 'blue' : '', actualTime: null };
}
