import { describe, expect, it } from 'vitest';
import { getGameConfig } from '@/lib/games';
import { getSeason, getSeasonForEvent, listSeasons, UnknownSeasonError } from '@/lib/games/seasons';
import { CORE_METRIC_IDS, cellHelpers, defineSeason } from '@/lib/scouting/define-season';
import type { CellDef } from '@/lib/scouting/types';

describe('season registry', () => {
  it('registers 2025, 2026 and the 2027 placeholder', () => {
    expect(listSeasons().map((s) => s.year).sort()).toEqual(['2025', '2026', '2027']);
    expect(getSeason('2027').placeholder).toBe(true);
    expect(getSeasonForEvent('2025wasam').name).toBe('Reefscape');
  });

  it('throws for an unknown year instead of falling back to 2026', () => {
    expect(() => getSeason('2024')).toThrow(UnknownSeasonError);
    expect(() => getSeason('')).toThrow(UnknownSeasonError);
    expect(() => getGameConfig('2019')).toThrow(/No season file is registered for 2019/);
  });

  it('still gives the legacy config when no event is chosen', () => {
    expect(getGameConfig(undefined).year).toBe('2026');
  });

  it.each(['2025', '2026', '2027'])('%s has every core metric and unique ids', (year) => {
    const s = getSeason(year);
    const ids = s.metrics.map((m) => m.id);
    for (const id of CORE_METRIC_IDS) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
    // One rating metric per defense dimension, and fouls rank lower-is-better.
    for (const d of s.defense) expect(ids).toContain(`def_${d.id}`);
    expect(s.metrics.find((m) => m.id === 'fouls')?.direction).toBe('lower');
    expect(s.metrics.find((m) => m.id === 'foulPoints')?.direction).toBe('lower');
  });

  it('2025 marks the coral levels comparable for the radar; 2026 has none', () => {
    const radar = (y: string) => getSeason(y).metrics.filter((m) => m.roles?.radar).map((m) => m.id);
    expect(radar('2025')).toEqual(['cell_coralL1', 'cell_coralL2', 'cell_coralL3', 'cell_coralL4']);
    expect(radar('2026')).toEqual([]);
  });
});

const base = {
  year: '2099',
  name: 'Test',
  version: 1,
  endgame: { tiers: [{ id: 'none', label: 'None', points: 0 }] },
  fouls: { minor: 1, major: 2 },
} as const;

describe('defineSeason checks', () => {
  it('rejects duplicate cell ids', () => {
    expect(() =>
      defineSeason({
        ...base,
        cells: [
          { id: 'a', label: 'A', piece: 'p', target: 't', phases: ['auto'], input: 'exact', points: {} },
          { id: 'a', label: 'A2', piece: 'p', target: 't', phases: ['auto'], input: 'exact', points: {} },
        ],
      }),
    ).toThrow(/duplicate cell id "a"/);
  });

  it('rejects points for a phase the cell is not scored in', () => {
    expect(() =>
      defineSeason({
        ...base,
        cells: [{ id: 'a', label: 'A', piece: 'p', target: 't', phases: ['auto'], input: 'exact', points: { teleop: 2 } }],
      }),
    ).toThrow(/points for phase "teleop"/);
  });

  it('requires the first endgame tier to be a 0-point "none"', () => {
    expect(() =>
      defineSeason({ ...base, cells: [], endgame: { tiers: [{ id: 'park', label: 'Park', points: 2 }] } }),
    ).toThrow(/must score 0/);
  });

  it('rejects ids that are not safe document keys', () => {
    expect(() =>
      defineSeason({ ...base, cells: [{ id: 'a.b', label: 'A', piece: 'p', target: 't', phases: ['auto'], input: 'exact', points: {} }] }),
    ).toThrow(/letters, digits and underscores/);
  });

  it('rejects a ranking point that names an unknown metric at runtime too', () => {
    expect(() =>
      defineSeason({
        ...base,
        cells: [],
        // @ts-expect-error -- the compiler catches a metric typo
        rankingPoints: [{ id: 'rp', label: 'RP', kind: 'alliance-threshold', metric: 'pointz', min: 1 }],
      }),
    ).toThrow(/unknown metric "pointz"/);
  });

  it('checks cell ids in formulas at compile time and at load', () => {
    const cells = [{ id: 'x', label: 'X', piece: 'p', target: 't', phases: ['teleop'], input: 'exact', points: { teleop: 1 } }] as const satisfies readonly CellDef[];
    const { made } = cellHelpers(cells);
    // @ts-expect-error -- "y" is not a cell
    expect(() => made('y')).toThrow(/unknown cell "y"/);
  });

  it('lets season metrics be referenced by ranking points and calibration', () => {
    const cells = [{ id: 'x', label: 'X', piece: 'p', target: 't', phases: ['teleop'], input: 'exact', points: { teleop: 1 } }] as const satisfies readonly CellDef[];
    const { made } = cellHelpers(cells);
    const s = defineSeason({
      ...base,
      cells,
      metrics: [{ id: 'xs', label: 'Xs', unit: 'count', phase: 'teleop', direction: 'higher', sample: 'functional', group: 'scoring', value: made('x') }],
      rankingPoints: [{ id: 'rp', label: 'RP', kind: 'alliance-threshold', metric: 'xs', min: 3 }],
      calibration: { entries: [{ label: 'X', keys: ['xCount'], metric: 'cell_x' }] },
    });
    expect(s.metrics.map((m) => m.id)).toContain('xs');
    expect(s.defense.map((d) => d.id)).toEqual(['defense']);
  });
});
