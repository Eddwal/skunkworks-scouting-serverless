import { cn } from '@/lib/utils';
import { formatRank, type Rank } from '@/lib/scouting/rank';
import { formatValue, sampleLevel, unitSuffix } from '@/lib/scouting/stats';
import type { MetricDef, MetricStats } from '@/lib/scouting/types';
import { headlineValue } from '@/lib/scouting/view';

/** "n=3 · low data". Every aggregate carries one. */
export function SampleSizeBadge({ n, noun = 'matches', className }: { n: number; noun?: string; className?: string }) {
  const level = sampleLevel(n);
  const label = level === 'none' ? 'no data' : level === 'low' ? 'low data' : level === 'provisional' ? 'provisional' : null;
  return (
    <span
      title={`${n} ${noun}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums whitespace-nowrap',
        className,
        level === 'ok' && 'border-border text-muted-foreground',
        level === 'provisional' && 'border-dashed border-muted-foreground/60 text-muted-foreground',
        (level === 'low' || level === 'none') && 'border-dashed border-status-warning text-foreground',
      )}
    >
      n={n}
      {label && <span className="font-normal">· {label}</span>}
    </span>
  );
}

export interface StatWithRankProps {
  metric: MetricDef;
  stats: MetricStats | null | undefined;
  rank?: Rank | null;
  /** Show this value instead of the headline (e.g. expected contribution). */
  value?: number | null;
  /** Small line under the label, e.g. "median 12 · 2nd-best 18". */
  detail?: string;
  className?: string;
}

/**
 * One stat: value, in-event rank among teams with data, and n — on one tile.
 * Below 4 matches the tile is styled provisional.
 */
export function StatWithRank({ metric, stats, rank, value, detail, className }: StatWithRankProps) {
  const v = value !== undefined ? value : headlineValue(stats, metric);
  const n = stats?.n ?? 0;
  const level = sampleLevel(n);
  const digits = metric.digits ?? 1;
  const isRating = metric.unit === 'rating';
  return (
    <div
      className={cn(
        'flex h-full flex-col justify-between gap-1 rounded-lg border bg-card px-3 py-2.5',
        (level === 'low' || level === 'none') && 'border-dashed',
        className,
      )}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{metric.label}</div>
      <div className={cn('text-2xl font-bold tabular-nums leading-tight', v === null && 'text-muted-foreground')}>
        {formatValue(v, metric.unit, digits)}
        {v !== null && metric.unit !== 'rate' && <span className="ml-0.5 text-sm font-medium text-muted-foreground">{unitSuffix(metric.unit).trim()}</span>}
      </div>
      {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={cn('font-medium', level === 'low' && 'italic text-muted-foreground')}>{rank ? formatRank(rank) : 'unranked'}</span>
        <SampleSizeBadge n={n} noun={isRating ? 'rated matches' : 'matches'} />
      </div>
    </div>
  );
}

/** "median 12 · 2nd-best 18 · 2nd-worst 6": ceiling and floor without percentiles. */
export function spreadDetail(stats: MetricStats | null | undefined, metric: MetricDef): string | undefined {
  // Per-match rates are 0 or 1, so their spread says nothing.
  if (!stats || stats.n < 2 || metric.unit === 'rate') return undefined;
  const f = (x: number | null) => formatValue(x, metric.unit, metric.digits ?? 1);
  return `median ${f(stats.median)} · 2nd-best ${f(stats.secondBest)} · 2nd-worst ${f(stats.secondWorst)}`;
}
