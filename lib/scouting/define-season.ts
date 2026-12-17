import {
  PHASE_IDS,
  type CalibrationDef,
  type CellDef,
  type DefenseDimensionDef,
  type FieldDef,
  type MetricDef,
  type OptionDef,
  type PhaseDef,
  type PhaseId,
  type PitDef,
  type RowInput,
  type RpRule,
  type Season,
  type SeasonPlugin,
  type SupportActionDef,
  type TierDef,
  type ZoneDef,
} from './types';

export const CORE_METRIC_IDS = [
  'points',
  'autoPoints',
  'teleopPoints',
  'endgamePoints',
  'functional',
  'mobility',
  'endgameSuccess',
  'fouls',
  'foulPoints',
] as const;
export type CoreMetricId = (typeof CORE_METRIC_IDS)[number];

export const DEFAULT_PHASES: Record<PhaseId, PhaseDef> = {
  auto: { label: 'Auto', short: 'A', durationSec: 15 },
  teleop: { label: 'Teleop', short: 'T', durationSec: 135 },
  endgame: { label: 'Endgame', short: 'E', durationSec: 20 },
};

export const DEFAULT_FAILURE_TAGS: OptionDef[] = [
  { id: 'intake', label: 'Intake' },
  { id: 'scorer', label: 'Scorer' },
  { id: 'drivetrain', label: 'Drivetrain' },
  { id: 'comms', label: 'Brownout / comms' },
  { id: 'mechanism', label: 'Other mechanism' },
  { id: 'other', label: 'Other' },
];

/** Anchors for a 1–5 rating of defense the robot played. */
export const DEFAULT_DEFENSE_ANCHORS: [string, string, string, string, string] = [
  'Tried, little effect',
  'Slowed them a little',
  'Clearly slowed their scoring',
  'Cut their scoring a lot',
  'Shut them down',
];

export const DEFAULT_DEFENSE: DefenseDimensionDef<'defense'>[] = [
  { id: 'defense', label: 'Defense', anchors: DEFAULT_DEFENSE_ANCHORS },
];

/** Metric id for a cell's per-match made count. */
export const cellMetricId = (cellId: string) => `cell_${cellId}`;
/** Metric id for a defense dimension's rating. */
export const defenseMetricId = (dimId: string) => `def_${dimId}`;
/** Metric id for a support action count. */
export const supportMetricId = (actionId: string) => `sup_${actionId}`;

type Cells<C extends string> = C | readonly C[];

export interface MetricHelpers<C extends string, S extends string> {
  /** Pieces made in these cells (all phases unless given). */
  made: (cells: Cells<C>, phases?: readonly PhaseId[]) => (row: RowInput) => number;
  /** Pieces missed in these cells (cells must track misses). */
  missed: (cells: Cells<C>, phases?: readonly PhaseId[]) => (row: RowInput) => number;
  /** made / (made + missed); null with no attempts. */
  accuracy: (cells: Cells<C>, phases?: readonly PhaseId[]) => (row: RowInput) => number | null;
  /** Points from these cells, using the season's point table. */
  cellPoints: (cells: Cells<C>, phases?: readonly PhaseId[]) => (row: RowInput) => number;
  /** A support action's count. */
  support: (id: S) => (row: RowInput) => number;
}

export type SeasonMetricInput<M extends string> = Omit<MetricDef<M>, 'roles'> & { roles?: MetricDef['roles'] };

type MetricRef<C extends string, D extends string, S extends string, M extends string> =
  | CoreMetricId
  | `cell_${C}`
  | `def_${D}`
  | `sup_${S}`
  | M;

type RpRuleOf<Ref extends string> =
  | { id: string; label: string; kind: 'alliance-threshold'; metric: Ref; min: number }
  | { id: string; label: string; kind: 'all-robots'; metric: Ref; min: number }
  | { id: string; label: string; kind: 'per-cell'; metrics: Ref[]; minEach: number; cellsNeeded: number }
  | { id: string; label: string; kind: 'all'; rules: RpRuleOf<Ref>[] };

export interface SeasonInput<
  C extends string,
  T extends string,
  D extends string,
  S extends string,
  M extends string,
