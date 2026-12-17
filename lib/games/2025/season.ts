import { cellHelpers, defineSeason } from '@/lib/scouting/define-season';
import type { CellDef } from '@/lib/scouting/types';

const cells = [
  { id: 'coralL1', label: 'Coral L1 (trough)', short: 'L1', piece: 'coral', target: 'reef', level: 'L1', phases: ['auto', 'teleop'], input: 'exact', points: { auto: 3, teleop: 2 }, comparable: 'coral' },
  { id: 'coralL2', label: 'Coral L2', short: 'L2', piece: 'coral', target: 'reef', level: 'L2', phases: ['auto', 'teleop'], input: 'exact', points: { auto: 4, teleop: 3 }, comparable: 'coral', capPerAlliance: 12 },
  { id: 'coralL3', label: 'Coral L3', short: 'L3', piece: 'coral', target: 'reef', level: 'L3', phases: ['auto', 'teleop'], input: 'exact', points: { auto: 6, teleop: 4 }, comparable: 'coral', capPerAlliance: 12 },
  { id: 'coralL4', label: 'Coral L4', short: 'L4', piece: 'coral', target: 'reef', level: 'L4', phases: ['auto', 'teleop'], input: 'exact', points: { auto: 7, teleop: 5 }, comparable: 'coral', capPerAlliance: 12 },
  { id: 'algaeProcessor', label: 'Algae in processor', short: 'Proc', piece: 'algae', target: 'processor', phases: ['auto', 'teleop'], input: 'exact', points: { auto: 6, teleop: 6 } },
  { id: 'algaeNet', label: 'Algae in net', short: 'Net', piece: 'algae', target: 'net', phases: ['auto', 'teleop'], input: 'exact', trackMisses: true, points: { auto: 4, teleop: 4 } },
] as const satisfies readonly CellDef[];

const CORAL = ['coralL1', 'coralL2', 'coralL3', 'coralL4'] as const;
const { made, accuracy } = cellHelpers(cells);

/**
 * 2025 REEFSCAPE: countable pieces, scored per level.
 * The "countable, per-level" test case every component must pass.
 *
 * Point values from the 2025 game manual (section 6.4). VERIFY before using
 * this season for real predictions.
 */
export const season2025 = defineSeason({
  year: '2025',
  name: 'Reefscape',
  version: 1,
  phases: {
    auto: { durationSec: 15 },
    teleop: { durationSec: 135 },
    endgame: { label: 'Barge', durationSec: 20 },
  },
  pieces: [
    { id: 'coral', label: 'Coral' },
    { id: 'algae', label: 'Algae' },
  ],
  cells,
  endgame: {
    tiers: [
      { id: 'none', label: 'None', points: 0 },
      { id: 'park', label: 'Park', points: 2 },
      { id: 'shallow', label: 'Shallow cage', points: 6 },
      { id: 'deep', label: 'Deep cage', points: 12 },
    ],
  },
  mobilityPoints: 3,
  fouls: { minor: 2, major: 6 },
  field: { aspect: 690.875 / 317 },
  startZones: [
    { id: 'left', label: 'Left', polygon: [[0, 0], [0.33, 0], [0.33, 0.18], [0, 0.18]] },
    { id: 'center', label: 'Center', polygon: [[0.33, 0], [0.67, 0], [0.67, 0.18], [0.33, 0.18]] },
    { id: 'right', label: 'Right', polygon: [[0.67, 0], [1, 0], [1, 0.18], [0.67, 0.18]] },
  ],
  intakeSources: [
    { id: 'station', label: 'Coral station' },
    { id: 'floorCoral', label: 'Coral off the floor' },
    { id: 'reefAlgae', label: 'Algae off the reef' },
    { id: 'floorAlgae', label: 'Algae off the floor' },
  ],
  metrics: [
    { id: 'autoCoral', label: 'Auto coral', short: 'A coral', unit: 'count', phase: 'auto', direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, value: made(CORAL, ['auto']), roles: { table: true, series: true } },
    { id: 'teleopCoral', label: 'Teleop coral', short: 'T coral', unit: 'count', phase: 'teleop', direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, value: made(CORAL, ['teleop']), roles: { table: true, series: true, tile: true } },
    { id: 'algae', label: 'Algae scored', short: 'Algae', unit: 'count', phase: 'match', direction: 'higher', sample: 'functional', group: 'scoring', digits: 1, value: made(['algaeProcessor', 'algaeNet']), roles: { table: true, series: true } },
    { id: 'netAccuracy', label: 'Net accuracy', short: 'Net %', unit: 'rate', phase: 'match', direction: 'higher', sample: 'functional', group: 'scoring', digits: 0, value: accuracy('algaeNet'), roles: { table: true } },
  ],
  rankingPoints: [
    {
      id: 'auto', label: 'Auto RP', kind: 'all',
      rules: [
        { id: 'autoLeave', label: 'All robots leave', kind: 'all-robots', metric: 'mobility', min: 1 },
        { id: 'autoCoral', label: 'Coral scored in auto', kind: 'alliance-threshold', metric: 'autoCoral', min: 1 },
      ],
    },
    // 7 coral on each of the 4 levels; 3 levels when the coopertition bonus is met.
    { id: 'coral', label: 'Coral RP', kind: 'per-cell', metrics: ['cell_coralL1', 'cell_coralL2', 'cell_coralL3', 'cell_coralL4'], minEach: 7, cellsNeeded: 4 },
    { id: 'barge', label: 'Barge RP', kind: 'alliance-threshold', metric: 'endgamePoints', min: 14 },
  ],
  calibration: {
    entries: [
      { label: 'Points (no fouls)', keys: ['totalPoints'], subtract: ['foulPoints'], metric: 'points' },
      { label: 'Auto points', keys: ['autoPoints'], metric: 'autoPoints' },
      { label: 'Barge points', keys: ['endGameBargePoints'], metric: 'endgamePoints' },
      { label: 'Auto coral', keys: ['autoCoralCount'], metric: 'autoCoral' },
      { label: 'Teleop coral', keys: ['teleopCoralCount'], metric: 'teleopCoral' },
      { label: 'Algae in net', keys: ['netAlgaeCount'], metric: 'cell_algaeNet' },
      { label: 'Algae in processor', keys: ['wallAlgaeCount'], metric: 'cell_algaeProcessor' },
    ],
    // Human players throw processor algae into the net, so net counts include shots no robot made.
    unattributed: ['netAlgaeCount'],
  },
  pit: {
    capabilities: [
      { id: 'coralL4', label: 'Scores coral on L4' },
      { id: 'floorCoral', label: 'Picks coral off the floor' },
      { id: 'algaeNet', label: 'Scores algae in the net' },
      { id: 'deepClimb', label: 'Deep cage climb' },
    ],
  },
});
