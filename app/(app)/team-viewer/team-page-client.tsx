'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import { getResolvableImageUrl, cn } from '@/lib/utils';
import { getSeason } from '@/lib/games/seasons';
import { OUR_TEAM, matchHref } from '@/lib/scouting/links';
import type { CrossCheckRow, RatingSource } from '@/lib/scouting/external';
import { pitClaims, robotFacts, type TeamInfo } from '@/lib/scouting/pit';
import { allianceOf, nextMatch, type ScheduleMatch } from '@/lib/scouting/schedule';
import type { TeamSummary } from '@/lib/scouting/types';
import { endgameText, eventAverage, isStale, labelFor, rankAll, reliabilityText, seriesMetrics, tileMetrics } from '@/lib/scouting/view';
import { ConstrainedRadar, radarGroups } from '@/components/scouting/displays/constrained-radar';
import { DistributionStrip } from '@/components/scouting/displays/distribution-strip';
import { ExternalCrossCheck } from '@/components/scouting/displays/external-cross-check';
import { NotesFeed } from '@/components/scouting/displays/notes-feed';
import { PerMatchChart } from '@/components/scouting/displays/per-match-chart';
import { ReliabilityStrip, StatusLegend } from '@/components/scouting/displays/reliability-strip';
import { StartZoneMap } from '@/components/scouting/displays/start-zone-map';
import { SampleSizeBadge, StatWithRank, spreadDetail } from '@/components/scouting/displays/stat-tiles';
import { EmptyState, NativePicker, Panel, useSetParam } from '@/components/scouting/page-parts';

export interface TeamPageProps {
  year: string;
  eventId: string;
  team: string;
  summaries: TeamSummary[];
  schedule: ScheduleMatch[];
  info: Record<string, TeamInfo>;
  cross: { rating: RatingSource; rows: CrossCheckRow[] } | null;
}

/**
 * Team page: everything we know about one robot at this event, built only
 * from library components and the season registry.
 */
