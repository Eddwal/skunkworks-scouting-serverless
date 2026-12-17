import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GAP_FLAG, type CrossCheckRow, type RatingSource } from '@/lib/scouting/external';
import { formatRank } from '@/lib/scouting/rank';

function fetched(rating: RatingSource): string {
  if (!rating.fetchedAt) return rating.note;
  const d = new Date(rating.fetchedAt);
  return `${rating.note} Fetched ${d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`;
}

/**
 * Scouted points rank next to an outside rating's rank. Gaps of 5 or more are
 * flagged: either the scouting or the rating is missing something, and the
 * team is worth a second look.
 */
export function ExternalCrossCheck({
  rating,
  rows,
  showAll = false,
  highlightTeam,
  teamHref,
  className,
}: {
  rating: RatingSource | null;
  rows: readonly CrossCheckRow[];
  /** Every team, not just the flagged ones. */
  showAll?: boolean;
  highlightTeam?: string;
  teamHref?: (team: string) => string;
  className?: string;
}) {
  if (!rating) {
    return <p className={cn('text-sm text-muted-foreground', className)}>No outside rating yet: it needs TBA OPRs (fetched on event import) or about 8 played matches per team.</p>;
  }
  const shown = showAll ? rows.filter((r) => r.externalRank) : rows.filter((r) => r.flagged);
  return (
    <div className={cn('space-y-2', className)}>
      {shown.length === 0 ? (
        <p className="text-sm">No team&apos;s scouted rank is {GAP_FLAG} or more places from its {rating.label} rank.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-2 font-medium">Team</th>
                <th className="px-2 py-1.5 text-right font-medium">Scouted points</th>
                <th className="px-2 py-1.5 text-right font-medium">{rating.label}</th>
                <th className="py-1.5 pl-2 text-right font-medium">Gap</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.team} className={cn('border-b last:border-0', r.team === highlightTeam && 'bg-muted/60')}>
                  <td className="py-1.5 pr-2 font-semibold">
                    {teamHref ? (
                      <Link href={teamHref(r.team)} className="underline-offset-2 hover:underline">
                        {r.team}
                      </Link>
                    ) : (
                      r.team
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {r.scouted?.toFixed(1) ?? '–'} <span className="text-xs text-muted-foreground">{r.scoutedRank ? formatRank(r.scoutedRank) : ''}</span>
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {r.external?.toFixed(1) ?? '–'} <span className="text-xs text-muted-foreground">{r.externalRank ? formatRank(r.externalRank) : ''}</span>
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    {r.gap === null ? (
                      '–'
                    ) : (
                      <span className={cn('inline-flex items-center gap-1', r.flagged && 'font-semibold')}>
                        {r.flagged && <TriangleAlert className="size-4 text-status-warning" aria-label="Worth a second look" />}
                        {r.gap > 0 ? `we rank ${r.gap} lower` : r.gap < 0 ? `we rank ${-r.gap} higher` : 'same'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{fetched(rating)}</p>
    </div>
  );
}
