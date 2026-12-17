import 'server-only';
import { Suspense } from 'react';
import { SignedOutPage } from '@/components/signed-out-page';
import { getMember } from '@/lib/firebase/server-auth';
import { getSeason, hasSeason } from '@/lib/games/seasons';
import { OUR_TEAM } from '@/lib/scouting/links';
import { coverageScale, hasCoverageRule } from '@/lib/scouting/coverage';
import { calibrate, predictMatch } from '@/lib/scouting/predict';
import { nextMatch, nonFoulScore } from '@/lib/scouting/schedule';
import { getEventSummaries, getSchedule, getTeamInfo } from '@/lib/scouting/server/read';
import { rankAll, watchFor } from '@/lib/scouting/view';
import { EmptyState } from '@/components/scouting/page-parts';
import { MatchViewClient } from './match-view-client';

export const metadata = {
  title: 'Match View',
  description: 'The six robots in a match: prediction, reliability, start zones and what to watch for',
};

const TEAM_RE = /^\d{1,5}[A-Z]?$/;
const parseTeams = (v: string | undefined) => (v ?? '').split(',').map((t) => t.trim().toUpperCase()).filter((t) => TEAM_RE.test(t)).slice(0, 3);

export default async function MatchViewPage({ searchParams }: { searchParams: Promise<{ event?: string; match?: string; red?: string; blue?: string }> }) {
  if (!(await getMember())) return <SignedOutPage />;

  const { event: eventId = '', match, red, blue } = await searchParams;
  if (!eventId) return <EmptyState title="Choose an event" className="m-4" />;
  const year = eventId.slice(0, 4);
  if (!hasSeason(year)) return <EmptyState title={`No season file for ${year}`} className="m-4">Add lib/games/{year}/season.ts.</EmptyState>;
  const season = getSeason(year);

  const [summaries, schedule, info] = await Promise.all([getEventSummaries(eventId), getSchedule(eventId), getTeamInfo(eventId)]);

  // Opens on the next match to be played; any match (or any six robots) can be picked.
  const selected = schedule.find((m) => m.matchKey === match) ?? nextMatch(schedule) ?? schedule.at(-1) ?? null;
  const customRed = parseTeams(red);
  const customBlue = parseTeams(blue);
  const custom = customRed.length === 3 || customBlue.length === 3;
  const redTeams = customRed.length === 3 ? customRed : (selected?.red ?? []);
  const blueTeams = customBlue.length === 3 ? customBlue : (selected?.blue ?? []);
  const six = [...redTeams, ...blueTeams];

  const calibration = calibrate(season, schedule, summaries);
  const prediction = redTeams.length > 0 && blueTeams.length > 0 ? predictMatch(season, redTeams, blueTeams, summaries, { calibration }) : null;
  const ranks = rankAll(summaries, season);
  const pointsRanks = Object.fromEntries(six.map((t) => [t, ranks.points?.[t] ?? null]));

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-4">
      <Suspense fallback={<div className="p-4">Loading match…</div>}>
        <MatchViewClient
          year={year}
          eventId={eventId}
          matches={schedule.map((m) => ({ matchKey: m.matchKey, label: m.label, red: m.red, blue: m.blue, played: m.result !== null }))}
          result={
            selected?.result && !custom
              ? {
                  red: selected.result.red.score,
                  blue: selected.result.blue.score,
                  redNoFoul: nonFoulScore(season, selected.result.red),
                  blueNoFoul: nonFoulScore(season, selected.result.blue),
                  winner: selected.result.winner,
                }
              : null
          }
          selectedKey={selected?.matchKey ?? null}
          ourNextKey={nextMatch(schedule, { team: OUR_TEAM })?.matchKey ?? null}
          red={redTeams}
          blue={blueTeams}
          custom={custom}
          prediction={prediction}
          summaries={summaries.filter((s) => six.includes(s.team))}
          pointsRanks={pointsRanks}
          watch={watchFor(season, six, summaries)}
          coverageScale={hasCoverageRule(season) ? coverageScale(season, summaries) : null}
          info={Object.fromEntries(Object.entries(info).filter(([t]) => six.includes(t)))}
          teams={[...new Set([...Object.keys(info), ...summaries.map((s) => s.team)])].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))}
        />
      </Suspense>
    </div>
  );
}
