'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Printer, ShieldAlert, Siren, TriangleAlert, CircleHelp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getSeason } from '@/lib/games/seasons';
import { OUR_TEAM, matchHref, teamHref } from '@/lib/scouting/links';
import type { TeamInfo } from '@/lib/scouting/pit';
import type { MatchPrediction } from '@/lib/scouting/predict';
import { formatRank, type Rank } from '@/lib/scouting/rank';
import type { TeamSummary } from '@/lib/scouting/types';
import { endgameText, type WatchItem } from '@/lib/scouting/view';
import { AllianceBar } from '@/components/scouting/displays/alliance-bar';
import { CoverageMatrix } from '@/components/scouting/displays/coverage-matrix';
import { ReliabilityStrip } from '@/components/scouting/displays/reliability-strip';
import { StartZoneMap } from '@/components/scouting/displays/start-zone-map';
import { SampleSizeBadge } from '@/components/scouting/displays/stat-tiles';
import { EmptyState, NativePicker, Panel } from '@/components/scouting/page-parts';

export interface MatchOption {
  matchKey: string;
  label: string;
  red: string[];
  blue: string[];
  played: boolean;
}

export interface MatchViewProps {
  year: string;
  eventId: string;
  matches: MatchOption[];
  result: { red: number; blue: number; redNoFoul: number; blueNoFoul: number; winner: string } | null;
  selectedKey: string | null;
  ourNextKey: string | null;
  red: string[];
  blue: string[];
  custom: boolean;
  prediction: MatchPrediction | null;
  summaries: TeamSummary[];
  pointsRanks: Record<string, Rank | null>;
  watch: WatchItem[];
  /** cellId -> event best; set only when the season has a ranking point that needs coverage. */
  coverageScale: Record<string, number> | null;
  info: Record<string, TeamInfo>;
  teams: string[];
}

const WATCH_ICON = { reliability: Siren, tipped: TriangleAlert, defense: ShieldAlert, fouls: TriangleAlert, 'low-data': CircleHelp, unscouted: CircleHelp } as const;

/**
 * Match View: the six robots in one match, for the drive team and the
 * strategist. Opens on the next match; printable.
 */
