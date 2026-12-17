/**
 * Season-agnostic scouting types.
 *
 * Nothing here names a game piece. A season file (lib/games/<year>/season.ts)
 * fills in the vocabulary; everything else (derive, components, dashboards)
 * reads only these shapes.
 */

export const PHASE_IDS = ['auto', 'teleop', 'endgame'] as const;
export type PhaseId = (typeof PHASE_IDS)[number];

export const ROBOT_STATUSES = ['normal', 'partial', 'drive-only', 'dead', 'no-show'] as const;
export type RobotStatus = (typeof ROBOT_STATUSES)[number];

/** Statuses where the robot did its job, so its scoring counts toward "when functional" stats. */
export const FUNCTIONAL_STATUSES: readonly RobotStatus[] = ['normal', 'partial'];

export const STATUS_LABELS: Record<RobotStatus, string> = {
  normal: 'Normal',
  partial: 'Partly broken',
  'drive-only': 'Drive only',
  dead: 'Died',
  'no-show': 'No-show',
};

export const CARDS = ['none', 'yellow', 'red'] as const;
export type Card = (typeof CARDS)[number];

export type Direction = 'higher' | 'lower';
export type InputMode = 'exact' | 'estimate' | 'burst';
/** `rate` values are 0–1 per match and display as a percentage. `rating` is 1–5. */
export type Unit = 'pts' | 'count' | 'rate' | 'rating' | 'sec';
/**
 * Which matches a metric is computed over.
 * - `functional`: played and status normal/partial (scoring "when it works")
 * - `played`: every match except no-shows
 * - `all`: every scouted match, no-shows included (reliability)
 */
export type Sample = 'functional' | 'played' | 'all';
export type MetricGroup = 'points' | 'scoring' | 'support' | 'reliability' | 'endgame' | 'fouls' | 'defense' | 'custom';

export interface OptionDef<Id extends string = string> {
  id: Id;
  label: string;
}

export interface PhaseDef {
  label: string;
  short: string;
  durationSec: number;
  /** Timed sub-periods inside the phase (informational; used by BurstTimer and charts). */
  subPeriods?: { id: string; label: string; startSec: number; endSec: number }[];
}

export interface CellDef<Id extends string = string> {
  id: Id;
  label: string;
  /** Short column/axis label, e.g. "L4". */
  short?: string;
  piece: string;
  target: string;
  level?: string;
  /** Phases the cell can be scored in. Points per phase come from `points`. */
  phases: PhaseId[];
  input: InputMode;
  /** Ask the scout for misses too (costs attention, so it is opt-in). */
  trackMisses?: boolean;
  /** Most an alliance can score in this cell in a match (for predictions). */
  capPerAlliance?: number;
  /** Point value per phase. A phase missing here scores 0. */
  points: Partial<Record<PhaseId, number>>;
  /** Cells sharing a group are in the same unit and may share a radar. */
  comparable?: string;
  /** Shown in CoverageMatrix. Defaults to true. */
  coverage?: boolean;
}

export interface TierDef<Id extends string = string> {
  id: Id;
  label: string;
  points: number;
}

export interface ZoneDef<Id extends string = string> {
  id: Id;
  label: string;
  /** Polygon in field coordinates, 0–1 on both axes, blue alliance wall on the left. */
  polygon: [number, number][];
}

export interface SupportActionDef<Id extends string = string> {
  id: Id;
  label: string;
  input: InputMode;
}

export interface DefenseDimensionDef<Id extends string = string> {
  id: Id;
  label: string;
  /** Written anchor for ratings 1..5, shown on the input. */
  anchors: [string, string, string, string, string];
}

/** The derived per-robot, per-match record. Every chart reads these. */
export interface MatchRow {
  reportId: string;
  eventId: string;
  matchKey: string;
  compLevel: string;
  setNumber: number;
  matchNumber: number;
  /** Sortable position in the event (quals first, then playoffs). */
  order: number;
  /** Short label such as "Q12" or "SF2-1". */
  label: string;
  team: string;
  station: string | null;
  scoutId: string;
  status: RobotStatus;
  played: boolean;
  functional: boolean;
  tipped: boolean;
  troublePhase: PhaseId | null;
  failureTags: string[];
  mobility: boolean;
  startZone: string | null;
  endgame: { attempted: string; achieved: string };
  fouls: { minor: number; major: number; card: Card };
  intakeSources: string[];
  defense: { ratings: Record<string, number | null>; playedOn: string | null; wasDefended: boolean };
  note: string;
  /** cells[cellId][phase] = { made, missed } */
  cells: Record<string, Partial<Record<PhaseId, { made: number; missed: number }>>>;
  support: Record<string, number>;
  /** Points this robot scored, by phase. Never includes foul points. */
  points: Record<PhaseId, number> & { total: number };
  /** Points this robot's fouls gave the other alliance. */
  foulPointsGiven: number;
  /** Values produced by the season plug-in, if any. */
  plugin: Record<string, number | null>;
  /** metricId -> value for this match; null = not applicable. */
  values: Record<string, number | null>;
}

/** What a metric formula sees: a match row before metric values are attached. */
export type RowInput = Omit<MatchRow, 'values'>;

