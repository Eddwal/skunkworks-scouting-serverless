import { cn } from '@/lib/utils';
import type { Season } from '@/lib/scouting/types';

export interface FieldPoint {
  /** Field coordinates, 0–1, the same frame as start zones: x across the field, y from our alliance wall to the far wall. */
  x: number;
  y: number;
  weight?: number;
}

const SEQ = ['var(--seq-100)', 'var(--seq-300)', 'var(--seq-500)', 'var(--seq-700)'];

/**
 * Where something happened on the field (shots, pickups), binned into a
 * coarse grid. Built for sparse data: each cell prints its count, empty cells
 * stay blank, and the total is always shown so a few taps aren't mistaken
 * for a pattern. Drawn landscape with our alliance wall on the left. The
 * season decides whether any form collects locations.
 */
export function LocationHeatmap({ season, points, cols = 8, rows = 4, label = 'taps', className }: { season: Season; points: readonly FieldPoint[]; cols?: number; rows?: number; label?: string; className?: string }) {
  const W = 100;
  const H = W / Math.max(0.2, season.field.aspect);
  const grid = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  let total = 0;
  for (const p of points) {
    if (!(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) continue;
    // Drawn landscape: the field's length runs left (our wall) to right.
    const c = Math.min(cols - 1, Math.floor(p.y * cols));
    const r = Math.min(rows - 1, Math.floor((1 - p.x) * rows));
    grid[r][c] += p.weight ?? 1;
    total += p.weight ?? 1;
  }
  const max = Math.max(1, ...grid.flat());
  const cw = W / cols;
  const ch = H / rows;

  return (
    <div className={cn('space-y-1', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-3xl rounded-lg border bg-muted/30" role="img" aria-label={`${total} ${label} on the field`}>
        {grid.map((row, r) =>
          row.map((v, c) => {
            if (v === 0) return null;
            const step = Math.min(3, Math.floor((v / max) * 4 - 1e-9));
            return (
              <g key={`${r}-${c}`}>
                <rect x={c * cw + 0.3} y={r * ch + 0.3} width={cw - 0.6} height={ch - 0.6} rx={1} style={{ fill: SEQ[step] }} />
                <text x={c * cw + cw / 2} y={r * ch + ch / 2} textAnchor="middle" dominantBaseline="middle" className={cn('text-[2.4px] font-semibold tabular-nums', step >= 2 ? 'fill-white' : 'fill-foreground')}>
                  {Number.isInteger(v) ? v : v.toFixed(1)}
                </text>
              </g>
            );
          }),
        )}
        <line x1={W / 2} y1={0} x2={W / 2} y2={H} className="stroke-border" strokeWidth={0.4} strokeDasharray="1.5 1.5" />
      </svg>
      <p className="text-xs text-muted-foreground">
        {total === 0 ? `No ${label} recorded` : `${total} ${label}`}
        {total > 0 && total < 10 && ' · too few to call a pattern'}
      </p>
    </div>
  );
}
