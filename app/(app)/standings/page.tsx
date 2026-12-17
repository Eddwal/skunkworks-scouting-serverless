import 'server-only';
import { Suspense } from 'react';
import { SignedOutPage } from '@/components/signed-out-page';
import { getMember } from '@/lib/firebase/server-auth';
import { getSeason, hasSeason } from '@/lib/games/seasons';
import { allianceResiduals } from '@/lib/scouting/accuracy';
import { crossCheck, pickRating } from '@/lib/scouting/external';
import { ownRatings } from '@/lib/scouting/opr';
import { getEventSummaries, getExternal, getSchedule, getTeamInfo } from '@/lib/scouting/server/read';
import { EmptyState } from '@/components/scouting/page-parts';
import { StandingsClient } from './standings-client';

export const metadata = {
  title: 'Standings',
  description: 'Every team on every stat, with ranks, coverage and a cross-check against outside ratings',
};

export default async function StandingsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  if (!(await getMember())) return <SignedOutPage />;

  const { event: eventId = '' } = await searchParams;
  if (!eventId) return <EmptyState title="Choose an event" className="m-4" />;
  const year = eventId.slice(0, 4);
  if (!hasSeason(year)) return <EmptyState title={`No season file for ${year}`} className="m-4">Add lib/games/{year}/season.ts.</EmptyState>;
  const season = getSeason(year);

  const [summaries, schedule, info, external] = await Promise.all([getEventSummaries(eventId), getSchedule(eventId), getTeamInfo(eventId), getExternal(eventId)]);
  const rating = pickRating(external, ownRatings(season, schedule), summaries.length);

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-4">
      <Suspense fallback={<div className="p-4">Loading standings…</div>}>
        <StandingsClient
          year={year}
          eventId={eventId}
          summaries={summaries}
          claims={Object.fromEntries(Object.entries(info).map(([t, i]) => [t, i.capabilities]))}
          rating={rating}
          crossRows={rating ? crossCheck(season, summaries, rating) : []}
          residuals={allianceResiduals(season, schedule, summaries)}
        />
      </Suspense>
    </div>
  );
}
