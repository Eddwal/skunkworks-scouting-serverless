import { defineSeason } from '@/lib/scouting/define-season';

/**
 * 2027 BioCore: placeholder until kickoff.
 *
 * Only the fixed core is collected (status, mobility, start zone, endgame,
 * fouls, defense, notes). On kickoff day, fill this in with the checklist in
 * docs/superpowers/specs/2026-12-16-season-agnostic-core-design.md, then
 * remove `placeholder` and bump `version`.
 */
export const season2027 = defineSeason({
  year: '2027',
  name: 'BioCore',
  version: 0,
  placeholder: true,
  cells: [],
  endgame: { tiers: [{ id: 'none', label: 'None', points: 0 }] },
  fouls: { minor: 0, major: 0 },
  startZones: [
    { id: 'left', label: 'Left', polygon: [[0, 0], [0.33, 0], [0.33, 0.2], [0, 0.2]] },
    { id: 'center', label: 'Center', polygon: [[0.33, 0], [0.67, 0], [0.67, 0.2], [0.33, 0.2]] },
    { id: 'right', label: 'Right', polygon: [[0.67, 0], [1, 0], [1, 0.2], [0.67, 0.2]] },
  ],
});