export function MatchViewClient(props: MatchViewProps) {
  const { year, eventId, matches, result, selectedKey, ourNextKey, red, blue, custom, prediction, summaries, pointsRanks, watch, coverageScale, info, teams } = props;
  const season = getSeason(year);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [editing, setEditing] = useState(false);

  const go = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (matches.length === 0 && !custom) {
    return <EmptyState title="No schedule for this event yet">Import the event (with its schedule) on the Admin page.</EmptyState>;
  }

  const idx = matches.findIndex((m) => m.matchKey === selectedKey);
  const current = idx >= 0 ? matches[idx] : null;
  const prev = idx > 0 ? matches[idx - 1] : null;
  const next = idx >= 0 && idx < matches.length - 1 ? matches[idx + 1] : null;
  const ourSide = red.includes(OUR_TEAM) ? 'red' : blue.includes(OUR_TEAM) ? 'blue' : null;
  const byTeam = new Map(summaries.map((s) => [s.team, s]));
  const title = custom ? 'Custom alliances' : (current?.label ?? 'Match');

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <NativePicker
          label="Match"
          value={selectedKey ?? ''}
          onChange={(k) => go({ match: k, red: null, blue: null })}
          options={matches.map((m) => ({ value: m.matchKey, label: `${m.label}${m.red.includes(OUR_TEAM) || m.blue.includes(OUR_TEAM) ? ' · ours' : ''}${m.played ? ' · played' : ''}` }))}
          className="min-w-40"
        />
        <div className="flex gap-2">
          <NavButton disabled={!prev} onClick={() => prev && go({ match: prev.matchKey, red: null, blue: null })} label="Previous match">
            <ChevronLeft className="size-5" />
          </NavButton>
          <NavButton disabled={!next} onClick={() => next && go({ match: next.matchKey, red: null, blue: null })} label="Next match">
            <ChevronRight className="size-5" />
          </NavButton>
        </div>
        {ourNextKey && ourNextKey !== selectedKey && (
          <Link href={matchHref(eventId, ourNextKey)} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
            Our next: {matches.find((m) => m.matchKey === ourNextKey)?.label}
          </Link>
        )}
        <button type="button" onClick={() => setEditing((e) => !e)} aria-pressed={editing} className={cn('inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium', editing ? 'bg-muted' : 'hover:bg-muted')}>
          Change robots
        </button>
        <button type="button" onClick={() => window.print()} className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
          <Printer className="size-4" aria-hidden /> Print
        </button>
      </div>

      {editing && (
        <Panel title="Pick any six robots" aside="For playoff what-ifs; the schedule is unchanged" className="print:hidden">
          <div className="grid gap-3 sm:grid-cols-2">
            {(['red', 'blue'] as const).map((side) => {
              const list = side === 'red' ? red : blue;
              return (
                <div key={side} className={cn('grid grid-cols-3 gap-2 border-l-4 pl-2', side === 'red' ? 'border-alliance-red' : 'border-alliance-blue')}>
                  {[0, 1, 2].map((i) => (
                    <NativePicker
                      key={i}
                      label={`${side} ${i + 1}`}
                      value={list[i] ?? ''}
                      options={teams.map((t) => ({ value: t, label: t }))}
                      onChange={(t) => {
                        const nextList = [...list];
                        nextList[i] = t;
                        go({ red: (side === 'red' ? nextList : red).join(','), blue: (side === 'blue' ? nextList : blue).join(',') });
                      }}
                    />
                  ))}
                </div>
              );
            })}
          </div>
          {custom && (
            <button type="button" onClick={() => go({ red: null, blue: null })} className="min-h-11 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
              Back to the scheduled robots
            </button>
          )}
        </Panel>
      )}

      {/* Title */}
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-3xl font-bold">{title}</h1>
        {ourSide && <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-semibold text-white', ourSide === 'red' ? 'bg-alliance-red' : 'bg-alliance-blue')}>We are {ourSide}</span>}
        {result && (
          <span className="text-lg tabular-nums">
            Final: <span className="font-semibold text-alliance-red">{result.red}</span> – <span className="font-semibold text-alliance-blue">{result.blue}</span>
            <span className="ml-2 text-sm text-muted-foreground">
              (without fouls {result.redNoFoul}–{result.blueNoFoul})
            </span>
          </span>
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel title="Prediction" aside={prediction ? `${prediction.samples.toLocaleString()} simulated matches` : undefined}>
          {prediction ? (
            <AllianceBar season={season} prediction={prediction} highlightTeam={OUR_TEAM} teamHref={(t) => teamHref(eventId, t)} />
          ) : (
            <p className="text-sm text-muted-foreground">No robots in this match yet.</p>
          )}
        </Panel>
        <div className="space-y-4">
          <Panel title="Watch for">
            {watch.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing unusual: all six robots have worked in every scouted match.</p>
            ) : (
              <ul className="space-y-1.5">
                {watch.map((w, i) => {
                  const Icon = WATCH_ICON[w.kind];
                  return (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <Icon className={cn('mt-0.5 size-4 shrink-0', w.severity === 0 ? 'text-status-critical' : w.severity === 1 ? 'text-status-warning' : 'text-muted-foreground')} aria-hidden />
                      <span>
                        <span className={cn('mr-1 inline-block h-2.5 w-1 rounded-full align-middle', red.includes(w.team) ? 'bg-alliance-red' : 'bg-alliance-blue')} aria-hidden />
                        {w.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <StrategyNote eventId={eventId} matchKey={custom ? `custom:${red.join(',')}|${blue.join(',')}` : (selectedKey ?? '')} />
        </div>
      </div>

      {/* The six robots */}
      <div className="grid gap-4 md:grid-cols-2">
        {(['red', 'blue'] as const).map((side) => (
          <div key={side} className="space-y-3">
            {(side === 'red' ? red : blue).map((t) => (
              <RobotCard
                key={t}
                side={side}
                team={t}
                summary={byTeam.get(t) ?? null}
                info={info[t]}
                expected={prediction?.[side].robots.find((r) => r.team === t)?.total ?? null}
                rank={pointsRanks[t]}
                eventId={eventId}
                season={season}
              />
            ))}
          </div>
        ))}
      </div>

      {coverageScale && (
        <div className="grid gap-4 md:grid-cols-2">
          {(['red', 'blue'] as const).map((side) => (
            <Panel key={side} title={`${side === 'red' ? 'Red' : 'Blue'} coverage`} aside="Can this alliance reach the ranking point?">
              <CoverageMatrix season={season} teams={side === 'red' ? red : blue} summaries={summaries} alliance scaleMax={coverageScale} highlightTeam={OUR_TEAM} teamHref={(t) => teamHref(eventId, t)} />
            </Panel>
          ))}
        </div>
      )}

      {season.startZones.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {(['red', 'blue'] as const).map((side) => (
            <Panel key={side} title={`${side === 'red' ? 'Red' : 'Blue'} start zones`} aside="How often each robot started there">
              <StartZoneMap season={season} teams={(side === 'red' ? red : blue).map((t) => ({ team: t, startZones: byTeam.get(t)?.startZones ?? {} }))} />
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

function NavButton({ disabled, onClick, label, children }: { disabled: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-label={label} className="inline-flex size-11 items-center justify-center rounded-lg border hover:bg-muted disabled:opacity-40">
      {children}
    </button>
  );
}

function RobotCard({
  side,
  team,
  summary,
  info,
  expected,
  rank,
  eventId,
  season,
}: {
  side: 'red' | 'blue';
  team: string;
  summary: TeamSummary | null;
  info?: TeamInfo;
  /** The same number as the prediction table, so the page never shows two "expected" values. */
  expected: number | null;
  rank: Rank | null | undefined;
  eventId: string;
  season: ReturnType<typeof getSeason>;
}) {
  const lastNote = summary?.notes.find((n) => n.note);
  return (
    <section className={cn('space-y-2 rounded-xl border border-l-4 bg-card p-3 break-inside-avoid', side === 'red' ? 'border-l-alliance-red' : 'border-l-alliance-blue', team === OUR_TEAM && 'ring-2 ring-foreground')}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link href={teamHref(eventId, team)} className="text-xl font-bold tabular-nums underline-offset-2 hover:underline">
          {team}
          <span className="ml-2 text-sm font-normal text-muted-foreground">{info?.nickname ?? ''}</span>
        </Link>
        <SampleSizeBadge n={summary?.reports ?? 0} />
      </header>
      {!summary || summary.reports === 0 ? (
        <p className="text-sm text-muted-foreground">Not scouted yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span>
              <span className="text-lg font-bold tabular-nums">{expected?.toFixed(1) ?? '–'}</span> pts expected
            </span>
            <span className="text-muted-foreground">Points scored: {rank ? formatRank(rank) : 'unranked'}</span>
            <span>{endgameText(summary, season)}</span>
          </div>
          <ReliabilityStrip season={season} summary={summary} compact />
          {lastNote && (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{lastNote.label}:</span> {lastNote.note}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** The strategist's own note for this match, kept on this device. */
function StrategyNote({ eventId, matchKey }: { eventId: string; matchKey: string }) {
  const key = `match-note:${eventId}:${matchKey}`;
  const saved = useSyncExternalStore(
    subscribeNotes,
    () => localStorage.getItem(key) ?? '',
    () => '',
  );
  return (
    <Panel title="Our plan" aside="Saved on this tablet only">
      <textarea
        value={saved}
        onChange={(e) => {
          localStorage.setItem(key, e.target.value);
          window.dispatchEvent(new Event(NOTE_EVENT));
        }}
        rows={4}
        placeholder="Who defends, who feeds, where we start…"
        className="w-full rounded-lg border bg-background p-2 text-base print:border-0"
      />
    </Panel>
  );
}

const NOTE_EVENT = 'match-note-change';
function subscribeNotes(cb: () => void) {
  window.addEventListener(NOTE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(NOTE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
