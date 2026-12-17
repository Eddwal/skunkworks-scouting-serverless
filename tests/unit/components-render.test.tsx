import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getSeason } from '@/lib/games/seasons';
import { derive } from '@/lib/scouting/derive';
import { generateEvent } from '@/lib/scouting/fixtures';
import { emptyCore } from '@/lib/scouting/report';
import { eventAverage, rankAll, seriesMetrics, tileMetrics } from '@/lib/scouting/view';
import { ExactCounter, EstimateCounter } from '@/components/scouting/inputs/counters';
import { BurstTimer } from '@/components/scouting/inputs/burst-timer';
import { RatingPicker, SeatPicker, StatusPicker, TagChips, TierPicker, ZonePicker } from '@/components/scouting/inputs/pickers';
import { GeneratedMatchForm } from '@/components/scouting/form/generated-match-form';
import { SampleSizeBadge, StatWithRank, spreadDetail } from '@/components/scouting/displays/stat-tiles';
import { TeamMetricTable } from '@/components/scouting/displays/team-metric-table';
import { PerMatchChart } from '@/components/scouting/displays/per-match-chart';
import { ReliabilityStrip } from '@/components/scouting/displays/reliability-strip';
import { NotesFeed } from '@/components/scouting/displays/notes-feed';
import { DistributionStrip } from '@/components/scouting/displays/distribution-strip';
import { StartZoneMap } from '@/components/scouting/displays/start-zone-map';
import { AllianceBar } from '@/components/scouting/displays/alliance-bar';
import { predictMatch } from '@/lib/scouting/predict';
import { CoverageMatrix } from '@/components/scouting/displays/coverage-matrix';
import { ConstrainedRadar, radarGroups } from '@/components/scouting/displays/constrained-radar';
import { ExternalCrossCheck } from '@/components/scouting/displays/external-cross-check';
import { LocationHeatmap } from '@/components/scouting/displays/location-heatmap';
import { ScoutAccuracyPanel } from '@/components/scouting/displays/scout-accuracy-panel';
import { allianceResiduals } from '@/lib/scouting/accuracy';
import { crossCheck, pickRating } from '@/lib/scouting/external';
import { ownRatings } from '@/lib/scouting/opr';
import { toScheduleMatch } from '@/lib/scouting/schedule';

/**
 * Every component must render from every season file with no code changes,
 * including early-event and empty data. A smoke test, not a visual check
 * (the gallery at /dev/components is the visual check).
 */
const YEARS = ['2025', '2026', '2027'];
const STATES = ['full', 'early', 'empty'] as const;

describe.each(YEARS)('components render for %s', (year) => {
  const season = getSeason(year);

  it('inputs and the generated form', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <div>
        <ExactCounter label="x" value={2} onChange={noop} missed={{ value: 1, onChange: noop }} />
        <EstimateCounter label="x" value={20} onChange={noop} />
        <BurstTimer label="x" bursts={[{ startSec: 1, endSec: 4, estimate: 10 }]} onChange={noop} phaseStartedAt={0} now={() => 0} />
        <StatusPicker season={season} value={{ status: 'dead', troublePhase: 'auto', failureTags: [], tipped: true }} onChange={noop} />
        <TierPicker tiers={season.endgame.tiers} value={emptyCore(season).endgame} onChange={noop} />
        <ZonePicker season={season} value={null} onChange={noop} />
        <TagChips options={season.intakeSources} value={[]} onChange={noop} />
        {season.defense.map((d) => <RatingPicker key={d.id} dimension={d} value={null} onChange={noop} />)}
        <SeatPicker value="red1" onChange={noop} match={{ red: ['1', '2', '3'], blue: ['4', '5', '6'] }} />
        <GeneratedMatchForm season={season} eventId={`${year}x`} matchKey={`${year}x_qm1`} team="1" station="red1" scoutId="s" onSubmit={noop} />
      </div>,
    );
    expect(html).toContain('Not rated');
    expect(html).toContain('Robot didn&#x27;t show up');
  });

  it.each(STATES)('displays with %s data', (state) => {
    const ev = generateEvent(season, { teams: 12, matchesPerTeam: 8, playedThrough: state === 'early' ? 4 : undefined });
    const { teamSummaries } = derive(state === 'empty' ? [] : ev.reports, season, { derivedAt: 'x' });
    const ranks = rankAll(teamSummaries, season);
    const summary = teamSummaries[0] ?? null;
    const averages = Object.fromEntries(seriesMetrics(season).map((m) => [m.id, eventAverage(teamSummaries, m.id)]));
    const sched = ev.schedule.map((m) => toScheduleMatch(m.matchKey, { time: m.time, redTeams: m.red, blueTeams: m.blue, result: ev.results[m.matchKey] ?? null })!);
    const rating = pickRating({}, ownRatings(season, sched), teamSummaries.length);
    const html = renderToStaticMarkup(
      <div>
        <SampleSizeBadge n={summary?.reports ?? 0} />
        <CoverageMatrix season={season} teams={teamSummaries.map((s) => s.team)} summaries={teamSummaries} />
        <CoverageMatrix season={season} teams={ev.schedule[0]?.red ?? []} summaries={teamSummaries} alliance />
        {radarGroups(season).map((g) => (
          <ConstrainedRadar key={g.id} cells={g.cells} teams={teamSummaries.slice(0, 2)} />
        ))}
        <ExternalCrossCheck rating={rating} rows={rating ? crossCheck(season, teamSummaries, rating) : []} showAll />
        <ScoutAccuracyPanel season={season} residuals={allianceResiduals(season, sched, teamSummaries)} />
        <LocationHeatmap season={season} points={state === 'empty' ? [] : [{ x: 0.5, y: 0.2 }, { x: 0.4, y: 0.9 }]} />
        {tileMetrics(season).map((m) => (
          <StatWithRank key={m.id} metric={m} stats={summary?.metrics[m.id]} rank={summary ? ranks[m.id]?.[summary.team] : null} detail={spreadDetail(summary?.metrics[m.id], m)} />
        ))}
        <TeamMetricTable season={season} summaries={teamSummaries} />
        <PerMatchChart season={season} rows={summary?.rows ?? []} eventAverages={averages} />
        <ReliabilityStrip season={season} summary={summary} />
        <NotesFeed season={season} summary={summary} pitClaims={[{ label: 'Claim', value: 'Yes' }]} />
        <DistributionStrip metrics={seriesMetrics(season)} rows={summary?.rows ?? []} stats={summary?.metrics ?? {}} eventAverages={averages} />
        <StartZoneMap season={season} teams={summary ? [summary] : []} />
        <StartZoneMap season={season} teams={teamSummaries.slice(0, 3)} />
        {ev.schedule[0] && (
          <AllianceBar season={season} prediction={predictMatch(season, ev.schedule[0].red, ev.schedule[0].blue, teamSummaries, { samples: 100 })} highlightTeam={ev.schedule[0].red[0]} />
        )}
      </div>,
    );
    expect(html).not.toMatch(/NaN|undefined|\[object Object\]/);
    if (state === 'empty') expect(html).toContain('No teams scouted yet');
    else expect(html).toContain(summary!.team);
  });
});
