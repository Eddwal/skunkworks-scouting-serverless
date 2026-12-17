import { z } from 'zod';
import { CARDS, PHASE_IDS, ROBOT_STATUSES, type PhaseId, type Season } from './types';

/**
 * The raw match report: the only thing scouts produce, and the source of
 * truth for every number on every screen. Immutable once stored, except by
 * an admin correction (which keeps the history).
 */

export const REPORT_SCHEMA_VERSION = 1;

export const COMP_LEVELS = ['qm', 'ef', 'qf', 'sf', 'f'] as const;
export type CompLevel = (typeof COMP_LEVELS)[number];

export const STATIONS = ['red1', 'red2', 'red3', 'blue1', 'blue2', 'blue3'] as const;
export type Station = (typeof STATIONS)[number];

export const REPORT_SOURCES = ['form', 'qr', 'legacy', 'fixture', 'correction'] as const;

const MATCH_KEY_RE = /^(\d{4}[a-z0-9]+)_(qm|ef|qf|sf|f)(\d+)(?:m(\d+))?$/;
const TEAM_RE = /^\d{1,5}[A-Z]?$/;

const count = z.number().int().min(0).max(999);

export const cellCountSchema = z.object({
  made: count,
  missed: count.default(0),
});

export const coreSchema = z.object({
  status: z.enum(ROBOT_STATUSES),
  tipped: z.boolean().default(false),
  troublePhase: z.enum(PHASE_IDS).nullable().default(null),
  failureTags: z.array(z.string()).default([]),
  mobility: z.boolean().default(false),
  startZone: z.string().nullable().default(null),
  endgame: z.object({ attempted: z.string(), achieved: z.string() }),
  fouls: z
    .object({ minor: count.default(0), major: count.default(0), card: z.enum(CARDS).default('none') })
    .default({ minor: 0, major: 0, card: 'none' }),
  intakeSources: z.array(z.string()).default([]),
  defense: z
    .object({
      /** dimension id -> 1..5, or null for "not rated". A missing key also means not rated. */
      ratings: z.record(z.string(), z.number().int().min(1).max(5).nullable()).default({}),
      playedOn: z.string().regex(TEAM_RE).nullable().default(null),
      wasDefended: z.boolean().default(false),
    })
    .default({ ratings: {}, playedOn: null, wasDefended: false }),
  note: z.string().max(500).default(''),
});

export const burstSchema = z.object({
  cell: z.string(),
  phase: z.enum(PHASE_IDS),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  estimate: count,
});

export const bodySchema = z.object({
  /** cells[cellId][phase] = { made, missed } */
  cells: z.record(z.string(), z.partialRecord(z.enum(PHASE_IDS), cellCountSchema)).default({}),
  support: z.record(z.string(), count).default({}),
  /** Timed windows from BurstTimer; their estimates are already summed into `cells`. */
  bursts: z.array(burstSchema).default([]),
  /** Plug-in data and anything carried over from older payloads. */
  extra: z.record(z.string(), z.unknown()).default({}),
});

export const reportSchema = z
  .object({
    schemaVersion: z.literal(REPORT_SCHEMA_VERSION),
    eventId: z.string().min(1),
    /** TBA match key, e.g. "2026wasam_qm12" or "2026wasam_sf2m1". */
    matchKey: z.string().regex(MATCH_KEY_RE, 'Not a match key like 2026wasam_qm12'),
    station: z.enum(STATIONS).nullable().default(null),
    /** Team actually on the field. */
    team: z.string().regex(TEAM_RE),
    /** Team the schedule listed, when a substitute played instead. */
    scheduledTeam: z.string().regex(TEAM_RE).nullable().default(null),
    /** Roster scout id; "unknown" only for old payloads that had none. */
    scoutId: z.string().min(1),
    recordedAt: z.string().min(1),
    appVersion: z.string().default('unknown'),
    season: z.string().regex(/^\d{4}$/),
    seasonVersion: z.number().int().min(0),
    source: z.enum(REPORT_SOURCES).default('form'),
    core: coreSchema,
    body: bodySchema.default({ cells: {}, support: {}, bursts: [], extra: {} }),
  })
  .superRefine((r, ctx) => {
    if (!r.matchKey.startsWith(`${r.eventId}_`)) {
      ctx.addIssue({ code: 'custom', path: ['matchKey'], message: `Match ${r.matchKey} is not in event ${r.eventId}` });
    }
  });

export type Report = z.infer<typeof reportSchema>;
export type ReportInput = z.input<typeof reportSchema>;
export type ReportCore = Report['core'];
export type ReportBody = Report['body'];

/**
 * The report schema plus checks against one season's vocabulary: every cell,
 * phase, tier, zone, tag and rating dimension must be one the season declares.
 */
