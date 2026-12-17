import { parseMatchKey } from './report';
import type { Season } from './types';

/** One scheduled match, with the official result once TBA has it. Plain data, client-safe. */
export interface ScheduleMatch {
  matchKey: string;
  compLevel: string;
  setNumber: number;
  matchNumber: number;
  order: number;
  label: string;
  /** Scheduled start, Unix seconds. */
  time: number | null;
  red: string[];
  blue: string[];
  result: MatchResult | null;
}

export interface AllianceResult {
  score: number;
  /** TBA score_breakdown for this alliance (numbers, booleans and strings as TBA sends them). */
  breakdown: Record<string, unknown> | null;
}

export interface MatchResult {
  red: AllianceResult;
  blue: AllianceResult;
  winner: 'red' | 'blue' | '';
  /** When it was played, Unix seconds. */
  actualTime: number | null;
}

const TEAM_RE = /^\d{1,5}[A-Z]?$/;

/** Builds a schedule entry from a matches/{matchKey} document (ignoring old per-team report fields). */
export function toScheduleMatch(matchKey: string, d: Record<string, unknown>): ScheduleMatch | null {
  let parts;
  try {
    parts = parseMatchKey(matchKey);
  } catch {
    return null;
  }
  const teams = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((t) => TEAM_RE.test(t)) : []);
  const result = d.result && typeof d.result === 'object' ? (d.result as MatchResult) : null;
  return {
    matchKey,
    compLevel: parts.compLevel,
    setNumber: parts.setNumber,
    matchNumber: parts.matchNumber,
    order: parts.order,
    label: parts.label,
    time: typeof d.time === 'number' ? d.time : null,
    red: teams(d.redTeams),
    blue: teams(d.blueTeams),
    result: result && typeof result.red?.score === 'number' && result.red.score >= 0 ? result : null,
  };
}

export function sortSchedule(matches: ScheduleMatch[]): ScheduleMatch[] {
  return [...matches].sort((a, b) => a.order - b.order);
}

/**
 * The match a strategist cares about now: the first one without a result
 * (optionally the first one with our team in it). Falls back to time when no
 * results are imported yet.
 */
export function nextMatch(schedule: readonly ScheduleMatch[], opts: { team?: string; nowSec?: number } = {}): ScheduleMatch | null {
  const withTeam = opts.team ? schedule.filter((m) => m.red.includes(opts.team!) || m.blue.includes(opts.team!)) : schedule;
  const anyResults = schedule.some((m) => m.result);
  if (anyResults) return withTeam.find((m) => !m.result) ?? null;
  if (opts.nowSec !== undefined) return withTeam.find((m) => (m.time ?? 0) + 300 >= opts.nowSec!) ?? null;
  return withTeam[0] ?? null;
}

export function allianceOf(match: ScheduleMatch, team: string): 'red' | 'blue' | null {
  if (match.red.includes(team)) return 'red';
  if (match.blue.includes(team)) return 'blue';
  return null;
}

/** Numeric value of a breakdown key (booleans count as 1/0). */
export function breakdownValue(b: Record<string, unknown> | null | undefined, key: string): number | null {
  if (!b) return null;
  const v = b[key];
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return null;
}

/** keys summed minus subtract keys, or null if a key is missing. */
export function breakdownSum(b: Record<string, unknown> | null | undefined, keys: string[], subtract: string[] = []): number | null {
  let total = 0;
  for (const k of keys) {
    const v = breakdownValue(b, k);
    if (v === null) return null;
    total += v;
  }
  for (const k of subtract) {
    const v = breakdownValue(b, k);
    if (v === null) return null;
    total -= v;
  }
  return total;
}

/** "Points (no fouls)" for an alliance, from the season's calibration map, else the plain score. */
export function nonFoulScore(season: Season, r: AllianceResult): number {
  const entry = season.calibration.entries.find((e) => e.metric === 'points');
  return (entry && breakdownSum(r.breakdown, entry.keys, entry.subtract)) ?? r.score;
}
