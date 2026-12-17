'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { getSeason } from '@/lib/games/seasons';
import type { Station } from '@/lib/scouting/report';
import type { FixtureMatch } from '@/lib/scouting/fixtures';
import type { TeamSummary } from '@/lib/scouting/types';
import { eventAverage, rankAll, seriesMetrics, tileMetrics } from '@/lib/scouting/view';
import { emptyCore } from '@/lib/scouting/report';
import { ExactCounter, EstimateCounter } from '@/components/scouting/inputs/counters';
import { BurstTimer, type Burst } from '@/components/scouting/inputs/burst-timer';
import { RatingPicker, SeatPicker, StatusPicker, TagChips, TierPicker, ZonePicker, type StatusValue } from '@/components/scouting/inputs/pickers';
import { GeneratedMatchForm } from '@/components/scouting/form/generated-match-form';
import { SampleSizeBadge, StatWithRank, spreadDetail } from '@/components/scouting/displays/stat-tiles';
import { TeamMetricTable } from '@/components/scouting/displays/team-metric-table';
import { PerMatchChart } from '@/components/scouting/displays/per-match-chart';
import { ReliabilityStrip, StatusLegend } from '@/components/scouting/displays/reliability-strip';
import { NotesFeed } from '@/components/scouting/displays/notes-feed';
import { DistributionStrip } from '@/components/scouting/displays/distribution-strip';
import { StartZoneMap } from '@/components/scouting/displays/start-zone-map';
import { AllianceBar } from '@/components/scouting/displays/alliance-bar';
import { predictMatch } from '@/lib/scouting/predict';
import type { AllianceResidual } from '@/lib/scouting/accuracy';
import type { CrossCheckRow, RatingSource } from '@/lib/scouting/external';
import { CoverageMatrix } from '@/components/scouting/displays/coverage-matrix';
import { ConstrainedRadar, radarGroups } from '@/components/scouting/displays/constrained-radar';
import { ExternalCrossCheck } from '@/components/scouting/displays/external-cross-check';
import { LocationHeatmap, type FieldPoint } from '@/components/scouting/displays/location-heatmap';
import { ScoutAccuracyPanel } from '@/components/scouting/displays/scout-accuracy-panel';

export type GalleryState = 'full' | 'early' | 'empty';

function Section({ id, title, needs, children }: { id: string; title: string; needs: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-4" data-gallery-section={id}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground">Needs from season: {needs}</span>
      </header>
      {children}
    </section>
  );
}

