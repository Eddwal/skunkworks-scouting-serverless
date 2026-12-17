import { cn } from '@/lib/utils';
import { niceMax } from './per-match-chart';
import { cellMetricId } from '@/lib/scouting/define-season';
import type { CellDef, Season, TeamSummary } from '@/lib/scouting/types';

/** Groups of comparable cells (same unit) with 3–6 members: the only case a radar is allowed. */
export function radarGroups(season: Season): { id: string; cells: CellDef[] }[] {
  const by = new Map<string, CellDef[]>();
  for (const c of season.cells) if (c.comparable) by.set(c.comparable, [...(by.get(c.comparable) ?? []), c]);
  return [...by].filter(([, cells]) => cells.length >= 3 && cells.length <= 6).map(([id, cells]) => ({ id, cells }));
}

const COLORS = ['var(--seq-500)', 'var(--phase-teleop)'];

/**
 * A radar kept honest: one or two robots, 3–6 cells in the same unit, one
 * scale shared by every axis (never normalised per axis), and the values
 * printed. Good for "covers every level" versus "only
 * one level"; rendered only for cells the season marks comparable.
 */
export function ConstrainedRadar({
  cells,
  teams,
  scaleMax,
  className,
}: {
  cells: readonly CellDef[];
  teams: readonly TeamSummary[];
  /** Outer ring; default: rounded up from the largest value shown. */
  scaleMax?: number;
  className?: string;
}) {
  const shown = teams.slice(0, 2);
  if (cells.length < 3 || cells.length > 6 || shown.length === 0) return null;
  const mean = (s: TeamSummary, c: CellDef) => s.metrics[cellMetricId(c.id)]?.mean ?? 0;
  const top = scaleMax ?? niceMax(Math.max(1, ...shown.flatMap((s) => cells.map((c) => mean(s, c)))));
  const single = shown.length === 1;
  const R = 76;
  const C = 120;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / cells.length;
  const pt = (i: number, r: number) => [C + Math.cos(angle(i)) * r, C + Math.sin(angle(i)) * r] as const;
  const ring = (f: number) => cells.map((_, i) => pt(i, R * f).join(',')).join(' ');

  return (
    <div className={cn('space-y-2', className)}>
      <svg viewBox="0 0 240 240" className="mx-auto block w-full max-w-xs" role="img" aria-label={shown.map((s) => `${s.team}: ${cells.map((c) => `${c.short ?? c.label} ${mean(s, c).toFixed(1)}`).join(', ')}`).join('; ')}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <polygon key={f} points={ring(f)} className="fill-none stroke-border" strokeWidth={f === 1 ? 1 : 0.6} />
        ))}
        {cells.map((c, i) => {
          const [x, y] = pt(i, R);
          const [lx, ly] = pt(i, R + 20);
          return (
            <g key={c.id}>
              <line x1={C} y1={C} x2={x} y2={y} className="stroke-border" strokeWidth={0.6} />
              <text x={lx} y={ly - (single ? 5 : 0)} textAnchor="middle" dominantBaseline="middle" className="fill-muted-foreground text-[10px] font-medium">
                {c.short ?? c.label}
              </text>
              {/* With one robot its value sits under the axis label, so nobody reads area as amount. */}
              {single && (
                <text x={lx} y={ly + 7} textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-[11px] font-bold tabular-nums">
                  {mean(shown[0], c).toFixed(1)}
                </text>
              )}
            </g>
          );
        })}
        {shown.map((s, k) => {
          const pts = cells.map((c, i) => pt(i, (mean(s, c) / top) * R));
          return (
            <g key={s.team}>
              <polygon points={pts.map((p) => p.join(',')).join(' ')} style={{ fill: COLORS[k], stroke: COLORS[k] }} fillOpacity={k === 0 ? 0.3 : 0.12} strokeWidth={2} strokeDasharray={k === 1 ? '4 3' : undefined} />
              {pts.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={3.5} style={{ fill: COLORS[k] }} className="stroke-background" strokeWidth={1.5} />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {shown.map((s, k) => (
          <span key={s.team} className="flex items-center gap-1.5">
            <svg width="18" height="8" aria-hidden>
              <line x1="0" y1="4" x2="18" y2="4" style={{ stroke: COLORS[k] }} strokeWidth="2" strokeDasharray={k === 1 ? '4 3' : undefined} />
            </svg>
            <span className="font-semibold text-foreground">{s.team}</span>
          </span>
        ))}
        <span>Average per match; outer ring = {top.toFixed(top < 10 ? 1 : 0)}, the same on every axis</span>
      </div>
      {shown.length === 2 && (
        <table className="mx-auto text-xs tabular-nums">
          <tbody>
            {shown.map((s) => (
              <tr key={s.team}>
                <th className="pr-2 text-left font-semibold">{s.team}</th>
                {cells.map((c) => (
                  <td key={c.id} className="px-1.5 text-right">
                    <span className="text-muted-foreground">{c.short ?? c.label}</span> {mean(s, c).toFixed(1)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
