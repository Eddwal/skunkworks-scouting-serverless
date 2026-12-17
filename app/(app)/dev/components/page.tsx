import 'server-only';
import Link from 'next/link';
import { AdminAuthGuard } from '@/components/admin-auth-guard';
import { getSeason, hasSeason } from '@/lib/games/seasons';
import { derive } from '@/lib/scouting/derive';
import { allianceResiduals } from '@/lib/scouting/accuracy';
import { crossCheck, pickRating } from '@/lib/scouting/external';
import { generateEvent } from '@/lib/scouting/fixtures';
import { ownRatings } from '@/lib/scouting/opr';
import { seededRandom } from '@/lib/scouting/stats';
import { toScheduleMatch } from '@/lib/scouting/schedule';
import { cn } from '@/lib/utils';
import { GalleryClient, type GalleryState } from './gallery-client';

export const metadata = {
  title: 'Component gallery',
};

const STATES: { id: GalleryState; label: string }[] = [
  { id: 'full', label: 'Full event' },
  { id: 'early', label: 'Early event (n=2)' },
  { id: 'empty', label: 'No data' },
];

/**
 * Every scouting component rendered from fixture data, for each season and
 * data state. The library's catalogue and the UI-QA routine's target:
 *   /dev/components?season=2025&state=full
 */
export default async function ComponentGalleryPage({ searchParams }: { searchParams: Promise<{ season?: string; state?: string }> }) {
  const params = await searchParams;
  const year = params.season && hasSeason(params.season) ? params.season : '2026';
  const state: GalleryState = (STATES.find((s) => s.id === params.state)?.id ?? 'full') as GalleryState;
  const season = getSeason(year);

  const ev = generateEvent(season, { eventId: `${year}gallery`, teams: 18, matchesPerTeam: 9, coverage: 0.9, playedThrough: state === 'early' ? 6 : undefined });
  const reports = state === 'empty' ? [] : ev.reports;
  const { teamSummaries } = derive(reports, season, { eventId: ev.eventId, derivedAt: '2026-12-16T00:00:00.000Z' });

  // Official-style results for the played matches, as if imported from TBA.
  const schedule = ev.schedule
    .map((m) => toScheduleMatch(m.matchKey, { time: m.time, redTeams: m.red, blueTeams: m.blue, result: ev.results[m.matchKey] ?? null }))
    .filter((m) => m !== null);
  const rating = pickRating({}, ownRatings(season, schedule), teamSummaries.length);
  const cross = rating ? { rating: { ...rating, values: {} }, rows: crossCheck(season, teamSummaries, rating) } : null;
  const residuals = allianceResiduals(season, schedule, teamSummaries);
  // Sparse fake locations for LocationHeatmap (no season collects them yet).
  const rand = seededRandom(17);
  const points = state === 'empty' ? [] : Array.from({ length: state === 'early' ? 6 : 60 }, () => ({ x: 0.3 + rand() * 0.4, y: Math.min(1, rand() ** 1.6 * 0.7) }));

  const link = (q: { season?: string; state?: string }) => `/dev/components?season=${q.season ?? year}&state=${q.state ?? state}`;
  const chip = (on: boolean) => cn('inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted');

  return (
    <AdminAuthGuard>
      <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6">
        <header className="space-y-3">
          <h1 className="text-2xl font-bold">Component gallery</h1>
          <p className="text-sm text-muted-foreground">
            Every scouting input and display, rendered from a fixture event through the real derive(). Components take only
            match rows, team summaries and the season file, so each must look right for every season here with no code changes.
          </p>
          <nav className="flex flex-wrap gap-2" aria-label="Season">
            {['2025', '2026', '2027'].map((y) => (
              <Link key={y} href={link({ season: y })} className={chip(y === year)}>
                {y} {getSeason(y).name}
              </Link>
            ))}
          </nav>
          <nav className="flex flex-wrap gap-2" aria-label="Data state">
            {STATES.map((s) => (
              <Link key={s.id} href={link({ state: s.id })} className={chip(s.id === state)}>
                {s.label}
              </Link>
            ))}
          </nav>
        </header>
        <GalleryClient
          year={year}
          state={state}
          eventId={ev.eventId}
          summaries={teamSummaries}
          schedule={ev.schedule.slice(0, 12)}
          cross={cross}
          residuals={residuals}
          points={points}
        />
      </div>
    </AdminAuthGuard>
  );
}