export function TeamPageClient({ year, eventId, team, summaries, schedule, info, cross }: TeamPageProps) {
  const season = getSeason(year);
  const setParam = useSetParam();

  const teams = useMemo(() => {
    const all = new Set([...Object.keys(info), ...summaries.map((s) => s.team)]);
    return [...all].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  }, [info, summaries]);
  const selected = teams.includes(team) ? team : (summaries.find((s) => s.reports > 0)?.team ?? teams[0] ?? '');
  const summary = summaries.find((s) => s.team === selected) ?? null;
  const ti = info[selected];

  const ranks = useMemo(() => rankAll(summaries, season), [summaries, season]);
  const metricsForStrip = useMemo(() => seriesMetrics(season).filter((m) => m.id !== 'points'), [season]);
  const averages = useMemo(
    () => Object.fromEntries(season.metrics.map((m) => [m.id, eventAverage(summaries, m.id)])),
    [summaries, season],
  );
  // Every team on the same scale, so a strip can be compared with another team's.
  const scaleMax = useMemo(
    () => Object.fromEntries(season.metrics.map((m) => [m.id, Math.max(0, ...summaries.map((s) => s.metrics[m.id]?.max ?? 0))])),
    [summaries, season],
  );

  if (teams.length === 0) {
    return (
      <EmptyState title="No teams at this event yet">
        Import the event on the Admin page, then scout some matches.
      </EmptyState>
    );
  }

  const next = nextMatch(schedule, { team: selected });
  const pointsMetric = season.metrics.find((m) => m.id === 'points')!;
  const facts = robotFacts(ti?.robot);
  // One quiet tile instead of a "no data" tile per defense dimension.
  const rated = season.metrics.some((m) => m.unit === 'rating' && (summary?.metrics[m.id]?.n ?? 0) > 0);
  const claims = pitClaims(season, ti?.capabilities);

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-wrap items-start gap-4 rounded-xl border bg-card p-4">
        {ti?.photoUrl ? (
          <a href={getResolvableImageUrl(ti.photoUrl)} target="_blank" rel="noreferrer" className="block shrink-0" aria-label={`Open photo of team ${selected}'s robot`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getResolvableImageUrl(ti.photoUrl)} alt={`Team ${selected} robot`} className="size-24 rounded-lg border object-cover" />
          </a>
        ) : (
          <div className="flex size-24 shrink-0 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">No photo</div>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className={cn('text-3xl font-bold tabular-nums', selected === OUR_TEAM && 'underline decoration-4 underline-offset-4')}>{selected}</h1>
            <span className="truncate text-lg text-muted-foreground">{ti?.nickname ?? ti?.name ?? ''}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {facts.length > 0 ? <span>{facts.join(' · ')}</span> : <span className="text-muted-foreground">Not pit scouted</span>}
            <SampleSizeBadge n={summary?.reports ?? 0} noun="scouted matches" />
          </div>
          {summary && summary.reports > 0 && <p className="text-sm text-muted-foreground">{reliabilityText(summary, season)}</p>}
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto sm:flex-col sm:items-stretch">
          <NativePicker
            label="Team"
            value={selected}
            onChange={(t) => setParam('team', t)}
            options={teams.map((t) => ({ value: t, label: info[t]?.nickname ? `${t} · ${info[t].nickname}` : t }))}
            className="min-w-48"
          />
          {next && (
            <Link href={matchHref(eventId, next.matchKey)} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
              Next: {next.label} ({allianceOf(next, selected)}) <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </section>

      {summary && isStale(summary, season) && (
        <p className="flex items-center gap-2 rounded-lg border border-status-warning px-3 py-2 text-sm">
          <TriangleAlert className="size-4 shrink-0 text-status-warning" aria-hidden />
          Built with an older season file (v{summary.seasonVersion}, now v{season.version}). An admin can recompute summaries on the Schedule page.
        </p>
      )}

      {!summary || summary.reports === 0 ? (
        <>
          <EmptyState title={`No scouted matches for ${selected} yet`}>Stats appear after the first report is uploaded.</EmptyState>
          {claims.length > 0 && <NotesFeed season={season} summary={null} pitClaims={claims} />}
        </>
      ) : (
        <>
          {/* Headline stats, each with its in-event rank and n */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatWithRank
              metric={{ ...pointsMetric, label: 'Expected points' }}
              stats={summary.metrics.points}
              value={summary.expected.points ?? null}
              rank={ranks.points?.[selected]}
              detail={summary.pFunctional != null && summary.metrics.points ? `${Math.round(summary.pFunctional * 100)}% worked × ${summary.metrics.points.mean.toFixed(1)} when working` : undefined}
            />
            {tileMetrics(season)
              .filter((m) => m.unit !== 'rating' || rated)
              .map((m) => (
                <StatWithRank key={m.id} metric={m} stats={summary.metrics[m.id]} rank={ranks[m.id]?.[selected]} detail={spreadDetail(summary.metrics[m.id], m)} />
              ))}
            {!rated && season.defense.length > 0 && (
              <div className="flex flex-col justify-between gap-1 rounded-lg border border-dashed px-3 py-2.5">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Defense ratings</div>
                <div className="text-sm text-muted-foreground">Not rated: no scouted match with defense played</div>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <Panel title="Every match" aside="Bars stack by phase; markers show trouble">
              <PerMatchChart season={season} rows={summary.rows} eventAverages={averages} height={240} />
            </Panel>
            <div className="space-y-4">
              <Panel title="Reliability">
                <ReliabilityStrip season={season} summary={summary} />
                <StatusLegend />
              </Panel>
              <Panel title="Endgame and start">
                <p className="text-sm">
                  <span className="font-semibold">{endgameText(summary, season)}</span>
                  {summary.endgame.best && summary.endgame.best !== season.endgame.tiers[0]?.id && (
                    <span className="text-muted-foreground"> · best: {season.endgame.tiers.find((t) => t.id === summary.endgame.best)?.label}</span>
                  )}
                </p>
                <StartZoneMap season={season} teams={[{ team: selected, startZones: summary.startZones }]} />
              </Panel>
            </div>
          </div>

          {(radarGroups(season).length > 0 || cross) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {radarGroups(season).map((g) => (
                <Panel key={g.id} title={`${labelFor(season.pieces, g.cells[0].piece)} by ${g.cells[0].level ? 'level' : 'target'}`} aside="Every level, or only one?">
                  <ConstrainedRadar cells={g.cells} teams={[summary]} />
                </Panel>
              ))}
              {cross && (
                <Panel title="Cross-check">
                  <ExternalCrossCheck rating={cross.rating} rows={cross.rows.filter((r) => r.team === selected)} showAll />
                </Panel>
              )}
            </div>
          )}

          {metricsForStrip.length > 0 && (
            <Panel title="Spread per match" aside="Same scale for every team at this event">
              <DistributionStrip metrics={metricsForStrip} rows={summary.rows} stats={summary.metrics} scaleMax={scaleMax} eventAverages={averages} />
            </Panel>
          )}

          {(summary.defense.pointsDefended || summary.defense.defendedMatches > 0) && (
            <Panel title="Under defense">
              <p className="text-sm">
                {summary.defense.pointsDefended ? (
                  <>
                    Defended: <span className="font-semibold tabular-nums">{summary.defense.pointsDefended.mean.toFixed(1)} pts</span> avg in {summary.defense.pointsDefended.n}
                  </>
                ) : (
                  'Not defended in a working match'
                )}
                {summary.defense.pointsUndefended && (
                  <>
                    {' '}· undefended: <span className="font-semibold tabular-nums">{summary.defense.pointsUndefended.mean.toFixed(1)} pts</span> avg in {summary.defense.pointsUndefended.n}
                  </>
                )}
              </p>
            </Panel>
          )}

          <Panel title="Notes">
            <NotesFeed season={season} summary={summary} pitClaims={claims} />
          </Panel>
        </>
      )}
    </div>
  );
}
