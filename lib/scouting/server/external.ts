import type { Firestore } from 'firebase-admin/firestore';
import type { ExternalTeam } from '../external';
import { refs } from './store';

/**
 * Fetches outside ratings and stores them per team. Every source is optional:
 * a failure is reported, never thrown, so an event import still succeeds.
 *
 * Statbotics is off unless STATBOTICS_ENABLED=true (its API has been failing
 * since mid-2026); TBA's OPR needs only the existing TBA_API_KEY.
 */

const TBA_BASE_URL = 'https://www.thebluealliance.com/api/v3';
const STATBOTICS_URL = 'https://api.statbotics.io/v3';

type Fetched<T> = { ok: true; data: T } | { ok: false; error: string };

export async function fetchTbaOprs(eventKey: string): Promise<Fetched<Record<string, NonNullable<ExternalTeam['tba']>>>> {
  if (!process.env.TBA_API_KEY) return { ok: false, error: 'TBA_API_KEY not set' };
  try {
    const res = await fetch(`${TBA_BASE_URL}/event/${eventKey}/oprs`, {
      headers: { 'X-TBA-Auth-Key': process.env.TBA_API_KEY, Accept: 'application/json', 'User-Agent': 'skunkworks-scouting/1.0' },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: `TBA ${res.status}` };
    const body = (await res.json()) as { oprs?: Record<string, number>; dprs?: Record<string, number>; ccwms?: Record<string, number> } | null;
    if (!body?.oprs) return { ok: false, error: 'TBA has no OPRs for this event yet' };
    const out: Record<string, NonNullable<ExternalTeam['tba']>> = {};
    for (const [key, opr] of Object.entries(body.oprs)) {
      if (typeof opr !== 'number') continue;
      out[key.replace(/^frc/, '')] = { opr, dpr: body.dprs?.[key] ?? 0, ccwm: body.ccwms?.[key] ?? 0 };
    }
    return { ok: true, data: out };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pick = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);

export async function fetchStatbotics(eventKey: string): Promise<Fetched<Record<string, NonNullable<ExternalTeam['statbotics']>>>> {
  if (process.env.STATBOTICS_ENABLED !== 'true') return { ok: false, error: 'Statbotics disabled' };
  try {
    const res = await fetch(`${STATBOTICS_URL}/team_events?event=${encodeURIComponent(eventKey)}&limit=200`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `Statbotics ${res.status}` };
    const rows = (await res.json()) as unknown[];
    const out: Record<string, NonNullable<ExternalTeam['statbotics']>> = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      const team = pick(r, 'team');
      const epa = num(pick(r, 'epa', 'breakdown', 'total_points')) ?? num(pick(r, 'epa', 'total_points', 'mean'));
      if ((typeof team !== 'number' && typeof team !== 'string') || epa === null) continue;
      out[String(team)] = {
        epa,
        auto: num(pick(r, 'epa', 'breakdown', 'auto_points')),
        teleop: num(pick(r, 'epa', 'breakdown', 'teleop_points')),
        endgame: num(pick(r, 'epa', 'breakdown', 'endgame_points')),
      };
    }
    return Object.keys(out).length ? { ok: true, data: out } : { ok: false, error: 'Statbotics returned no teams' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Fetches every enabled source and writes what came back. Returns a one-line summary for the admin. */
export async function refreshExternal(db: Firestore, eventId: string): Promise<string> {
  const [tba, sb] = await Promise.all([fetchTbaOprs(eventId), fetchStatbotics(eventId)]);
  const now = new Date().toISOString();
  const teams = new Set([...(tba.ok ? Object.keys(tba.data) : []), ...(sb.ok ? Object.keys(sb.data) : [])]);
  const batch = db.batch();
  for (const team of teams) {
    // A deep merge: a refresh of one source keeps the other source's fields.
    const doc: Record<string, unknown> = { team, fetchedAt: {} as Record<string, string> };
    if (tba.ok && tba.data[team]) {
      doc.tba = tba.data[team];
      (doc.fetchedAt as Record<string, string>).tba = now;
    }
    if (sb.ok && sb.data[team]) {
      doc.statbotics = sb.data[team];
      (doc.fetchedAt as Record<string, string>).statbotics = now;
    }
    batch.set(refs.event(db, eventId).collection('external').doc(team), doc, { merge: true });
  }
  if (teams.size) await batch.commit();
  const part = (name: string, r: Fetched<Record<string, unknown>>) => (r.ok ? `${name}: ${Object.keys(r.data).length} teams` : `${name}: ${r.error}`);
  return [part('TBA OPR', tba), part('Statbotics', sb)].join(' · ');
}
