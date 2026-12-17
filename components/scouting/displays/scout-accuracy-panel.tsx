import { cn } from '@/lib/utils';
import { MIN_ACCURACY_ALLIANCES, entryAccuracy, scoutAccuracy, type AllianceResidual } from '@/lib/scouting/accuracy';
import type { Season } from '@/lib/scouting/types';
import { SampleSizeBadge } from './stat-tiles';

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)}`;

/**
 * Scouted alliance totals against the official score breakdown: per scoring
 * category, and per scout once there is enough data. A steady minus means
 * counts are being missed; a large average miss means noisy counting.
 */
export function ScoutAccuracyPanel({
  season,
  residuals,
  scoutName = (id) => id,
  className,
}: {
  season: Season;
  residuals: readonly AllianceResidual[];
  scoutName?: (scoutId: string) => string;
  className?: string;
}) {
  if (residuals.length === 0) {
    return <p className={cn('text-sm text-muted-foreground', className)}>Needs official results and an alliance with all three robots scouted.</p>;
  }
  const entries = entryAccuracy(season, residuals);
  const scouts = residuals.length >= MIN_ACCURACY_ALLIANCES ? scoutAccuracy(residuals) : [];

  return (
    <div className={cn('space-y-4', className)}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-2 font-medium">Category</th>
              <th className="px-2 py-1.5 text-right font-medium">Scouted</th>
              <th className="px-2 py-1.5 text-right font-medium">Official</th>
              <th className="px-2 py-1.5 text-right font-medium">Difference</th>
              <th className="px-2 py-1.5 text-right font-medium">Average miss</th>
              <th className="py-1.5 pl-2 text-right font-medium">Alliances</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(({ label, unattributed, stats }) => (
              <tr key={label} className="border-b last:border-0">
                <td className="py-1.5 pr-2">
                  {label}
                  {unattributed && <span className="ml-1 text-xs text-muted-foreground">(official count includes non-robot scoring)</span>}
                </td>
                <td className="px-2 py-1.5 text-right">{stats.meanScouted.toFixed(1)}</td>
                <td className="px-2 py-1.5 text-right">{stats.meanOfficial.toFixed(1)}</td>
                <td className={cn('px-2 py-1.5 text-right font-semibold', Math.abs(stats.bias) > Math.max(1, stats.meanOfficial * 0.1) && 'text-status-critical')}>{signed(stats.bias)}</td>
                <td className="px-2 py-1.5 text-right">{stats.meanAbs.toFixed(1)}</td>
                <td className="py-1.5 pl-2 text-right">
                  <SampleSizeBadge n={stats.n} noun="alliances" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Average per alliance. Difference = scouted − official, so a minus means scouts missed some.</p>

      {residuals.length < MIN_ACCURACY_ALLIANCES ? (
        <p className="text-sm text-muted-foreground">
          Per-scout numbers appear after {MIN_ACCURACY_ALLIANCES} fully scouted alliances ({residuals.length} so far).
        </p>
      ) : (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">By scout (points, shared with the alliance&apos;s other two scouts)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">Scout</th>
                  <th className="px-2 py-1.5 text-right font-medium">Difference</th>
                  <th className="px-2 py-1.5 text-right font-medium">Average miss</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Alliances</th>
                </tr>
              </thead>
              <tbody>
                {scouts.map(({ scout, stats }) => (
                  <tr key={scout} className="border-b last:border-0">
                    <td className="py-1.5 pr-2">{scoutName(scout)}</td>
                    <td className="px-2 py-1.5 text-right font-semibold">{signed(stats.bias)}</td>
                    <td className="px-2 py-1.5 text-right">{stats.meanAbs.toFixed(1)}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <SampleSizeBadge n={stats.n} noun="alliances" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
