import { describe, expect, it } from 'vitest';
import { getSeason } from '@/lib/games/seasons';
import { derive } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { pitClaims, robotFacts } from '@/lib/scouting/pit';
import { watchFor } from '@/lib/scouting/view';
import { usualZone, zoneConflicts } from '@/components/scouting/displays/start-zone-map';
import type { TeamSummary } from '@/lib/scouting/types';

const s2026 = getSeason('2026');
const s2025 = getSeason('2025');

describe('watchFor', () => {
  const ev = generateEvent(s2026, { teams: 18, matchesPerTeam: 10 });
  const { teamSummaries } = derive(ev.reports, s2026, { derivedAt: 'x' });

  it('names failures with their tags, and robots with no data', () => {
    const failed = teamSummaries.find((s) => s.reliability.counts.dead > 0)!;
    const items = watchFor(s2026, [failed.team, '99999'], teamSummaries);
    const died = items.find((i) => i.team === failed.team && i.kind === 'reliability')!;
    expect(died.text).toMatch(new RegExp(`^${failed.team}: died ${failed.reliability.counts.dead} of ${failed.reports}`));
    expect(items.find((i) => i.team === '99999')?.kind).toBe('unscouted');
    // Most important first.
    expect(items.map((i) => i.severity)).toEqual([...items.map((i) => i.severity)].sort((a, b) => a - b));
  });

  it('flags strong defenders only with at least two rated matches', () => {
    const base = teamSummaries[0];
    const fake = (n: number, mean: number): TeamSummary => ({
      ...base,
      team: '42',
      metrics: { ...base.metrics, def_steal: { n, mean, median: mean, min: mean, max: mean, secondBest: null, secondWorst: null, last4: [] } as never },
    });
    expect(watchFor(s2026, ['42'], [fake(3, 4.2)]).some((i) => i.kind === 'defense')).toBe(true);
    expect(watchFor(s2026, ['42'], [fake(1, 5)]).some((i) => i.kind === 'defense')).toBe(false);
  });
});

describe('start zones', () => {
  it('usual zone needs two starts and half the matches', () => {
    expect(usualZone({ team: '1', startZones: { left: 3, right: 1 } })).toBe('left');
    expect(usualZone({ team: '1', startZones: { left: 1 } })).toBeNull();
    expect(usualZone({ team: '1', startZones: { left: 2, center: 2, right: 2 } })).toBeNull();
  });
  it('conflicts are partners with the same usual zone', () => {
    expect(
      zoneConflicts([
        { team: '1', startZones: { center: 5 } },
        { team: '2', startZones: { center: 4, left: 1 } },
        { team: '3', startZones: { left: 4 } },
      ]),
    ).toEqual([{ zone: 'center', teams: ['1', '2'] }]);
  });
});

describe('pit claims', () => {
  it('lists declared capabilities in season order, skipping unanswered ones', () => {
    const claims = pitClaims(s2025, { deepClimb: { can: true }, coralL4: { can: true, auto: true }, floorCoral: { can: false }, junk: true });
    expect(claims).toEqual([
      { label: 'Scores coral on L4', value: 'Yes, in auto too' },
      { label: 'Picks coral off the floor', value: 'No' },
      { label: 'Deep cage climb', value: 'Yes' },
    ]);
    expect(pitClaims(s2025, null)).toEqual([]);
  });
  it('robot facts', () => {
    expect(robotFacts({ driveType: 'swerve', driveMotor: 'Kraken', weight: 118, length: 28, width: 30 })).toEqual(['Swerve (Kraken)', '118 lb', '28 × 30 in']);
    expect(robotFacts({ weight: 'heavy' })).toEqual([]);
  });
});
