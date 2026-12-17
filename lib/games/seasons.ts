import type { Season } from '@/lib/scouting/types';
import { season2025 } from './2025/season';
import { season2026 } from './2026/season';
import { season2027 } from './2027/season';

/** Every registered season. A year missing here is an error, never a fallback. */
const SEASONS: Record<string, Season> = {
  '2025': season2025,
  '2026': season2026,
  '2027': season2027,
};

export class UnknownSeasonError extends Error {
  constructor(year: string) {
    super(
      `No season file is registered for ${year || '(no year)'}. ` +
        `Add lib/games/${year || '<year>'}/season.ts and register it in lib/games/seasons.ts.`,
    );
    this.name = 'UnknownSeasonError';
  }
}

export function hasSeason(year: string | null | undefined): boolean {
  return Boolean(year && SEASONS[year]);
}

export function getSeason(year: string | null | undefined): Season {
  const season = year ? SEASONS[year] : undefined;
  if (!season) throw new UnknownSeasonError(year ?? '');
  return season;
}

/** Season for an event key such as "2026wasam". */
export function getSeasonForEvent(eventId: string): Season {
  return getSeason(eventId.slice(0, 4));
}

export function listSeasons(): Season[] {
  return Object.values(SEASONS);
}