> {
  year: string;
  name: string;
  version: number;
  placeholder?: boolean;
  phases?: Partial<Record<PhaseId, Partial<PhaseDef>>>;
  pieces?: OptionDef[];
  cells: readonly CellDef<C>[];
  endgame: { tiers: readonly TierDef<T>[]; scoredInAuto?: boolean };
  field?: FieldDef;
  startZones?: ZoneDef[];
  intakeSources?: OptionDef[];
  supportActions?: readonly SupportActionDef<S>[];
  failureTags?: OptionDef[];
  /** Defense rating dimensions. Default: one "Defense" rating. */
  defense?: readonly DefenseDimensionDef<D>[];
  fouls: { minor: number; major: number };
  /** Auto points for leaving the start zone. Default 0. */
  mobilityPoints?: number;
  /** Season metrics. Build formulas with `cellHelpers(cells)`. */
  metrics?: readonly SeasonMetricInput<M>[];
  rankingPoints?: RpRuleOf<NoInfer<MetricRef<C, D, S, M>>>[];
  calibration?: {
    entries: { label: string; keys: string[]; subtract?: string[]; metric: NoInfer<MetricRef<C, D, S, M>> }[];
    unattributed?: string[];
  };
  pit?: PitDef;
  plugin?: SeasonPlugin;
}

const ID_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

function asList<T>(x: T | readonly T[]): readonly T[] {
  return Array.isArray(x) ? (x as readonly T[]) : [x as T];
}

function assertUnique(kind: string, ids: string[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!ID_RE.test(id)) throw new Error(`Season: ${kind} id "${id}" must be letters, digits and underscores, starting with a letter`);
    if (seen.has(id)) throw new Error(`Season: duplicate ${kind} id "${id}"`);
    seen.add(id);
  }
}

function phaseList(phases?: readonly PhaseId[]): readonly PhaseId[] {
  return phases ?? PHASE_IDS;
}

/**
 * Formula builders for a season's metrics, typed by its cell ids so a typo
 * is a compile error:
 *
 *   const cells = [...] as const satisfies readonly CellDef[];
 *   const { made, accuracy } = cellHelpers(cells);
 */
export function cellHelpers<const C extends string, const S extends string = never>(
  cells: readonly CellDef<C>[],
  _supportIds?: readonly S[],
): MetricHelpers<C, S> {
  void _supportIds; // only types the support ids
  const cellById = new Map<string, CellDef>(cells.map((c) => [c.id, c]));
  const check = (ids: readonly string[]) => {
    for (const id of ids) if (!cellById.has(id)) throw new Error(`Season: metric formula refers to unknown cell "${id}"`);
    return ids;
  };
  const sumCells = (
    ids: readonly string[],
    phases: readonly PhaseId[],
    pick: (v: { made: number; missed: number }, cell: CellDef, phase: PhaseId) => number,
  ) => (row: RowInput) => {
    let total = 0;
    for (const id of ids) {
      const byPhase = row.cells[id];
      const cell = cellById.get(id);
      if (!byPhase || !cell) continue;
      for (const p of phases) {
        const v = byPhase[p];
        if (v) total += pick(v, cell, p);
      }
    }
    return total;
  };
  return {
    made: (c, phases) => sumCells(check(asList(c)), phaseList(phases), (v) => v.made),
    missed: (c, phases) => sumCells(check(asList(c)), phaseList(phases), (v) => v.missed),
    accuracy: (c, phases) => {
      const ids = check(asList(c));
      const made = sumCells(ids, phaseList(phases), (v) => v.made);
      const missed = sumCells(ids, phaseList(phases), (v) => v.missed);
      return (row) => {
        const m = made(row);
        const attempts = m + missed(row);
        return attempts > 0 ? m / attempts : null;
      };
    },
    cellPoints: (c, phases) => sumCells(check(asList(c)), phaseList(phases), (v, cell, p) => v.made * (cell.points[p] ?? 0)),
    support: (id) => (row) => row.support[id] ?? 0,
  };
}

/**
 * Builds a season from its declaration: fills defaults, adds the core metrics
 * every season gets, and checks ids so a typo fails at load rather than
 * silently showing zeros.
 */
export function defineSeason<
  const C extends string,
  const T extends string,
  const D extends string = 'defense',
  const S extends string = never,
  const M extends string = never,
