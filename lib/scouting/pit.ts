import type { Season } from './types';

/**
 * Pit data as claims: what a team told us, kept apart from what matches showed.
 * Client-safe.
 */

/** Pit and identity info per team (name, photo, robot, capability claims). Plain data. */
export interface TeamInfo {
  team: string;
  name: string | null;
  nickname: string | null;
  photoUrl: string | null;
  robot: Record<string, unknown> | null;
  capabilities: Record<string, unknown> | null;
}

export interface PitClaimItem {
  label: string;
  value: string;
}

function yesNo(v: unknown): string | null {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (v && typeof v === 'object' && 'can' in v) {
    const o = v as { can?: unknown; auto?: unknown };
    if (typeof o.can !== 'boolean') return null;
    return o.can ? (o.auto === true ? 'Yes, in auto too' : 'Yes') : 'No';
  }
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number') return String(v);
  return null;
}

/** The season's declared capabilities, in its order, with what the team claimed. Unanswered ones are left out. */
export function pitClaims(season: Season, capabilities: Record<string, unknown> | null | undefined): PitClaimItem[] {
  if (!capabilities) return [];
  const out: PitClaimItem[] = [];
  for (const c of season.pit.capabilities) {
    const value = yesNo(capabilities[c.id]);
    if (value) out.push({ label: c.label, value });
  }
  return out;
}

/** Drivetrain and size facts for the team header, e.g. ["Swerve (Kraken)", "118 lb", "28 × 28 in"]. */
export function robotFacts(robot: Record<string, unknown> | null | undefined): string[] {
  if (!robot) return [];
  const str = (k: string) => (typeof robot[k] === 'string' && robot[k] ? String(robot[k]) : null);
  const num = (k: string) => (typeof robot[k] === 'number' && Number.isFinite(robot[k]) ? (robot[k] as number) : null);
  const facts: string[] = [];
  const drive = str('driveType');
  const motor = str('driveMotor');
  if (drive) facts.push(`${drive[0].toUpperCase()}${drive.slice(1)}${motor ? ` (${motor})` : ''}`);
  const weight = num('weight');
  if (weight) facts.push(`${weight} lb`);
  const length = num('length');
  const width = num('width');
  if (length && width) facts.push(`${length} × ${width} in`);
  return facts;
}
