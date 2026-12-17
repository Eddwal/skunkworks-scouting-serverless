import { GameConfig } from './types';
import { Game2026 } from './2026';
import { Game2025 } from './2025';
import { Game2027 } from './2027';
import { UnknownSeasonError } from './seasons';

const GAME_CONFIGS: Record<string, GameConfig> = {
  '2027': Game2027,
  '2026': Game2026,
  '2025': Game2025,
};

/** Used only when no event is chosen yet. An unknown year is an error, never this. */
export const DEFAULT_YEAR = '2026';

/**
 * Legacy per-year config (forms and viewers). Throws for a year with no
 * config instead of silently showing another season's fields.
 */
export function getGameConfig(year?: string | null): GameConfig {
  if (!year) return GAME_CONFIGS[DEFAULT_YEAR];
  const config = GAME_CONFIGS[year];
  if (!config) throw new UnknownSeasonError(year);
  return config;
}

export { getSeason, getSeasonForEvent, hasSeason, listSeasons, UnknownSeasonError } from './seasons';