>(input: SeasonInput<C, T, D, S, M>): Season {
  const cells = [...input.cells] as CellDef[];
  const tiers = [...input.endgame.tiers] as TierDef[];
  const defense = [...(input.defense ?? DEFAULT_DEFENSE)] as DefenseDimensionDef[];
  const supportActions = [...(input.supportActions ?? [])] as SupportActionDef[];
  const failureTags = input.failureTags ?? DEFAULT_FAILURE_TAGS;

  assertUnique('cell', cells.map((c) => c.id));
  assertUnique('endgame tier', tiers.map((t) => t.id));
  assertUnique('defense dimension', defense.map((d) => d.id));
  assertUnique('support action', supportActions.map((a) => a.id));
  assertUnique('start zone', (input.startZones ?? []).map((z) => z.id));
  assertUnique('intake source', (input.intakeSources ?? []).map((z) => z.id));
  assertUnique('failure tag', failureTags.map((z) => z.id));

  if (tiers.length === 0) throw new Error('Season: endgame needs at least one tier (the first is "none")');
  if (tiers[0].points !== 0) throw new Error(`Season: the first endgame tier ("${tiers[0].id}") is the "none" tier and must score 0`);

  for (const cell of cells) {
    if (cell.phases.length === 0) throw new Error(`Season: cell "${cell.id}" has no phases`);
    for (const p of Object.keys(cell.points) as PhaseId[]) {
      if (!cell.phases.includes(p)) throw new Error(`Season: cell "${cell.id}" has points for phase "${p}" it can't be scored in`);
    }
  }
  for (const d of defense) {
    if (d.anchors.length !== 5) throw new Error(`Season: defense dimension "${d.id}" needs 5 anchors`);
  }

  const tierIndex = new Map(tiers.map((t, i) => [t.id, i]));
  const helpers = cellHelpers(cells, supportActions.map((a) => a.id));

  const core: MetricDef[] = [
    {
      id: 'points', label: 'Points scored', short: 'Pts', unit: 'pts', phase: 'match', direction: 'higher',
      sample: 'functional', group: 'points', digits: 1, value: (r) => r.points.total,
      description: 'Points this robot scored, from scouted counts and the point table. Fouls not included.',
      roles: { table: true, series: true, tile: true },
    },
    {
      id: 'autoPoints', label: 'Auto points', short: 'Auto', unit: 'pts', phase: 'auto', direction: 'higher',
      sample: 'functional', group: 'points', digits: 1, value: (r) => r.points.auto, roles: { table: true, series: true },
    },
    {
      id: 'teleopPoints', label: 'Teleop points', short: 'Teleop', unit: 'pts', phase: 'teleop', direction: 'higher',
      sample: 'functional', group: 'points', digits: 1, value: (r) => r.points.teleop, roles: { table: true, series: true },
    },
    {
      id: 'endgamePoints', label: 'Endgame points', short: 'End', unit: 'pts', phase: 'endgame', direction: 'higher',
      sample: 'functional', group: 'points', digits: 1, value: (r) => r.points.endgame, roles: { table: true, series: true },
    },
    {
      id: 'functional', label: 'Worked', short: 'Worked', unit: 'rate', phase: 'match', direction: 'higher',
      sample: 'all', group: 'reliability', digits: 0, value: (r) => (r.functional ? 1 : 0),
      description: 'Share of scouted matches where the robot worked (normal or partly broken). No-shows count against it.',
      roles: { table: true, tile: true },
    },
    {
      id: 'mobility', label: 'Left start zone in auto', short: 'Mobility', unit: 'rate', phase: 'auto', direction: 'higher',
      sample: 'played', group: 'scoring', digits: 0, value: (r) => (r.mobility ? 1 : 0), roles: { table: true },
    },
    {
      id: 'endgameSuccess', label: 'Endgame success', short: 'End ok', unit: 'rate', phase: 'endgame', direction: 'higher',
      sample: 'played', group: 'endgame', digits: 0,
      description: 'Share of attempts where the robot reached the tier it tried for.',
      value: (r) => {
        const attempted = tierIndex.get(r.endgame.attempted) ?? 0;
        if (attempted === 0) return null;
        return (tierIndex.get(r.endgame.achieved) ?? 0) >= attempted ? 1 : 0;
      },
      roles: { table: true, tile: true },
    },
    {
      id: 'fouls', label: 'Fouls', short: 'Fouls', unit: 'count', phase: 'match', direction: 'lower',
      sample: 'played', group: 'fouls', digits: 1, value: (r) => r.fouls.minor + r.fouls.major, roles: { table: true },
    },
    {
      id: 'foulPoints', label: 'Foul points given', short: 'Foul pts', unit: 'pts', phase: 'match', direction: 'lower',
      sample: 'played', group: 'fouls', digits: 1, value: (r) => r.foulPointsGiven, roles: { table: true, tile: true },
    },
    ...cells.map<MetricDef>((c) => ({
      id: cellMetricId(c.id), label: c.label, short: c.short ?? c.label, unit: 'count', phase: 'match',
      direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, cell: c.id,
      value: helpers.made(c.id),
      roles: { table: true, series: true, radar: Boolean(c.comparable) },
    })),
    ...supportActions.map<MetricDef>((a) => ({
      id: supportMetricId(a.id), label: a.label, short: a.label, unit: 'count', phase: 'match',
      direction: 'higher', sample: 'functional', group: 'support', digits: 1,
      value: (r) => r.support[a.id] ?? 0, roles: { table: true, series: true },
    })),
    ...defense.map<MetricDef>((d) => ({
      id: defenseMetricId(d.id), label: `${d.label} rating`, short: d.label, unit: 'rating', phase: 'match',
      direction: 'higher', sample: 'played', group: 'defense', digits: 1,
      description: 'Scout rating 1–5, averaged over rated matches only.',
      value: (r) => r.defense.ratings[d.id] ?? null, roles: { table: true, tile: true },
    })),
  ];

  const seasonMetrics = [...(input.metrics ?? [])] as MetricDef[];
  const metrics = [...core, ...seasonMetrics];
  assertUnique('metric', metrics.map((m) => m.id));

  const metricIds = new Set(metrics.map((m) => m.id));
  const checkRef = (where: string, id: string) => {
    if (!metricIds.has(id)) throw new Error(`Season: ${where} refers to unknown metric "${id}"`);
  };
  const checkRule = (rule: RpRule) => {
    if (rule.kind === 'all') rule.rules.forEach(checkRule);
    else if (rule.kind === 'per-cell') rule.metrics.forEach((m) => checkRef(`ranking point "${rule.id}"`, m));
    else checkRef(`ranking point "${rule.id}"`, rule.metric);
  };
  const rankingPoints = (input.rankingPoints ?? []) as RpRule[];
  rankingPoints.forEach(checkRule);
  const calibration: CalibrationDef = {
    entries: (input.calibration?.entries ?? []) as CalibrationDef['entries'],
    unattributed: input.calibration?.unattributed ?? [],
  };
  calibration.entries.forEach((e) => checkRef(`calibration "${e.label}"`, e.metric));

  const phases = Object.fromEntries(
    PHASE_IDS.map((p) => [p, { ...DEFAULT_PHASES[p], ...(input.phases?.[p] ?? {}) }]),
  ) as Record<PhaseId, PhaseDef>;

  return {
    year: input.year,
    name: input.name,
    version: input.version,
    placeholder: input.placeholder,
    phases,
    pieces: input.pieces ?? [],
    cells,
    endgame: { tiers, scoredInAuto: input.endgame.scoredInAuto ?? false },
    field: input.field ?? { aspect: 2 },
    startZones: input.startZones ?? [],
    intakeSources: input.intakeSources ?? [],
    supportActions,
    failureTags,
    defense,
    fouls: input.fouls,
    mobilityPoints: input.mobilityPoints ?? 0,
    metrics,
    rankingPoints,
    calibration,
    pit: input.pit ?? { capabilities: [] },
    plugin: input.plugin,
  };
}

/** Looks a metric up by id, throwing on a typo. */
export function getMetric(season: Season, id: string): MetricDef {
  const m = season.metrics.find((x) => x.id === id);
  if (!m) throw new Error(`Season ${season.year}: unknown metric "${id}"`);
  return m;
}