export interface MetricDef<Id extends string = string> {
  id: Id;
  label: string;
  short?: string;
  description?: string;
  unit: Unit;
  phase: PhaseId | 'match';
  direction: Direction;
  sample: Sample;
  group: MetricGroup;
  /** Value for one match; null when it doesn't apply (e.g. defense not rated). */
  value: (row: RowInput) => number | null;
  /** Which aggregate is the headline (ranked, sorted, tiled). Default mean. */
  headline?: 'mean' | 'median';
  digits?: number;
  roles?: {
    /** Column in TeamMetricTable (default true). */
    table?: boolean;
    /** Selectable series in PerMatchChart. */
    series?: boolean;
    /** Tile on the Team page header. */
    tile?: boolean;
    /** Eligible for ConstrainedRadar (needs a comparable group). */
    radar?: boolean;
  };
  /** Cell this metric counts, for coverage and radar views. */
  cell?: string;
}

/** Ranking-point rules as small expressions evaluated over an alliance. */
export type RpRule =
  | {
      id: string;
      label: string;
      kind: 'alliance-threshold';
      /** Alliance sum of this per-match metric must reach `min`. */
      metric: string;
      min: number;
    }
  | {
      id: string;
      label: string;
      kind: 'all-robots';
      /** Every robot's value of this metric must reach `min` (e.g. mobility = 1). */
      metric: string;
      min: number;
    }
  | {
      id: string;
      label: string;
      kind: 'per-cell';
      /** At least `cellsNeeded` of these cell metrics must each reach `minEach` alliance-wide. */
      metrics: string[];
      minEach: number;
      cellsNeeded: number;
    }
  | { id: string; label: string; kind: 'all'; rules: RpRule[] };

export interface CalibrationEntry {
  label: string;
  /** TBA score_breakdown keys (per alliance) summed... */
  keys: string[];
  /** ...minus these keys. */
  subtract?: string[];
  /** ...compared against the alliance sum of this per-match metric. */
  metric: string;
}

export interface CalibrationDef {
  entries: CalibrationEntry[];
  /** Breakdown keys whose points can't be attributed to one robot. */
  unattributed: string[];
}

export interface SeasonPlugin {
  /** Extra per-match values, read by custom metrics through row.plugin. */
  deriveRow?: (row: RowInput, extra: Record<string, unknown>) => Record<string, number | null>;
}

export interface PitDef {
  /** Season capabilities worth asking about (ones that really differ between robots). */
  capabilities: OptionDef[];
}

export interface FieldDef {
  /** Path under /public, optional. Without one a plain outline is drawn. */
  image?: string;
  /** Width / height of the field drawing. */
  aspect: number;
}

export interface Season {
  year: string;
  name: string;
  /** Bump when a change would alter derived numbers; stale summaries show a badge. */
  version: number;
  phases: Record<PhaseId, PhaseDef>;
  pieces: OptionDef[];
  cells: CellDef[];
  endgame: { tiers: TierDef[]; scoredInAuto: boolean };
  field: FieldDef;
  startZones: ZoneDef[];
  intakeSources: OptionDef[];
  supportActions: SupportActionDef[];
  failureTags: OptionDef[];
  defense: DefenseDimensionDef[];
  fouls: { minor: number; major: number };
  /** Auto points for leaving the start zone (the yearly "mobility" bonus). */
  mobilityPoints: number;
  /** Core metrics first, then the season's. */
  metrics: MetricDef[];
  rankingPoints: RpRule[];
  calibration: CalibrationDef;
  pit: PitDef;
  plugin?: SeasonPlugin;
  /** True for a placeholder season with no scoring vocabulary yet. */
  placeholder?: boolean;
}

export interface MetricStats {
  n: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  /** Second-highest value (null below 2 values). */
  secondBest: number | null;
  /** Second-lowest value (null below 2 values). */
  secondWorst: number | null;
  /** Mean of the last 4 values in match order. */
  last4: number;
}

export interface Incident {
  matchKey: string;
  label: string;
  status: RobotStatus;
  tags: string[];
  phase: PhaseId | null;
  tipped: boolean;
}

export interface TeamSummary {
  eventId: string;
  team: string;
  season: string;
  seasonVersion: number;
  derivedAt: string;
  /** Scouted matches, no-shows included. */
  reports: number;
  played: number;
  functional: number;
  noShows: number;
  /** functional / reports; null with no reports. */
  pFunctional: number | null;
  /** metricId -> stats over the metric's sample; null when no data. */
  metrics: Record<string, MetricStats | null>;
  /** metricId -> P(functional) × mean-when-functional, for functional-sample metrics. */
  expected: Record<string, number | null>;
  reliability: {
    counts: Record<RobotStatus, number>;
    tipped: number;
    cards: { yellow: number; red: number };
    failureTags: Record<string, number>;
    incidents: Incident[];
  };
  endgame: {
    tiers: Record<string, { attempted: number; achieved: number }>;
    /** Highest tier achieved at least once. */
    best: string | null;
  };
  startZones: Record<string, number>;
  intakeSources: Record<string, number>;
  defense: {
    playedOn: Record<string, number>;
    defendedMatches: number;
    /** Points when defended vs not, over functional matches. */
    pointsDefended: { n: number; mean: number } | null;
    pointsUndefended: { n: number; mean: number } | null;
  };
  notes: { matchKey: string; label: string; note: string; tags: string[]; status: RobotStatus }[];
  /** Match rows in match order. */
  rows: MatchRow[];
}
