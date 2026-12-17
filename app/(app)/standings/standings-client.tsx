'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { getSeason } from '@/lib/games/seasons';
import { useScouts } from '@/hooks/use-scouts';
import type { AllianceResidual } from '@/lib/scouting/accuracy';
import { cellMetricId } from '@/lib/scouting/define-season';
import type { CrossCheckRow, RatingSource } from '@/lib/scouting/external';
import { OUR_TEAM, teamHref } from '@/lib/scouting/links';
import { pitClaims } from '@/lib/scouting/pit';
import type { TeamSummary } from '@/lib/scouting/types';
import { CoverageMatrix, coverageCells } from '@/components/scouting/displays/coverage-matrix';
import { ExternalCrossCheck } from '@/components/scouting/displays/external-cross-check';
import { ScoutAccuracyPanel } from '@/components/scouting/displays/scout-accuracy-panel';
import { TeamMetricTable } from '@/components/scouting/displays/team-metric-table';
import { toggleClass } from '@/components/scouting/meta';
import { EmptyState, Panel } from '@/components/scouting/page-parts';

export interface StandingsProps {
  year: string;
  eventId: string;
  summaries: TeamSummary[];
  /** team -> pit capability answers. */
  claims: Record<string, Record<string, unknown> | null>;
  rating: RatingSource | null;
  crossRows: CrossCheckRow[];
  residuals: AllianceResidual[];
}

/** A filter is either something seen in a match or something a team claimed in the pits. */
type Filter = { kind: 'seen'; id: string; label: string; test: (s: TeamSummary) => boolean } | { kind: 'claim'; id: string; label: string; test: (s: TeamSummary) => boolean };

export function StandingsClient({ year, eventId, summaries, claims, rating, crossRows, residuals }: StandingsProps) {
  const season = getSeason(year);
  const { scouts } = useScouts();
  const [active, setActive] = useState<string[]>([]);
  const [allCross, setAllCross] = useState(false);

  const filters = useMemo<Filter[]>(() => {
    const seen: Filter[] = season.cells.map((c) => ({
      kind: 'seen',
      id: `seen:${c.id}`,
      label: c.short ?? c.label,
      test: (s) => (s.metrics[cellMetricId(c.id)]?.max ?? 0) > 0,
    }));
    for (const t of season.endgame.tiers.slice(1)) {
      seen.push({ kind: 'seen', id: `seen:tier:${t.id}`, label: t.label, test: (s) => (s.endgame.tiers[t.id]?.achieved ?? 0) > 0 });
    }
    const claimed: Filter[] = season.pit.capabilities.map((c) => ({
      kind: 'claim',
      id: `claim:${c.id}`,
      label: c.label,
      test: (s) => (pitClaims(season, claims[s.team]).find((x) => x.label === c.label)?.value ?? 'No').startsWith('Yes'),
    }));
    return [...seen, ...claimed];
  }, [season, claims]);

  if (summaries.length === 0) {
    return <EmptyState title="No teams scouted yet">Standings appear after the first match report is uploaded.</EmptyState>;
  }

  const chosen = filters.filter((f) => active.includes(f.id));
  const filter = chosen.length ? (s: TeamSummary) => chosen.every((f) => f.test(s)) : undefined;
  const shownTeams = summaries.filter((s) => (filter ? filter(s) : true));
  const toggle = (id: string) => setActive((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const reports = summaries.reduce((s, x) => s + x.reports, 0);
  const coverage = coverageCells(season).length >= 2;
  const scoutName = (id: string) => scouts.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold">Standings</h1>
        <span className="text-sm text-muted-foreground tabular-nums">
          {summaries.length} teams · {reports} scouted matches
        </span>
      </header>

      <Panel title="Filter" aside={chosen.length ? `${shownTeams.length} of ${summaries.length} teams match` : 'Ranks always count every team with data'}>
        {(['seen', 'claim'] as const).map((kind) => {
          const list = filters.filter((f) => f.kind === kind);
          if (list.length === 0) return null;
          return (
            <div key={kind} className="flex flex-wrap items-center gap-2">
              <span className="w-28 shrink-0 text-xs font-medium text-muted-foreground">{kind === 'seen' ? 'Done in a match' : 'Pit claims'}</span>
              {list.map((f) => (
                <button key={f.id} type="button" aria-pressed={active.includes(f.id)} onClick={() => toggle(f.id)} className={cn(toggleClass(active.includes(f.id)), 'whitespace-nowrap')}>
                  {f.label}
                </button>
              ))}
            </div>
          );
        })}
        {chosen.length > 0 && (
          <button type="button" onClick={() => setActive([])} className="min-h-11 text-sm font-medium underline underline-offset-2">
            Clear filters
          </button>
        )}
      </Panel>

      <TeamMetricTable season={season} summaries={summaries} highlightTeam={OUR_TEAM} teamHref={(t) => teamHref(eventId, t)} filter={filter} />

      {coverage && (
        <Panel title="Who scores where" aside="Per match, and how often at all">
          <CoverageMatrix
            season={season}
            teams={shownTeams.map((s) => s.team)}
            summaries={summaries}
            highlightTeam={OUR_TEAM}
            teamHref={(t) => teamHref(eventId, t)}
          />
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Cross-check"
          aside={
            rating && (
              <button type="button" onClick={() => setAllCross((v) => !v)} className="min-h-11 font-medium underline underline-offset-2">
                {allCross ? 'Only flagged teams' : 'All teams'}
              </button>
            )
          }
        >
          <ExternalCrossCheck rating={rating} rows={crossRows} showAll={allCross} highlightTeam={OUR_TEAM} teamHref={(t) => teamHref(eventId, t)} />
        </Panel>
        <Panel title="Scouting accuracy" aside="Scouted alliance totals vs official">
          <ScoutAccuracyPanel season={season} residuals={residuals} scoutName={scoutName} />
        </Panel>
      </div>
    </div>
  );
}
