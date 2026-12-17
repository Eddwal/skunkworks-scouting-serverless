import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { AlliancePrediction, MatchPrediction } from '@/lib/scouting/predict';
import { PHASE_IDS, type PhaseId, type Season } from '@/lib/scouting/types';
import { PHASE_META } from '../meta';
import { niceMax } from './per-match-chart';
import { SampleSizeBadge } from './stat-tiles';

export interface AllianceBarProps {
  season: Season;
  prediction: MatchPrediction;
  /** Our team, outlined wherever it appears. */
  highlightTeam?: string;
  teamHref?: (team: string) => string;
  className?: string;
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

/**
 * The six robots on one points axis. Each alliance is a bar made of its three
 * robots' expected contributions (each split by phase), with the bootstrap's
 * 10th–90th percentile range under it and the chance of winning above.
 */
export function AllianceBar({ season, prediction, highlightTeam, teamHref, className }: AllianceBarProps) {
  const phases = PHASE_IDS.filter((p) => p !== 'endgame' || season.endgame.tiers.length > 1 || season.cells.some((c) => c.phases.includes('endgame')));
  const robotSum = (a: AlliancePrediction) => a.robots.reduce((s, r) => s + r.total, 0);
  const top = niceMax(Math.max(prediction.red.hi, prediction.blue.hi, robotSum(prediction.red), robotSum(prediction.blue)));
  const pRed = prediction.pRedWin;
  const cal = prediction.calibration;

  return (
    <div className={cn('space-y-4', className)}>
      <div className="space-y-1">
        <div className="flex items-baseline justify-between text-sm font-semibold tabular-nums">
          <span>Red wins {pct(pRed)}</span>
          <span>Blue wins {pct(1 - pRed)}</span>
        </div>
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`Chance of winning: red ${pct(pRed)}, blue ${pct(1 - pRed)}`}>
          <div className="bg-alliance-red" style={{ width: `${pRed * 100}%` }} />
          <div className="flex-1 bg-alliance-blue" />
        </div>
      </div>

      {(['red', 'blue'] as const).map((side) => (
        <AllianceRow key={side} side={side} alliance={prediction[side]} top={top} phases={phases} highlightTeam={highlightTeam} />
      ))}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {phases.map((p) => (
          <span key={p} className="flex items-center gap-1.5 capitalize">
            <span className={cn('inline-block size-3 rounded-sm', PHASE_META[p].bg)} aria-hidden />
            {season.phases[p]?.label ?? p}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-5 bg-foreground" aria-hidden />
          likely range (10th–90th percentile)
        </span>
      </div>

      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-1.5 pr-2 font-medium">Robot</th>
            {phases.map((p) => (
              <th key={p} className="px-2 py-1.5 text-right font-medium capitalize">
                {season.phases[p]?.label ?? p}
              </th>
            ))}
            <th className="px-2 py-1.5 text-right font-medium">Expected</th>
            <th className="py-1.5 pl-2 text-right font-medium">Data</th>
          </tr>
        </thead>
        <tbody>
          {(['red', 'blue'] as const).flatMap((side) =>
            prediction[side].robots.map((r) => (
              <tr key={`${side}-${r.team}`} className={cn('border-b last:border-0', r.team === highlightTeam && 'bg-muted/60')}>
                <td className="py-1.5 pr-2">
                  <span className={cn('mr-2 inline-block h-3 w-1 rounded-full align-middle', side === 'red' ? 'bg-alliance-red' : 'bg-alliance-blue')} aria-label={side} />
                  {teamHref ? (
                    <Link href={teamHref(r.team)} className="font-semibold underline-offset-2 hover:underline">
                      {r.team}
                    </Link>
                  ) : (
                    <span className="font-semibold">{r.team}</span>
                  )}
                </td>
                {phases.map((p) => (
                  <td key={p} className="px-2 py-1.5 text-right">
                    {r.phases[p].toFixed(1)}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right font-semibold">{r.total.toFixed(1)}</td>
                <td className="py-1.5 pl-2 text-right">{r.n === 0 ? <span className="text-xs text-muted-foreground">event average</span> : <SampleSizeBadge n={r.n} />}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>

      <p className="text-xs text-muted-foreground">
        Expected = average over each robot&apos;s scouted matches, failures included. Fouls not counted.{' '}
        {cal.matches > 0 && cal.factor !== 1
          ? `Scaled ×${cal.factor.toFixed(2)} to match official scores from ${cal.matches} played matches.`
          : `Not yet checked against official scores (${cal.matches} usable matches; needs 15).`}
      </p>
    </div>
  );
}

function AllianceRow({ side, alliance, top, phases, highlightTeam }: { side: 'red' | 'blue'; alliance: AlliancePrediction; top: number; phases: PhaseId[]; highlightTeam?: string }) {
  const x = (v: number) => `${(Math.max(0, v) / top) * 100}%`;
  const capped = alliance.robots.reduce((s, r) => s + r.total, 0) - alliance.mean;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('text-sm font-semibold capitalize', side === 'red' ? 'text-alliance-red' : 'text-alliance-blue')}>{side}</span>
        <span className="text-sm tabular-nums">
          <span className="text-lg font-bold">{Math.round(alliance.mean)}</span> pts <span className="text-muted-foreground">({Math.round(alliance.lo)}–{Math.round(alliance.hi)})</span>
        </span>
      </div>
      <div className={cn('relative border-l-4 pl-1', side === 'red' ? 'border-alliance-red' : 'border-alliance-blue')}>
        <div className="flex h-11 gap-0.5">
          {alliance.robots.map((r) => (
            <div
              key={r.team}
              className={cn('relative flex h-full overflow-hidden rounded-[4px]', r.team === highlightTeam && 'ring-2 ring-foreground ring-offset-1 ring-offset-background')}
              style={{ width: x(r.total) }}
              title={`${r.team}: ${r.total.toFixed(1)} expected`}
            >
              {phases.map((p) => (
                <div key={p} className={PHASE_META[p].bg} style={{ width: r.total > 0 ? `${(r.phases[p] / r.total) * 100}%` : 0 }} />
              ))}
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white [text-shadow:0_0_3px_rgb(0_0_0/0.7)]">{r.total >= top * 0.05 ? r.team : ''}</span>
            </div>
          ))}
        </div>
        <div className="relative mt-1 h-2" aria-hidden>
          <div className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-foreground" style={{ left: x(alliance.lo), width: `calc(${x(alliance.hi)} - ${x(alliance.lo)})` }} />
          <div className="absolute top-0 h-2 w-0.5 bg-foreground" style={{ left: x(alliance.mean) }} />
        </div>
      </div>
      {capped > 1 && <p className="text-xs text-muted-foreground">Alliance limits take about {Math.round(capped)} pts off the robots&apos; sum.</p>}
    </div>
  );
}
