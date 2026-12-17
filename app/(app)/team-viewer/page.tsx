import 'server-only';
import { Suspense } from 'react';
import { SignedOutPage } from '@/components/signed-out-page';
import { getMember } from '@/lib/firebase/server-auth';
import { getSeason, hasSeason } from '@/lib/games/seasons';
import { crossCheck, pickRating } from '@/lib/scouting/external';
import { ownRatings } from '@/lib/scouting/opr';
import { getEventSummaries, getExternal, getSchedule, getTeamInfo } from '@/lib/scouting/server/read';
import { EmptyState } from '@/components/scouting/page-parts';
import { TeamPageClient } from './team-page-client';

export const metadata = {
  title: 'Team',
  description: 'One team at this event: every match, reliability, spread and notes',
};

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ event?: string; team?: string }> }) {
  if (!(await getMember())) return <SignedOutPage />;

  const { event: eventId = '', team = '' } = await searchParams;
  if (!eventId) return <EmptyState title="Choose an event" className="m-4" />;
  const year = eventId.slice(0, 4);
  if (!hasSeason(year)) return <EmptyState title={`No season file for ${year}`} className="m-4">Add lib/games/{year}/season.ts.</EmptyState>;

  const season = getSeason(year);
  const [summaries, schedule, info, external] = await Promise.all([getEventSummaries(eventId), getSchedule(eventId), getTeamInfo(eventId), getExternal(eventId)]);
  const rating = pickRating(external, ownRatings(season, schedule), summaries.length);
  // The rating's per-team values stay on the server; the page needs only the rows.
  const cross = rating ? { rating: { ...rating, values: {} }, rows: crossCheck(season, summaries, rating) } : null;

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-4">
      <Suspense fallback={<div className="p-4">Loading team…</div>}>
        <TeamPageClient year={year} eventId={eventId} team={team} summaries={summaries} schedule={schedule} info={info} cross={cross} />
      </Suspense>
    </div>
  );
}