export function GalleryClient({
  year,
  state,
  eventId,
  summaries,
  schedule,
  cross,
  residuals,
  points,
}: {
  year: string;
  state: GalleryState;
  eventId: string;
  summaries: TeamSummary[];
  schedule: FixtureMatch[];
  cross: { rating: RatingSource; rows: CrossCheckRow[] } | null;
  residuals: AllianceResidual[];
  points: FieldPoint[];
}) {
  const season = getSeason(year);
  const ranks = useMemo(() => rankAll(summaries, season), [summaries, season]);
  const averages = useMemo(() => Object.fromEntries(seriesMetrics(season).map((m) => [m.id, eventAverage(summaries, m.id)])), [summaries, season]);

  // Default to the team with the most trouble, so reliability and notes have content.
  const defaultTeam = useMemo(() => {
    const sorted = [...summaries].sort((a, b) => b.reliability.incidents.length - a.reliability.incidents.length || b.reports - a.reports);
    return sorted[0]?.team ?? '';
  }, [summaries]);
  const [team, setTeam] = useState(defaultTeam);
  const summary = summaries.find((s) => s.team === team) ?? null;

  // Input demo state
  const firstCell = season.cells[0];
  const exactCell = season.cells.find((c) => c.input === 'exact');
  const [exact, setExact] = useState(3);
  const [missed, setMissed] = useState(1);
  const [estimate, setEstimate] = useState(25);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [burstStart] = useState(() => Date.now());
  const [status, setStatus] = useState<StatusValue>({ status: 'dead', troublePhase: 'teleop', failureTags: [season.failureTags[0]?.id ?? 'other'], tipped: false });
  const [tier, setTier] = useState(emptyCore(season).endgame);
  const [zone, setZone] = useState<string | null>(season.startZones[0]?.id ?? null);
  const [intake, setIntake] = useState<string[]>(season.intakeSources.slice(0, 1).map((s) => s.id));
  const [ratings, setRatings] = useState<Record<string, number | null>>({});
  const [seat, setSeat] = useState<Station | null>('blue2');
  const match = schedule[0];

  const scaleMax = useMemo(() => Object.fromEntries(season.metrics.map((m) => [m.id, Math.max(0, ...summaries.map((s) => s.metrics[m.id]?.max ?? 0))])), [summaries, season]);
  const prediction = useMemo(() => (match ? predictMatch(season, match.red, match.blue, summaries, { samples: 1000 }) : null), [match, season, summaries]);

  const pitClaims = season.pit.capabilities.slice(0, 3).map((c, i) => ({ label: c.label, value: i % 2 ? 'No' : 'Yes' }));

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Sections">
        {['inputs', 'form', 'badges', 'tiles', 'table', 'per-match', 'distribution', 'reliability', 'zones', 'alliance', 'coverage', 'radar', 'cross-check', 'accuracy', 'locations', 'notes'].map((id) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
            {id}
          </a>
        ))}
      </nav>

      <Section id="inputs" title="Inputs" needs="cells, input modes, tiers, zones, tags, defense dimensions">
        <div className="grid gap-4 md:grid-cols-2">
          {exactCell ? (
            <ExactCounter label={exactCell.label} hint="ExactCounter" value={exact} onChange={setExact} missed={exactCell.trackMisses ? { value: missed, onChange: setMissed } : undefined} />
          ) : (
            <ExactCounter label="Exact count" hint="ExactCounter (no exact cell in this season)" value={exact} onChange={setExact} />
          )}
          <EstimateCounter label={firstCell?.label ?? 'Estimate'} hint="EstimateCounter" value={estimate} onChange={setEstimate} />
          <BurstTimer label={`${firstCell?.label ?? 'Pieces'} (BurstTimer)`} bursts={bursts} onChange={setBursts} phaseStartedAt={burstStart} />
          <div className="space-y-4 rounded-xl border p-3">
            <SeatPicker value={seat} onChange={setSeat} match={match} />
          </div>
          <div className="rounded-xl border p-3">
            <StatusPicker season={season} value={status} onChange={setStatus} />
          </div>
          <div className="space-y-4 rounded-xl border p-3">
            {season.endgame.tiers.length > 1 ? <TierPicker tiers={season.endgame.tiers} value={tier} onChange={setTier} /> : <p className="text-sm text-muted-foreground">TierPicker: no tiers declared yet</p>}
            <ZonePicker season={season} value={zone} onChange={setZone} />
            <TagChips label="Picked up from (TagChips)" options={season.intakeSources} value={intake} onChange={setIntake} />
          </div>
          <div className="space-y-4 rounded-xl border p-3 md:col-span-2">
            {season.defense.map((d) => (
              <RatingPicker key={d.id} dimension={d} value={ratings[d.id] ?? null} onChange={(v) => setRatings({ ...ratings, [d.id]: v })} />
            ))}
          </div>
        </div>
      </Section>

      <Section id="form" title="Generated match form" needs="phases, cells, support actions, tiers, zones, tags, defense">
        <div className="mx-auto max-w-2xl">
          <GeneratedMatchForm
            key={year}
            season={season}
            eventId={eventId}
            matchKey={match?.matchKey ?? `${eventId}_qm1`}
            team={match?.blue[1] ?? '1'}
            station="blue2"
            scoutId="gallery"
            opponents={match?.red ?? []}
            submitLabel="Validate (not saved)"
            onSubmit={(r) => {
              toast.success(`Valid report: ${Object.keys(r.body.cells).length} cells, status ${r.core.status}`);
            }}
          />
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
        <label htmlFor="gallery-team" className="font-medium">
          Team shown below
        </label>
        <select id="gallery-team" value={team} onChange={(e) => setTeam(e.target.value)} className="min-h-11 rounded-lg border bg-background px-3">
          {summaries.length === 0 && <option value="">(no teams in this state)</option>}
          {summaries.map((s) => (
            <option key={s.team} value={s.team}>
              {s.team} · {s.reports} matches · {s.reliability.incidents.length} incidents
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">State: {state}</span>
      </div>

      <Section id="badges" title="SampleSizeBadge" needs="nothing">
        <div className="flex flex-wrap gap-2">
          {[0, 2, 5, 9].map((n) => (
            <SampleSizeBadge key={n} n={n} />
          ))}
        </div>
      </Section>

      <Section id="tiles" title="StatWithRank" needs="metric registry (label, unit, direction)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tileMetrics(season).map((m) => (
            <StatWithRank key={m.id} metric={m} stats={summary?.metrics[m.id]} rank={summary ? ranks[m.id]?.[summary.team] : null} detail={spreadDetail(summary?.metrics[m.id], m)} />
          ))}
          {season.metrics
            .filter((m) => m.id === 'points')
            .map((m) => (
              <StatWithRank
                key="expected"
                metric={{ ...m, label: 'Expected points' }}
                stats={summary?.metrics[m.id]}
                value={summary?.expected[m.id] ?? null}
                rank={summary ? ranks[m.id]?.[summary.team] : null}
                detail={summary?.pFunctional != null && summary.metrics[m.id] ? `${Math.round(summary.pFunctional * 100)}% worked × ${summary.metrics[m.id]!.mean.toFixed(1)} when working` : undefined}
              />
            ))}
        </div>
      </Section>

      <Section id="table" title="TeamMetricTable" needs="metric registry (label, unit, direction, groups)">
        <TeamMetricTable season={season} summaries={summaries} highlightTeam={summaries[3]?.team} />
      </Section>

      <Section id="per-match" title="PerMatchChart" needs="phases, metric registry, point table">
        <PerMatchChart season={season} rows={summary?.rows ?? []} eventAverages={averages} />
      </Section>

      <Section id="distribution" title="DistributionStrip" needs="metric registry">
        <DistributionStrip metrics={seriesMetrics(season)} rows={summary?.rows ?? []} stats={summary?.metrics ?? {}} scaleMax={scaleMax} eventAverages={averages} />
      </Section>
      <Section id="reliability" title="ReliabilityStrip" needs="nothing (core status)">
        <ReliabilityStrip season={season} summary={summary} />
        <StatusLegend />
        <div className="flex flex-wrap gap-4 border-t pt-3">
          {summaries.slice(0, 6).map((s) => (
            <div key={s.team} className="space-y-1">
              <div className="text-xs font-semibold tabular-nums">{s.team}</div>
              <ReliabilityStrip season={season} summary={s} compact />
            </div>
          ))}
        </div>
      </Section>

      <Section id="zones" title="StartZoneMap" needs="field aspect, start zones">
        <div className="grid gap-4 md:grid-cols-2">
          <StartZoneMap season={season} teams={summary ? [summary] : []} />
          <StartZoneMap season={season} teams={match ? match.red.map((t) => ({ team: t, startZones: summaries.find((s) => s.team === t)?.startZones ?? {} })) : []} />
        </div>
      </Section>
      <Section id="alliance" title="AllianceBar" needs="phases, point table, alliance caps">
        {prediction ? <AllianceBar season={season} prediction={prediction} highlightTeam={match?.red[0]} /> : <p className="text-sm text-muted-foreground">No match in the fixture.</p>}
      </Section>
      <Section id="coverage" title="CoverageMatrix" needs="cells (coverage flag), per-cell RP rules">
        <div className="grid gap-4 lg:grid-cols-2">
          <CoverageMatrix season={season} teams={summaries.slice(0, 8).map((s) => s.team)} summaries={summaries} />
          {match && <CoverageMatrix season={season} teams={match.red} summaries={summaries} alliance />}
        </div>
        {season.cells.filter((c) => c.coverage !== false).length < 2 && <p className="text-sm text-muted-foreground">Hidden: this season has fewer than two coverage cells.</p>}
      </Section>
      <Section id="radar" title="ConstrainedRadar" needs="comparable cells (3–6 in one unit)">
        {radarGroups(season).length === 0 ? (
          <p className="text-sm text-muted-foreground">Not rendered: this season marks no group of 3–6 comparable cells.</p>
        ) : (
          radarGroups(season).map((g) => (
            <div key={g.id} className="grid gap-4 md:grid-cols-2">
              <ConstrainedRadar cells={g.cells} teams={summary ? [summary] : []} />
              <ConstrainedRadar cells={g.cells} teams={summaries.slice(0, 2)} />
            </div>
          ))
        )}
      </Section>
      <Section id="cross-check" title="ExternalCrossCheck" needs="calibration map (for our own OPR)">
        <ExternalCrossCheck rating={cross?.rating ?? null} rows={cross?.rows ?? []} showAll={state !== 'full'} />
      </Section>
      <Section id="accuracy" title="ScoutAccuracyPanel" needs="calibration map">
        <ScoutAccuracyPanel season={season} residuals={residuals} />
      </Section>
      <Section id="locations" title="LocationHeatmap" needs="field aspect (locations from a season that collects them)">
        <LocationHeatmap season={season} points={points} label="shots" />
      </Section>
      <Section id="notes" title="NotesFeed" needs="failure tags, pit capabilities">
        <NotesFeed season={season} summary={summary} pitClaims={pitClaims} />
      </Section>
    </div>
  );
}
