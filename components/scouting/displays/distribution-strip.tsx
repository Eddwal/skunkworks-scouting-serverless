import { cn } from '@/lib/utils';
import { formatValue, unitSuffix } from '@/lib/scouting/stats';
import type { MatchRow, MetricDef, MetricStats } from '@/lib/scouting/types';
import { niceMax } from './per-match-chart';
import { SampleSizeBadge } from './stat-tiles';

export interface DistributionStripProps {
  metrics: readonly MetricDef[];
  rows: readonly MatchRow[];
  /** metricId -> this team's stats (for median, 2nd-best, 2nd-worst). */
  stats: Record<string, MetricStats | null | undefined>;
  /** metricId -> highest value any team reached, so every team is drawn on the same scale. */
  scaleMax?: Record<string, number | null | undefined>;
  /** metricId -> event average, drawn as a dashed tick. */
  eventAverages?: Record<string, number | null | undefined>;
  className?: string;
}

/**
 * One strip per metric: a dot for every match, the median as a bar, the
 * second-best to second-worst range as a band and min to max as a thin line.
 * Ceiling and floor read straight off the dots, with no percentiles.
 * Per-match rates (0 or 1) are left out: their spread says nothing.
 */
export function DistributionStrip({ metrics, rows, stats, scaleMax, eventAverages, className }: DistributionStripProps) {
  const shown = metrics.filter((m) => m.unit !== 'rate');
  if (shown.length === 0) return null;
  return (
    <div className={cn('space-y-3', className)}>
      <ul className="space-y-2">
        {shown.map((m) => (
          <Strip key={m.id} metric={m} rows={rows} stats={stats[m.id] ?? null} scaleMax={scaleMax?.[m.id] ?? null} avg={eventAverages?.[m.id] ?? null} />
        ))}
      </ul>
      <Legend />
    </div>
  );
}

function Strip({ metric, rows, stats, scaleMax, avg }: { metric: MetricDef; rows: readonly MatchRow[]; stats: MetricStats | null; scaleMax: number | null; avg: number | null }) {
  const points = rows.map((r) => ({ label: r.label, v: r.values[metric.id] ?? null })).filter((p): p is { label: string; v: number } => p.v !== null);
  const isRating = metric.unit === 'rating';
  const lo = isRating ? 1 : 0;
  const hi = isRating ? 5 : niceMax(Math.max(scaleMax ?? 0, avg ?? 0, ...points.map((p) => p.v)));
  // Percent across the track, so the strip stretches to any width without distorting the dots.
  const x = (v: number) => ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo || 1)) * 100;
  const f = (v: number | null) => formatValue(v, metric.unit, metric.digits ?? 1);
  const suffix = unitSuffix(metric.unit);

  // Equal values stack up and down so every match stays visible.
  const seen = new Map<string, number>();
  const dots = points.map((p) => {
    const key = f(p.v);
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    return { ...p, left: x(p.v), dy: k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 6 };
  });
  const has = stats && stats.n > 0;

  return (
    <li className="grid grid-cols-[minmax(5.5rem,8rem)_1fr] items-center gap-x-3 gap-y-0.5 md:grid-cols-[minmax(5.5rem,8rem)_1fr_minmax(11rem,auto)]">
      <div className="text-sm font-medium leading-tight">{metric.short ?? metric.label}</div>
      <div className="px-2" role="img" aria-label={`${metric.label}: ${points.map((p) => `${p.label} ${f(p.v)}`).join(', ') || 'no data'}`}>
        <div className="relative h-9">
          <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
          {has && (
            <>
              <div className="absolute top-1/2 h-[1.5px] -translate-y-1/2 bg-muted-foreground" style={{ left: `${x(stats.min)}%`, width: `${x(stats.max) - x(stats.min)}%` }} />
              {stats.secondWorst !== null && stats.secondBest !== null && (
                <div
                  className="absolute top-1/2 h-3 -translate-y-1/2 rounded-[4px] bg-muted"
                  style={{ left: `${x(stats.secondWorst)}%`, width: `max(3px, ${x(stats.secondBest) - x(stats.secondWorst)}%)` }}
                />
              )}
            </>
          )}
          {avg !== null && <div className="absolute inset-y-0.5 border-l-[1.5px] border-dashed border-muted-foreground" style={{ left: `${x(avg)}%` }} />}
          {dots.map((d, i) => (
            <span
              key={i}
              title={`${d.label}: ${f(d.v)}${suffix}`}
              className="absolute top-1/2 size-[11px] rounded-full border-[1.5px] border-background bg-[var(--seq-500)]/85"
              style={{ left: `${d.left}%`, transform: `translate(-50%, calc(-50% + ${d.dy}px))` }}
            />
          ))}
          {has && <div className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-foreground" style={{ left: `${x(stats.median)}%` }} />}
        </div>
        <div className="flex justify-between text-[10px] leading-none text-muted-foreground tabular-nums">
          <span>{f(lo)}</span>
          <span>
            {f(hi)}
            {suffix}
          </span>
        </div>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:col-start-3 md:justify-end">
        {has ? (
          <span>
            median <span className="font-semibold text-foreground tabular-nums">{f(stats.median)}</span>
            {stats.n >= 3 && (
              <>
                {' '}· {f(stats.secondWorst)}–{f(stats.secondBest)}
              </>
            )}
          </span>
        ) : (
          <span>no matches</span>
        )}
        <SampleSizeBadge n={stats?.n ?? 0} noun={isRating ? 'rated matches' : 'matches'} />
      </div>
    </li>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <svg width="10" height="10" aria-hidden>
          <circle cx="5" cy="5" r="4" className="fill-[var(--seq-500)]" />
        </svg>
        one match
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-3.5 w-[3px] rounded-sm bg-foreground" aria-hidden />
        median
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-5 rounded-sm bg-muted" aria-hidden />
        2nd-worst to 2nd-best
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-3.5 border-l-[1.5px] border-dashed border-muted-foreground" aria-hidden />
        event average
      </span>
    </div>
  );
}
