import { cn } from '@/lib/utils';
import type { Season, TeamSummary } from '@/lib/scouting/types';
import { labelFor } from '@/lib/scouting/view';
import { STATUS_META } from '../meta';

export interface PitClaim {
  label: string;
  value: string;
}

/**
 * Scout notes and failure tags, newest first. Pit claims are kept in their
 * own section, labelled as claims, so nobody mistakes them for what matches showed.
 */
export function NotesFeed({
  season,
  summary,
  pitClaims,
  limit,
  className,
}: {
  season: Season;
  summary: TeamSummary | null | undefined;
  pitClaims?: PitClaim[];
  limit?: number;
  className?: string;
}) {
  const notes = [...(summary?.notes ?? [])].reverse().slice(0, limit);
  return (
    <div className={cn('space-y-4', className)}>
      <section>
        <h4 className="mb-2 text-sm font-semibold">From matches</h4>
        {notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {notes.map((n) => {
              const meta = STATUS_META[n.status];
              const Icon = meta.icon;
              return (
                <li key={n.matchKey} className="flex gap-3 px-3 py-2">
                  <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{n.label}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{n.note}</p>
                    {(n.status !== 'normal' || n.tags.length > 0) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {n.status !== 'normal' && (
                          <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium', meta.bg, meta.text)}>
                            <Icon className="size-3" aria-hidden /> {meta.label}
                          </span>
                        )}
                        {n.tags.map((t) => (
                          <span key={t} className="rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {labelFor(season.failureTags, t)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {pitClaims && pitClaims.length > 0 && (
        <section>
          <h4 className="mb-2 text-sm font-semibold">
            Pit claims <span className="font-normal text-muted-foreground">(what the team told us, not what we saw)</span>
          </h4>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-sm">
            {pitClaims.map((c) => (
              <div key={c.label} className="contents">
                <dt className="text-muted-foreground">{c.label}</dt>
                <dd>{c.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
