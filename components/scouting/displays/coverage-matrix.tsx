import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { coverageCells, coverageStat, perCellRules } from '@/lib/scouting/coverage';
import { cellMetricId } from '@/lib/scouting/define-season';
import type { Season, TeamSummary } from '@/lib/scouting/types';

export { coverageCells, coverageStat } from '@/lib/scouting/coverage';

const SEQ = ['var(--seq-100)', 'var(--seq-300)', 'var(--seq-500)', 'var(--seq-700)'];

export interface CoverageMatrixProps {
  season: Season;
  /** Rows, in the order to show them. */
  teams: readonly string[];
  summaries: readonly TeamSummary[];
  /** Add an alliance row (sum of the three robots) checked against per-cell ranking-point rules. */
  alliance?: boolean;
  /** cellId -> the event's best average, for shading; defaults to the best among `summaries`. */
  scaleMax?: Record<string, number>;
  highlightTeam?: string;
  teamHref?: (team: string) => string;
  className?: string;
}

/**
 * Robots × scoring cells: average made per match (shaded, light to dark
 * blue) and how often the robot scored there at all. Shows who covers what,
 * which a single points number hides.
 */
export function CoverageMatrix({ season, teams, summaries, alliance = false, scaleMax, highlightTeam, teamHref, className }: CoverageMatrixProps) {
  const cells = coverageCells(season);
  if (cells.length < 2) return null;
  const byTeam = new Map(summaries.map((s) => [s.team, s]));
  const scale = Object.fromEntries(
    cells.map((c) => [c.id, Math.max(0.0001, scaleMax?.[c.id] ?? 0, ...summaries.map((s) => coverageStat(s, c.id).mean ?? 0))]),
  );
  const rules = alliance ? perCellRules(season).filter((r) => r.metrics.every((m) => cells.some((c) => cellMetricId(c.id) === m))) : [];
  const sums = Object.fromEntries(cells.map((c) => [c.id, teams.reduce((s, t) => s + (coverageStat(byTeam.get(t), c.id).mean ?? 0), 0)]));
  const sumByMetric = Object.fromEntries(cells.map((c) => [cellMetricId(c.id), sums[c.id]]));

  return (
    <div className={cn('space-y-2', className)}>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-sm tabular-nums">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-xs font-medium text-muted-foreground">Robot</th>
              {cells.map((c) => (
                <th key={c.id} className="min-w-16 px-1 py-1 text-center text-xs font-medium text-muted-foreground" title={c.label}>
                  {c.short ?? c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => {
              const s = byTeam.get(t);
              return (
                <tr key={t}>
                  <th scope="row" className={cn('whitespace-nowrap px-2 py-1 text-left font-semibold', t === highlightTeam && 'underline decoration-2 underline-offset-2')}>
                    {teamHref ? (
                      <Link href={teamHref(t)} className="inline-flex min-h-9 items-center hover:underline">
                        {t}
                      </Link>
                    ) : (
                      t
                    )}
                  </th>
                  {cells.map((c) => {
                    const st = coverageStat(s, c.id);
                    const step = st.mean === null || st.mean === 0 ? -1 : Math.min(3, Math.floor((st.mean / scale[c.id]) * 4));
                    const dark = step >= 2;
                    return (
                      <td
                        key={c.id}
                        className={cn('rounded-[4px] px-1 py-1 text-center', step < 0 && 'bg-muted/40')}
                        style={step >= 0 ? { background: SEQ[step] } : undefined}
                        title={st.n ? `${t} ${c.label}: ${st.mean!.toFixed(1)} a match, scored in ${Math.round(st.share! * 100)}% of ${st.n}` : `${t} ${c.label}: no data`}
                      >
                        <div className={cn('font-semibold leading-tight', dark ? 'text-white' : st.mean ? 'text-foreground' : 'text-muted-foreground')}>{st.mean === null ? '–' : st.mean.toFixed(1)}</div>
                        <div className={cn('text-[11px] leading-tight', dark ? 'text-white' : step >= 0 ? 'text-foreground/80' : 'text-muted-foreground')}>{st.share === null ? '' : `${Math.round(st.share * 100)}%`}</div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {alliance && (
              <tr>
                <th scope="row" className="border-t px-2 py-1 text-left text-xs font-semibold">
                  Alliance
                </th>
                {cells.map((c) => (
                  <td key={c.id} className="border-t px-1 py-1 text-center font-bold">
                    {sums[c.id].toFixed(1)}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Average made per match, and the share of matches with at least one. Darker = more, compared with the best robot at the event.</p>
      {rules.map((r) => {
        const reached = r.metrics.filter((m) => (sumByMetric[m] ?? 0) >= r.minEach).length;
        const ok = reached >= r.cellsNeeded;
        const Icon = ok ? Check : X;
        return (
          <p key={r.id} className="flex items-start gap-1.5 text-sm">
            <Icon className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-status-good' : 'text-status-critical')} aria-hidden />
            <span>
              <span className="font-semibold">{r.label}:</span> on averages, {reached} of {r.metrics.length} cells reach {r.minEach} (needs {r.cellsNeeded}).
            </span>
          </p>
        );
      })}
    </div>
  );
}
