import { TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Season } from '@/lib/scouting/types';
import { labelFor } from '@/lib/scouting/view';

export interface StartZoneTeam {
  team: string;
  startZones: Record<string, number>;
}

/** The zone a team starts in most, once it has started there at least twice and in at least half its matches. */
export function usualZone(t: StartZoneTeam): string | null {
  const total = Object.values(t.startZones).reduce((s, n) => s + n, 0);
  const [zone, n] = Object.entries(t.startZones).sort((a, b) => b[1] - a[1])[0] ?? [];
  return zone && n >= 2 && n / total >= 0.5 ? zone : null;
}

/** Partners who usually start in the same zone. */
export function zoneConflicts(teams: readonly StartZoneTeam[]): { zone: string; teams: string[] }[] {
  const byZone = new Map<string, string[]>();
  for (const t of teams) {
    const z = usualZone(t);
    if (z) byZone.set(z, [...(byZone.get(z) ?? []), t.team]);
  }
  return [...byZone].filter(([, ts]) => ts.length > 1).map(([zone, ts]) => ({ zone, teams: ts }));
}

const SEQ = ['var(--seq-100)', 'var(--seq-300)', 'var(--seq-500)', 'var(--seq-700)'];

/**
 * How often robots start in each zone. One team: zones shaded by share (light
 * to dark blue) with "5 of 8" printed. Several teams (an alliance): who starts
 * where, with partners who usually want the same zone flagged.
 */
export function StartZoneMap({ season, teams, className }: { season: Season; teams: readonly StartZoneTeam[]; className?: string }) {
  const zones = season.startZones;
  if (zones.length === 0) return <p className={cn('text-sm text-muted-foreground', className)}>This season has no start zones.</p>;

  const single = teams.length === 1;
  const totals = teams.map((t) => Object.values(t.startZones).reduce((s, n) => s + n, 0));
  const conflicts = single ? [] : zoneConflicts(teams);
  const conflictZones = new Set(conflicts.map((c) => c.zone));

  const maxY = Math.max(0.15, ...zones.flatMap((z) => z.polygon.map(([, y]) => y))) + 0.02;
  const W = 100;
  const H = W * maxY * season.field.aspect;
  const toPoints = (poly: [number, number][]) => poly.map(([x, y]) => `${x * W},${H - (y / maxY) * H}`).join(' ');
  const centre = (poly: [number, number][]) => [
    (poly.reduce((s, [x]) => s + x, 0) / poly.length) * W,
    H - (poly.reduce((s, [, y]) => s + y, 0) / poly.length / maxY) * H,
  ];

  return (
    <div className={cn('space-y-2', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-md rounded-lg border bg-muted/40" role="img" aria-label="Start zones">
        {zones.map((z) => {
          const [cx, cy] = centre(z.polygon);
          if (single) {
            const n = teams[0].startZones[z.id] ?? 0;
            const share = totals[0] ? n / totals[0] : 0;
            const step = n === 0 ? -1 : Math.min(3, Math.floor(share * 4));
            const dark = step >= 2;
            return (
              <g key={z.id}>
                <polygon points={toPoints(z.polygon)} style={{ fill: step < 0 ? 'var(--background)' : SEQ[step] }} className="stroke-border" strokeWidth={0.6} />
                <text x={cx} y={cy - 2.5} textAnchor="middle" className={cn('text-[4.5px] font-semibold', dark ? 'fill-white' : 'fill-foreground')}>
                  {z.label}
                </text>
                <text x={cx} y={cy + 3.5} textAnchor="middle" className={cn('text-[4px] tabular-nums', dark ? 'fill-white' : 'fill-muted-foreground')}>
                  {totals[0] ? `${n} of ${totals[0]}` : '–'}
                </text>
              </g>
            );
          }
          const here = teams.map((t) => ({ team: t.team, n: t.startZones[z.id] ?? 0 })).filter((t) => t.n > 0);
          const clash = conflictZones.has(z.id);
          return (
            <g key={z.id}>
              <polygon points={toPoints(z.polygon)} className={cn('fill-background', clash ? 'stroke-status-warning' : 'stroke-border')} strokeWidth={clash ? 1.2 : 0.6} />
              <text x={cx} y={cy - (here.length * 4.2) / 2 - 1} textAnchor="middle" className="fill-muted-foreground text-[3.6px] font-semibold">
                {z.label}
              </text>
              {here.map((t, i) => (
                <text key={t.team} x={cx} y={cy - (here.length * 4.2) / 2 + 4 + i * 4.2} textAnchor="middle" className="fill-foreground text-[3.6px] tabular-nums">
                  {t.team} ×{t.n}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
      <p className="text-center text-xs text-muted-foreground">▼ alliance wall</p>
      {conflicts.map((c) => (
        <p key={c.zone} className="flex items-start gap-1.5 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-warning" aria-hidden />
          <span>
            <span className="font-semibold">Start conflict:</span> {c.teams.join(' and ')} both usually start {labelFor(zones, c.zone)}.
          </span>
        </p>
      ))}
      {!single && teams.some((t, i) => totals[i] === 0) && (
        <p className="text-xs text-muted-foreground">No start zone recorded for {teams.filter((t, i) => totals[i] === 0).map((t) => t.team).join(', ')}.</p>
      )}
    </div>
  );
}
