import { cn } from '@/lib/utils';
import type { MatchRow, Season, TeamSummary } from '@/lib/scouting/types';
import { labelFor, reliabilityText } from '@/lib/scouting/view';
import { STATUS_META } from '../meta';

/**
 * One cell per match, colored by status with an icon, and the counts in
 * words: "Worked 7 of 9 · died 1 (Q23: intake)".
 */
export function ReliabilityStrip({
  season,
  summary,
  compact = false,
  className,
}: {
  season: Season;
  summary: TeamSummary | null | undefined;
  compact?: boolean;
  className?: string;
}) {
  if (!summary || summary.rows.length === 0) {
    return <div className={cn('text-sm text-muted-foreground', className)}>No matches scouted yet</div>;
  }
  return (
    <div className={cn('space-y-2', className)}>
      <ol className="flex flex-wrap gap-1" aria-label="Match by match status">
        {summary.rows.map((row) => (
          <StatusCell key={row.reportId} row={row} season={season} compact={compact} />
        ))}
      </ol>
      {!compact && <p className="text-sm leading-snug">{reliabilityText(summary, season)}</p>}
    </div>
  );
}

function StatusCell({ row, season, compact }: { row: MatchRow; season: Season; compact: boolean }) {
  const meta = STATUS_META[row.status];
  const Icon = meta.icon;
  const tags = row.failureTags.map((t) => labelFor(season.failureTags, t)).join(', ');
  const title = `${row.label}: ${meta.label}${row.troublePhase ? ` in ${season.phases[row.troublePhase].label.toLowerCase()}` : ''}${tags ? ` (${tags})` : ''}${row.tipped ? ', tipped' : ''}`;
  return (
    <li className="flex flex-col items-center gap-0.5" title={title} aria-label={title}>
      <span
        className={cn(
          'flex items-center justify-center rounded-md',
          compact ? 'size-7' : 'size-10',
          meta.bg,
          meta.text,
          row.tipped && 'ring-2 ring-offset-1 ring-foreground',
        )}
      >
        <Icon className={compact ? 'size-4' : 'size-5'} aria-hidden />
      </span>
      {!compact && <span className="text-[11px] tabular-nums text-muted-foreground">{row.label}</span>}
    </li>
  );
}

/** Status legend: the icon and label carry the meaning, color only reinforces it. */
export function StatusLegend({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
      {Object.entries(STATUS_META).map(([status, meta]) => {
        const Icon = meta.icon;
        return (
          <li key={status} className="inline-flex items-center gap-1">
            <span className={cn('inline-flex size-4 items-center justify-center rounded', meta.bg, meta.text)}>
              <Icon className="size-3" aria-hidden />
            </span>
            {meta.label}
          </li>
        );
      })}
    </ul>
  );
}
