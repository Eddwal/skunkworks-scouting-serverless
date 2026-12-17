import { REPORT_SCHEMA_VERSION, emptyCore, type ReportInput } from './report';
import type { PhaseId, Season } from './types';

/**
 * Converts the pre-envelope form/QR payload (matchSetup + auto/teleop/endgame
 * with per-year fields) into a report. Tablets that haven't updated, and QR
 * codes saved before the update, keep uploading this shape.
 */
export interface LegacyPayload {
  eventId?: string;
  teamId?: string;
  year?: string;
  scoutId?: string;
  scoutName?: string;
  updatedAt?: string;
  timestamp?: string;
  matchSetup?: {
    matchKey?: string;
    scheduledTeamId?: string;
    isSubstitute?: boolean;
    substituteTeamId?: string;
    noShow?: boolean;
  };
  auto?: Record<string, unknown>;
  teleop?: Record<string, unknown>;
  endgame?: Record<string, unknown>;
}

export function isLegacyPayload(x: unknown): x is LegacyPayload {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return !('schemaVersion' in o) && typeof o.matchSetup === 'object' && o.matchSetup !== null;
}

/** Old per-year form fields -> season cells. */
const LEGACY_CELLS: Record<string, { cell: string; field: string; phases: PhaseId[] }[]> = {
  '2025': ['coralL1', 'coralL2', 'coralL3', 'coralL4'].map((id) => ({ cell: id, field: id, phases: ['auto', 'teleop'] })),
  '2026': [{ cell: 'fuel', field: 'fuelScored', phases: ['auto', 'teleop'] }],
};

/** Old endgame fields -> tier id (the old forms recorded only the result, so attempted = achieved). */
const LEGACY_ENDGAME: Record<string, (endgame: Record<string, unknown>) => string | null> = {
  '2025': (e) => {
    const v = e.climbStatus;
    return v === 'deep' || v === 'shallow' ? v : null;
  },
};

const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export function fromLegacyPayload(season: Season, p: LegacyPayload, opts: { now?: string } = {}): ReportInput {
  const setup = p.matchSetup ?? {};
  const scheduled = setup.scheduledTeamId || undefined;
  const substitute = setup.isSubstitute && setup.substituteTeamId ? setup.substituteTeamId : undefined;
  const team = p.teamId || substitute || scheduled || '';
  const auto = p.auto ?? {};
  const teleop = p.teleop ?? {};
  const endgame = p.endgame ?? {};

  const core = emptyCore(season);
  if (setup.noShow) {
    core.status = 'no-show';
  } else if (auto.died === true || teleop.died === true) {
    core.status = 'dead';
    core.troublePhase = auto.died === true ? 'auto' : 'teleop';
  }
  core.mobility = !setup.noShow && auto.moved === true;
  core.fouls = {
    minor: count(auto.minorFouls) + count(teleop.minorFouls),
    major: count(auto.majorFouls) + count(teleop.majorFouls),
    card: endgame.redCard === true ? 'red' : endgame.yellowCard === true ? 'yellow' : 'none',
  };
  core.note = typeof endgame.notes === 'string' ? endgame.notes.trim().slice(0, 500) : '';

  const tier = LEGACY_ENDGAME[season.year]?.(endgame);
  if (tier && season.endgame.tiers.some((t) => t.id === tier)) {
    core.endgame = { attempted: tier, achieved: tier };
  }

  const cells: Record<string, Partial<Record<PhaseId, { made: number; missed: number }>>> = {};
  const known = new Set(season.cells.map((c) => c.id));
  for (const m of LEGACY_CELLS[season.year] ?? []) {
    if (!known.has(m.cell)) continue;
    for (const phase of m.phases) {
      const source = phase === 'auto' ? auto : phase === 'teleop' ? teleop : endgame;
      const made = count(source[m.field]);
      if (made > 0) (cells[m.cell] ??= {})[phase] = { made, missed: 0 };
    }
  }

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    eventId: p.eventId ?? '',
    matchKey: setup.matchKey ?? '',
    station: null,
    team,
    scheduledTeam: substitute && scheduled && scheduled !== team ? scheduled : null,
    scoutId: p.scoutId || 'unknown',
    recordedAt: p.updatedAt || p.timestamp || opts.now || new Date().toISOString(),
    appVersion: 'legacy',
    season: season.year,
    seasonVersion: season.version,
    source: 'legacy',
    core,
    body: {
      cells,
      support: {},
      bursts: [],
      // Keep the original sections for audits; derive never reads them.
      extra: { legacy: { auto, teleop, endgame } },
    },
  };
}
