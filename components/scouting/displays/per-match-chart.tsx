'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { formatValue } from '@/lib/scouting/stats';
import { PHASE_IDS, type MatchRow, type MetricDef, type PhaseId, type Season } from '@/lib/scouting/types';
import { seriesMetrics } from '@/lib/scouting/view';
import { PHASE_META, STATUS_META, toggleClass } from '../meta';

/** Rounds a maximum up to a readable axis top. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

export interface PerMatchChartProps {
  season: Season;
  rows: readonly MatchRow[];
  /** metricId -> event average, drawn as a dashed reference line. */
  eventAverages?: Record<string, number | null>;
  initialMetric?: string;
  height?: number;
  /** Hide the metric selector (fixed chart). */
  fixed?: boolean;
  className?: string;
}

/**
 * One column per match in match order. Points are stacked by phase; any other
 * series metric is a single column. Matches where the robot had trouble carry
 * a status marker, so a low bar explains itself.
 */
export function PerMatchChart({ season, rows, eventAverages, initialMetric = 'points', height = 180, fixed = false, className }: PerMatchChartProps) {
  const options = useMemo(() => seriesMetrics(season), [season]);
  const [metricId, setMetricId] = useState(initialMetric);
  const metric = options.find((m) => m.id === metricId) ?? options[0];
  const stacked = metric.id === 'points';
  const phases = PHASE_IDS.filter((p) => p !== 'endgame' || season.endgame.tiers.length > 1 || season.cells.some((c) => c.phases.includes('endgame')));

  const values = rows.map((r) => r.values[metric.id] ?? null);
  const avg = eventAverages?.[metric.id] ?? null;
  const top = niceMax(Math.max(metric.unit === 'rate' ? 1 : 0, avg ?? 0, ...values.map((v) => v ?? 0)));

  return (
    <div className={cn('space-y-3', className)}>
      {!fixed && options.length > 1 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Metric">
          {options.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === metric.id} className={cn(toggleClass(m.id === metric.id), 'shrink-0 whitespace-nowrap')} onClick={() => setMetricId(m.id)}>
              {m.short ?? m.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{metric.label} per match</span>
        {stacked &&
          phases.map((p) => (
            <span key={p} className="inline-flex items-center gap-1">
              <span className={cn('inline-block size-3 rounded-sm', PHASE_META[p].bg)} aria-hidden />
              {season.phases[p].label}
            </span>
          ))}
        {avg !== null && (
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-4 border-t-2 border-dashed border-foreground/60" aria-hidden /> event avg {formatValue(avg, metric.unit, metric.digits ?? 1)}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="flex items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground" style={{ height }}>
          No matches scouted yet
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="relative flex min-w-full items-end gap-1" style={{ height: height + 44, minWidth: rows.length * 34 }}>
            {avg !== null && (
              <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed border-foreground/50" style={{ bottom: 44 + (avg / top) * height }} aria-hidden />
            )}
            {rows.map((row, i) => (
              <Column key={row.reportId} row={row} metric={metric} value={values[i]} top={top} height={height} stacked={stacked} phases={phases} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Column({
  row,
  metric,
  value,
  top,
  height,
  stacked,
  phases,
}: {
  row: MatchRow;
  metric: MetricDef;
  value: number | null;
  top: number;
  height: number;
  stacked: boolean;
  phases: PhaseId[];
}) {
  const meta = STATUS_META[row.status];
  const Icon = meta.icon;
  const px = (v: number) => Math.max(0, (v / top) * height);
  const single = !stacked && metric.phase !== 'match' ? PHASE_META[metric.phase as PhaseId].bg : 'bg-foreground/70';
  const label =
    row.status === 'no-show' ? 'no-show' : value === null ? (metric.unit === 'rating' ? 'not rated' : 'n/a') : formatValue(value, metric.unit, metric.unit === 'rate' ? 0 : metric.digits ?? 1);
  return (
    <div className="flex min-w-[30px] flex-1 flex-col items-center justify-end" title={`${row.label}: ${label}${row.status !== 'normal' ? ` · ${meta.label}` : ''}`}>
      <span className={cn('mb-0.5 text-[11px] font-semibold tabular-nums', value === null && 'font-normal text-muted-foreground')}>{label === 'no-show' ? '' : label}</span>
      <div className="flex w-full max-w-9 flex-col-reverse overflow-hidden rounded-t-[4px]" style={{ height: stacked ? px(value ?? 0) : px(value ?? 0) }}>
        {stacked
          ? phases.map((p) => (row.points[p] > 0 ? <div key={p} className={cn(PHASE_META[p].bg, 'border-t-2 border-background first:border-t-0')} style={{ height: px(row.points[p]) }} /> : null))
          : value !== null && value > 0 && <div className={cn('h-full', single)} />}
      </div>
      <div className="mt-1 flex h-[40px] flex-col items-center border-t pt-0.5">
        <span className="text-[11px] tabular-nums text-muted-foreground">{row.label}</span>
        {row.status !== 'normal' && (
          <span className={cn('mt-0.5 inline-flex size-4 items-center justify-center rounded', meta.bg, meta.text)} aria-label={meta.label}>
            <Icon className="size-3" aria-hidden />
          </span>
        )}
      </div>
    </div>
  );
}
