import { cellHelpers, defineSeason } from '@/lib/scouting/define-season';
import type { CellDef } from '@/lib/scouting/types';

const cells = [
  { id: 'fuel', label: 'Fuel in hub', short: 'Fuel', piece: 'fuel', target: 'hub', phases: ['auto', 'teleop'], input: 'estimate', points: { auto: 1, teleop: 1 } },
  { id: 'autoTower', label: 'Auto tower climb', short: 'A tower', piece: 'robot', target: 'tower', level: 'L1', phases: ['auto'], input: 'exact', points: { auto: 15 }, capPerAlliance: 2, coverage: false },
] as const satisfies readonly CellDef[];

const { made, cellPoints } = cellHelpers(cells);

/**
 * 2026 REBUILT: one bulk piece that scouts can only estimate.
 * The "bulk, estimated" test case every component must pass.
 *
 * Values from the 2026 cheat sheet (fuel 1 pt in an active hub; tower
 * L1/L2/L3 = 10/20/30 in teleop, L1 = 15 in auto for up to two robots).
 * Foul values copied from 2025. VERIFY all of them against the manual.
 */
export const season2026 = defineSeason({
  year: '2026',
  name: 'Rebuilt',
  version: 1,
  phases: {
    auto: { durationSec: 20 },
    teleop: {
      durationSec: 110,
      subPeriods: [
        { id: 'transition', label: 'Transition', startSec: 0, endSec: 10 },
        { id: 'shift1', label: 'Shift 1', startSec: 10, endSec: 35 },
        { id: 'shift2', label: 'Shift 2', startSec: 35, endSec: 60 },
        { id: 'shift3', label: 'Shift 3', startSec: 60, endSec: 85 },
        { id: 'shift4', label: 'Shift 4', startSec: 85, endSec: 110 },
      ],
    },
    endgame: { label: 'Tower', durationSec: 30 },
  },
  pieces: [{ id: 'fuel', label: 'Fuel' }],
  cells,
  endgame: {
    scoredInAuto: true,
    tiers: [
      { id: 'none', label: 'None', points: 0 },
      { id: 'L1', label: 'Level 1', points: 10 },
      { id: 'L2', label: 'Level 2', points: 20 },
      { id: 'L3', label: 'Level 3', points: 30 },
    ],
  },
  mobilityPoints: 0,
  fouls: { minor: 2, major: 6 },
  field: { aspect: 651.2 / 317.7 },
  startZones: [
    { id: 'left', label: 'Left', polygon: [[0, 0], [0.33, 0], [0.33, 0.2], [0, 0.2]] },
    { id: 'center', label: 'Center', polygon: [[0.33, 0], [0.67, 0], [0.67, 0.2], [0.33, 0.2]] },
    { id: 'right', label: 'Right', polygon: [[0.67, 0], [1, 0], [1, 0.2], [0.67, 0.2]] },
  ],
  intakeSources: [
    { id: 'floor', label: 'Floor' },
    { id: 'depot', label: 'Depot' },
    { id: 'outpost', label: 'Outpost' },
    { id: 'neutral', label: 'Neutral zone' },
  ],
  supportActions: [{ id: 'feeding', label: 'Fuel fed or passed', input: 'estimate' }],
  defense: [
    { id: 'defendShot', label: 'Defend shot', anchors: ['Got in the way once or twice', 'Made shots harder', 'Clearly cut their shots', 'Most shots blocked or forced away', 'Kept them from shooting'] },
    { id: 'steal', label: 'Steal', anchors: ['Took a little fuel', 'Took some fuel', 'Took a fair amount', 'Took a lot', 'Starved their side'] },
    { id: 'protect', label: 'Protect', anchors: ['Tried to screen', 'Screened a little', 'Clearly kept defenders off', 'Kept defenders off most of the match', 'Partner was never touched'] },
  ],
  metrics: [
    { id: 'autoFuel', label: 'Auto fuel', short: 'A fuel', unit: 'count', phase: 'auto', direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, value: made('fuel', ['auto']), roles: { table: true, series: true } },
    { id: 'teleopFuel', label: 'Teleop fuel', short: 'T fuel', unit: 'count', phase: 'teleop', direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, value: made('fuel', ['teleop']), roles: { table: true, series: true, tile: true } },
    {
      id: 'towerPoints', label: 'Tower points', short: 'Tower', unit: 'pts', phase: 'match', direction: 'higher', sample: 'functional', group: 'endgame', digits: 1,
      value: (r) => r.points.endgame + cellPoints('autoTower')(r), roles: { table: true },
    },
  ],
  rankingPoints: [
    { id: 'energized', label: 'Energized RP', kind: 'alliance-threshold', metric: 'cell_fuel', min: 100 },
    { id: 'supercharged', label: 'Supercharged RP', kind: 'alliance-threshold', metric: 'cell_fuel', min: 360 },
    { id: 'traversal', label: 'Traversal RP', kind: 'alliance-threshold', metric: 'towerPoints', min: 50 },
  ],
  calibration: {
    entries: [
      { label: 'Points (no fouls)', keys: ['totalPoints'], subtract: ['foulPoints'], metric: 'points' },
      { label: 'Auto points', keys: ['autoPoints'], metric: 'autoPoints' },
    ],
    unattributed: [],
  },
  pit: {
    capabilities: [
      { id: 'climbL2', label: 'Climbs to level 2' },
      { id: 'climbL3', label: 'Climbs to level 3' },
      { id: 'autoClimb', label: 'Climbs in auto' },
      { id: 'chute', label: 'Uses the chute' },
    ],
  },
});