export function buildReportSchema(season: Season) {
  const cells = new Map(season.cells.map((c) => [c.id, c]));
  const tiers = new Set(season.endgame.tiers.map((t) => t.id));
  const zones = new Set(season.startZones.map((z) => z.id));
  const tags = new Set(season.failureTags.map((t) => t.id));
  const intake = new Set(season.intakeSources.map((t) => t.id));
  const dims = new Set(season.defense.map((d) => d.id));
  const support = new Set(season.supportActions.map((a) => a.id));

  return reportSchema.superRefine((r, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    if (r.season !== season.year) issue(['season'], `Report is for ${r.season}, not ${season.year}`);
    if (!r.matchKey.startsWith(season.year)) issue(['matchKey'], `Match ${r.matchKey} is not a ${season.year} event`);

    const c = r.core;
    c.failureTags.forEach((t, i) => tags.has(t) || issue(['core', 'failureTags', i], `Unknown failure tag "${t}"`));
    if (c.startZone !== null && !zones.has(c.startZone)) issue(['core', 'startZone'], `Unknown start zone "${c.startZone}"`);
    if (!tiers.has(c.endgame.attempted)) issue(['core', 'endgame', 'attempted'], `Unknown endgame tier "${c.endgame.attempted}"`);
    if (!tiers.has(c.endgame.achieved)) issue(['core', 'endgame', 'achieved'], `Unknown endgame tier "${c.endgame.achieved}"`);
    c.intakeSources.forEach((t, i) => intake.has(t) || issue(['core', 'intakeSources', i], `Unknown intake source "${t}"`));
    for (const d of Object.keys(c.defense.ratings)) {
      if (!dims.has(d)) issue(['core', 'defense', 'ratings', d], `Unknown defense dimension "${d}"`);
    }
    if (c.defense.playedOn !== null && c.defense.playedOn === r.team) {
      issue(['core', 'defense', 'playedOn'], 'A robot cannot defend itself');
    }

    for (const [cellId, byPhase] of Object.entries(r.body.cells)) {
      const cell = cells.get(cellId);
      if (!cell) {
        issue(['body', 'cells', cellId], `Unknown scoring cell "${cellId}"`);
        continue;
      }
      for (const [phase, v] of Object.entries(byPhase ?? {})) {
        if (!cell.phases.includes(phase as PhaseId)) issue(['body', 'cells', cellId, phase], `${cell.label} can't be scored in ${phase}`);
        if (v && v.missed > 0 && !cell.trackMisses) issue(['body', 'cells', cellId, phase, 'missed'], `${cell.label} doesn't track misses`);
      }
    }
    for (const id of Object.keys(r.body.support)) {
      if (!support.has(id)) issue(['body', 'support', id], `Unknown support action "${id}"`);
    }
    r.body.bursts.forEach((b, i) => {
      if (!cells.has(b.cell)) issue(['body', 'bursts', i, 'cell'], `Unknown scoring cell "${b.cell}"`);
      if (b.endSec < b.startSec) issue(['body', 'bursts', i], 'Burst ends before it starts');
    });
  });
}

export interface MatchKeyParts {
  eventId: string;
  compLevel: CompLevel;
  setNumber: number;
  matchNumber: number;
  /** Sortable position: quals first, then each playoff round in order. */
  order: number;
  /** "Q12", "SF3", "SF3-2", "F2". */
  label: string;
}

const LEVEL_ORDER: Record<CompLevel, number> = { qm: 0, ef: 1, qf: 2, sf: 3, f: 4 };

export function parseMatchKey(matchKey: string): MatchKeyParts {
  const m = MATCH_KEY_RE.exec(matchKey);
  if (!m) throw new Error(`Not a match key: ${matchKey}`);
  const compLevel = m[2] as CompLevel;
  const first = Number(m[3]);
  const second = m[4] ? Number(m[4]) : null;
  // TBA: quals are "qm12" (set 1, match 12); playoffs are "sf3m1" (set 3, match 1).
  const setNumber = compLevel === 'qm' ? 1 : first;
  const matchNumber = compLevel === 'qm' ? first : (second ?? 1);
  const order = LEVEL_ORDER[compLevel] * 100000 + setNumber * 100 + matchNumber;
  let label: string;
  if (compLevel === 'qm') label = `Q${matchNumber}`;
  else if (compLevel === 'f') label = `F${matchNumber}`;
  else label = matchNumber === 1 ? `${compLevel.toUpperCase()}${setNumber}` : `${compLevel.toUpperCase()}${setNumber}-${matchNumber}`;
  return { eventId: m[1], compLevel, setNumber, matchNumber, order, label };
}

/** Document id for a report: "qm12_1983". One report per robot per match. */
export function reportId(matchKey: string, team: string): string {
  const i = matchKey.indexOf('_');
  return `${i >= 0 ? matchKey.slice(i + 1) : matchKey}_${team}`;
}

/** Alliance colour of a station. */
export function stationAlliance(station: Station | null): 'red' | 'blue' | null {
  if (!station) return null;
  return station.startsWith('red') ? 'red' : 'blue';
}

/** An empty report body/core for a season, ready to fill in. */
export function emptyCore(season: Season): ReportCore {
  const none = season.endgame.tiers[0].id;
  return {
    status: 'normal',
    tipped: false,
    troublePhase: null,
    failureTags: [],
    mobility: false,
    startZone: null,
    endgame: { attempted: none, achieved: none },
    fouls: { minor: 0, major: 0, card: 'none' },
    intakeSources: [],
    defense: { ratings: {}, playedOn: null, wasDefended: false },
    note: '',
  };
}
