'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ordinal } from '@/lib/scouting/rank';
import { formatValue, sampleLevel } from '@/lib/scouting/stats';
import type { MetricDef, MetricGroup, Season, TeamSummary } from '@/lib/scouting/types';
import { headlineValue, rankAll, tableMetrics } from '@/lib/scouting/view';
import { toggleClass } from '../meta';

const GROUP_LABELS: Record<MetricGroup, string> = {
  points: 'Points',
  scoring: 'Scoring',
  support: 'Support',
  reliability: 'Reliability',
  endgame: 'Endgame',
  fouls: 'Fouls',
  defense: 'Defense',
  custom: 'Other',
};

export interface TeamMetricTableProps {
  season: Season;
  summaries: readonly TeamSummary[];
  /** Groups shown at first. Default: points, reliability, endgame. */
  initialGroups?: MetricGroup[];
  highlightTeam?: string;
  teamHref?: (team: string) => string;
  /** Teams to keep (e.g. a capability filter); others are hidden but still ranked. */
  filter?: (summary: TeamSummary) => boolean;
  className?: string;
}

/**
 * Every team × every registry metric: value, in-event rank and an inline bar
 * per cell, sortable by any column. Ranks are always among all teams with
 * data, even when the table is filtered.
 */
export function TeamMetricTable({ season, summaries, initialGroups = ['points', 'reliability', 'endgame'], highlightTeam, teamHref, filter, className }: TeamMetricTableProps) {
  const all = useMemo(() => tableMetrics(season), [season]);
  const groups = useMemo(() => [...new Set(all.map((m) => m.group))], [all]);
  const [shown, setShown] = useState<MetricGroup[]>(initialGroups.filter((g) => groups.includes(g)));
  const [sort, setSort] = useState<{ id: string; best: boolean }>({ id: 'points', best: true });
  const [query, setQuery] = useState('');

  const ranks = useMemo(() => rankAll(summaries, season), [summaries, season]);
  const columns = all.filter((m) => shown.includes(m.group));
  const maxByMetric = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of all) out[m.id] = Math.max(0, ...summaries.map((s) => headlineValue(s.metrics[m.id], m) ?? 0));
    return out;
  }, [all, summaries]);

  const sortMetric = all.find((m) => m.id === sort.id);
  const rows = summaries
    .filter((s) => (filter ? filter(s) : true))
    .filter((s) => !query || s.team.includes(query.trim()))
    .sort((a, b) => {
      if (sort.id === 'team') return (Number(a.team) - Number(b.team)) * (sort.best ? 1 : -1);
      if (sort.id === 'n') return (b.reports - a.reports) * (sort.best ? 1 : -1);
      const ra = ranks[sort.id]?.[a.team]?.rank ?? Infinity;
      const rb = ranks[sort.id]?.[b.team]?.rank ?? Infinity;
      // Teams without data always sort last.
      if (ra === Infinity || rb === Infinity) return ra === rb ? Number(a.team) - Number(b.team) : ra === Infinity ? 1 : -1;
      return (ra - rb) * (sort.best ? 1 : -1) || Number(a.team) - Number(b.team);
    });

  const header = (id: string, label: string, m?: MetricDef) => {
    const active = sort.id === id;
    return (
      <th key={id} scope="col" className={cn('px-2 py-2 text-right align-bottom', id === 'team' && 'sticky left-0 z-20 bg-card text-left')} aria-sort={active ? (sort.best ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className="inline-flex min-h-11 items-end gap-1 text-xs font-semibold uppercase leading-tight tracking-wide text-muted-foreground hover:text-foreground"
          title={m?.description ?? (m ? `${m.label} (${m.direction === 'lower' ? 'lower is better' : 'higher is better'})` : undefined)}
          onClick={() => setSort({ id, best: active ? !sort.best : true })}
        >
          <span className="max-w-24 text-balance">{label}</span>
          {active && (sort.best ? <ArrowDown className="size-3.5 shrink-0" /> : <ArrowUp className="size-3.5 shrink-0" />)}
        </button>
      </th>
    );
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          inputMode="numeric"
          placeholder="Team #"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-11 w-28 rounded-lg border bg-background px-3 text-sm"
          aria-label="Find a team"
        />
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={shown.includes(g)}
            className={cn(toggleClass(shown.includes(g)), 'rounded-full px-4')}
            onClick={() => setShown(shown.includes(g) ? shown.filter((x) => x !== g) : [...shown, g])}
          >
            {GROUP_LABELS[g]}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full border-collapse text-sm">
          <thead className="border-b">
            <tr>
              {header('team', 'Team')}
              {header('n', 'Matches')}
              {columns.map((m) => header(m.id, m.short ?? m.label, m))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-6 text-center text-muted-foreground">
                  {summaries.length === 0 ? 'No teams scouted yet' : 'No team matches'}
                </td>
              </tr>
            )}
            {rows.map((s) => {
              const mine = s.team === highlightTeam;
              return (
                <tr key={s.team} className={cn('border-b last:border-0', mine && 'bg-primary/5')}>
                  <th scope="row" className={cn('sticky left-0 z-10 px-2 py-1.5 text-left font-semibold tabular-nums', mine ? 'bg-muted' : 'bg-card')}>
                    {teamHref ? (
                      <Link href={teamHref(s.team)} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                        {s.team}
                      </Link>
                    ) : (
                      s.team
                    )}
                    {mine && <span className="ml-1 text-[10px] font-medium uppercase text-muted-foreground">us</span>}
                  </th>
                  <td className={cn('px-2 text-right tabular-nums', sampleLevel(s.reports) === 'low' && 'italic text-muted-foreground')}>{s.reports}</td>
                  {columns.map((m) => (
                    <MetricCell key={m.id} metric={m} summary={s} rank={ranks[m.id]?.[s.team]} max={maxByMetric[m.id]} sorted={sort.id === m.id} />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sortMetric && (
        <p className="text-xs text-muted-foreground">
          Sorted by {sortMetric.label} ({sortMetric.direction === 'lower' ? 'lower is better' : 'higher is better'}). Ranks are among teams with data; T- marks a tie. Italic = fewer than 4 matches.
        </p>
      )}
    </div>
  );
}

function MetricCell({ metric, summary, rank, max, sorted }: { metric: MetricDef; summary: TeamSummary; rank?: { rank: number; tied: boolean; of: number }; max: number; sorted: boolean }) {
  const stats = summary.metrics[metric.id];
  const v = headlineValue(stats, metric);
  const n = stats?.n ?? 0;
  const low = sampleLevel(n) === 'low';
  const nDiffers = stats && metric.sample !== 'functional' ? n !== summary.reports : stats ? n !== summary.functional : false;
  return (
    <td className={cn('px-2 py-1.5 text-right align-middle', sorted && 'bg-muted/50')}>
      {v === null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <div className="flex flex-col items-end gap-0.5">
          <span className={cn('font-semibold tabular-nums', low && 'italic text-muted-foreground')}>
            {formatValue(v, metric.unit, metric.digits ?? 1)}
          </span>
          <div className="h-1 w-14 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-foreground/60" style={{ width: `${max > 0 ? Math.min(100, (v / max) * 100) : 0}%` }} />
          </div>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {rank ? `${rank.tied ? 'T-' : ''}${ordinal(rank.rank)}` : ''}
            {nDiffers && ` · n=${n}`}
          </span>
        </div>
      )}
    </td>
  );
}
