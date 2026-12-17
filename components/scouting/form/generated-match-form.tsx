'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildReportSchema, emptyCore, REPORT_SCHEMA_VERSION, type Report, type ReportCore, type Station } from '@/lib/scouting/report';
import { CARDS, type CellDef, type PhaseId, type Season } from '@/lib/scouting/types';
import { BurstTimer, type Burst } from '../inputs/burst-timer';
import { EstimateCounter, ExactCounter } from '../inputs/counters';
import { RatingPicker, StatusPicker, TagChips, TierPicker, ZonePicker } from '../inputs/pickers';
import { toggleClass } from '../meta';

export interface GeneratedMatchFormProps {
  season: Season;
  eventId: string;
  matchKey: string;
  team: string;
  station: Station | null;
  scheduledTeam?: string | null;
  scoutId: string;
  appVersion?: string;
  /** The three opposing teams, for "played defense on". */
  opponents?: string[];
  onSubmit: (report: Report) => void | Promise<void>;
  submitLabel?: string;
  className?: string;
}

type Counts = Record<string, Partial<Record<PhaseId, { made: number; missed: number }>>>;
type Bursts = Record<string, Partial<Record<PhaseId, Burst[]>>>;

const STEPS = ['auto', 'teleop', 'endgame', 'wrap'] as const;
type Step = (typeof STEPS)[number];

/**
 * The match scouting form, generated from the season file: auto, teleop and
 * endgame steps from the phases and scoring cells, then a wrap-up with the
 * fixed core (status, fouls, defense, note). Emits a validated report.
 */
export function GeneratedMatchForm(props: GeneratedMatchFormProps) {
  const { season, onSubmit, submitLabel = 'Submit', className } = props;
  const schema = useMemo(() => buildReportSchema(season), [season]);
  const [step, setStep] = useState<Step>('auto');
  const [core, setCore] = useState<ReportCore>(() => emptyCore(season));
  const [counts, setCounts] = useState<Counts>({});
  const [bursts, setBursts] = useState<Bursts>({});
  const [support, setSupport] = useState<Record<string, number>>({});
  const [phaseStart, setPhaseStart] = useState<Record<string, number>>(() => ({ auto: Date.now() }));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const noShow = core.status === 'no-show';
  const stepIndex = STEPS.indexOf(step);
  const go = (s: Step) => {
    setPhaseStart((p) => (p[s] ? p : { ...p, [s]: Date.now() }));
    setStep(s);
  };

  const cellsFor = (phase: PhaseId) => season.cells.filter((c) => c.phases.includes(phase));
  const getCount = (cell: string, phase: PhaseId) => counts[cell]?.[phase] ?? { made: 0, missed: 0 };
  const setCount = (cell: string, phase: PhaseId, v: { made: number; missed: number }) =>
    setCounts((c) => ({ ...c, [cell]: { ...c[cell], [phase]: v } }));

  const buildReport = () => {
    const cells: Counts = {};
    for (const cell of season.cells) {
      for (const phase of cell.phases) {
        const b = bursts[cell.id]?.[phase];
        const v = cell.input === 'burst' ? { made: (b ?? []).reduce((s, x) => s + x.estimate, 0), missed: 0 } : getCount(cell.id, phase);
        if (v.made > 0 || v.missed > 0) (cells[cell.id] ??= {})[phase] = v;
      }
    }
    const burstList = Object.entries(bursts).flatMap(([cell, byPhase]) =>
      Object.entries(byPhase ?? {}).flatMap(([phase, list]) => (list ?? []).map((b) => ({ cell, phase: phase as PhaseId, ...b }))),
    );
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      eventId: props.eventId,
      matchKey: props.matchKey,
      station: props.station,
      team: props.team,
      scheduledTeam: props.scheduledTeam ?? null,
      scoutId: props.scoutId,
      recordedAt: new Date().toISOString(),
      appVersion: props.appVersion ?? process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev',
      season: season.year,
      seasonVersion: season.version,
      source: 'form' as const,
      core,
      body: { cells, support, bursts: burstList, extra: {} },
    };
  };

  const submit = async () => {
    const parsed = schema.safeParse(buildReport());
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onSubmit(parsed.data);
    } finally {
      setBusy(false);
    }
  };

  const cellInput = (cell: CellDef, phase: PhaseId) => {
    const pts = cell.points[phase];
    const hint = pts ? `${pts} pt${pts === 1 ? '' : 's'} each` : undefined;
    if (cell.input === 'burst') {
      return (
        <BurstTimer
          key={`${cell.id}-${phase}`}
          label={cell.label}
          bursts={bursts[cell.id]?.[phase] ?? []}
          phaseStartedAt={phaseStart[phase] ?? phaseStart.auto ?? 0}
          onChange={(list) => setBursts((b) => ({ ...b, [cell.id]: { ...b[cell.id], [phase]: list } }))}
        />
      );
    }
    const v = getCount(cell.id, phase);
    if (cell.input === 'estimate') {
      return <EstimateCounter key={`${cell.id}-${phase}`} label={cell.label} hint={hint ? `Estimate · ${hint}` : 'Estimate'} value={v.made} onChange={(made) => setCount(cell.id, phase, { ...v, made })} />;
    }
    return (
      <ExactCounter
        key={`${cell.id}-${phase}`}
        label={cell.label}
        hint={hint}
        value={v.made}
        onChange={(made) => setCount(cell.id, phase, { ...v, made })}
        missed={cell.trackMisses ? { value: v.missed, onChange: (missed) => setCount(cell.id, phase, { ...v, missed }) } : undefined}
      />
    );
  };

  const opponents = props.opponents ?? [];

  return (
    <div className={cn('space-y-4', className)}>
      <ol className="grid grid-cols-4 gap-1 text-center text-xs font-medium" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => go(s)}
              aria-current={s === step ? 'step' : undefined}
              className={cn('min-h-11 w-full rounded-md border-b-4 px-1', s === step ? 'border-primary font-semibold' : i < stepIndex ? 'border-primary/40' : 'border-muted')}
            >
              {s === 'wrap' ? 'Wrap-up' : season.phases[s].label}
            </button>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
        <span>
          <span className="font-semibold">Team {props.team}</span>
          {props.station && <span className="text-muted-foreground"> · {props.station}</span>}
        </span>
        <span className="text-muted-foreground">{props.matchKey.split('_')[1]?.toUpperCase()}</span>
      </div>

      {step === 'auto' && (
        <div className="space-y-4">
          <button type="button" className={cn(toggleClass(core.status === 'no-show'), 'w-full')} onClick={() => {
            setCore({ ...core, status: 'no-show', troublePhase: null, failureTags: [] });
            go('wrap');
          }}>
            Robot didn&apos;t show up (no-show)
          </button>
          <button
            type="button"
            aria-pressed={core.mobility}
            className={cn(toggleClass(core.mobility), 'min-h-16 w-full text-base')}
            onClick={() => setCore({ ...core, mobility: !core.mobility })}
          >
            {core.mobility ? '✓ Left the start zone' : 'Left the start zone?'}
            {season.mobilityPoints > 0 && <span className="ml-2 text-xs opacity-80">{season.mobilityPoints} pts</span>}
          </button>
          <ZonePicker season={season} value={core.startZone} onChange={(startZone) => setCore({ ...core, startZone })} />
          <div className="grid gap-3 md:grid-cols-2">{cellsFor('auto').map((c) => cellInput(c, 'auto'))}</div>
        </div>
      )}

      {step === 'teleop' && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">{cellsFor('teleop').map((c) => cellInput(c, 'teleop'))}</div>
          {season.supportActions.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {season.supportActions.map((a) => (
                <EstimateCounter key={a.id} label={a.label} hint="Doesn't score directly" value={support[a.id] ?? 0} onChange={(n) => setSupport({ ...support, [a.id]: n })} />
              ))}
            </div>
          )}
          <TagChips label="Picked up from" options={season.intakeSources} value={core.intakeSources} onChange={(intakeSources) => setCore({ ...core, intakeSources })} />
        </div>
      )}

      {step === 'endgame' && (
        <div className="space-y-4">
          {cellsFor('endgame').length > 0 && <div className="grid gap-3 md:grid-cols-2">{cellsFor('endgame').map((c) => cellInput(c, 'endgame'))}</div>}
          {season.endgame.tiers.length > 1 ? (
            <TierPicker tiers={season.endgame.tiers} value={core.endgame} onChange={(endgame) => setCore({ ...core, endgame })} />
          ) : (
            <p className="text-sm text-muted-foreground">No endgame tiers in this season file yet.</p>
          )}
        </div>
      )}

      {step === 'wrap' && (
        <div className="space-y-6">
          <StatusPicker
            season={season}
            value={{ status: core.status, troublePhase: core.troublePhase, failureTags: core.failureTags, tipped: core.tipped }}
            onChange={(v) => setCore({ ...core, ...v })}
          />
          {!noShow && (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                <ExactCounter label="Minor fouls" value={core.fouls.minor} onChange={(minor) => setCore({ ...core, fouls: { ...core.fouls, minor } })} hint={`${season.fouls.minor} pts to them`} />
                <ExactCounter label="Major fouls" value={core.fouls.major} onChange={(major) => setCore({ ...core, fouls: { ...core.fouls, major } })} hint={`${season.fouls.major} pts to them`} />
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Card</legend>
                <div className="grid grid-cols-3 gap-2">
                  {CARDS.map((c) => (
                    <button key={c} type="button" aria-pressed={core.fouls.card === c} className={toggleClass(core.fouls.card === c)} onClick={() => setCore({ ...core, fouls: { ...core.fouls, card: c } })}>
                      {c === 'none' ? 'None' : c === 'yellow' ? 'Yellow' : 'Red'}
                    </button>
                  ))}
                </div>
              </fieldset>
              <section className="space-y-3 rounded-xl border p-3">
                <h3 className="text-sm font-semibold">Defense</h3>
                {opponents.length > 0 && (
                  <fieldset>
                    <legend className="mb-2 text-sm">Played defense on</legend>
                    <div className="grid grid-cols-4 gap-2">
                      <button type="button" aria-pressed={core.defense.playedOn === null} className={toggleClass(core.defense.playedOn === null)} onClick={() => setCore({ ...core, defense: { ...core.defense, playedOn: null } })}>
                        Nobody
                      </button>
                      {opponents.map((t) => (
                        <button key={t} type="button" aria-pressed={core.defense.playedOn === t} className={cn(toggleClass(core.defense.playedOn === t), 'tabular-nums')} onClick={() => setCore({ ...core, defense: { ...core.defense, playedOn: t } })}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {season.defense.map((d) => (
                  <RatingPicker
                    key={d.id}
                    dimension={d}
                    value={core.defense.ratings[d.id] ?? null}
                    onChange={(v) => setCore({ ...core, defense: { ...core.defense, ratings: { ...core.defense.ratings, [d.id]: v } } })}
                  />
                ))}
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input type="checkbox" className="size-6" checked={core.defense.wasDefended} onChange={(e) => setCore({ ...core, defense: { ...core.defense, wasDefended: e.target.checked } })} />
                  This robot was defended
                </label>
              </section>
            </>
          )}
          <label className="block space-y-2">
            <span className="text-sm font-semibold">Note (one line)</span>
            <input
              type="text"
              maxLength={200}
              value={core.note}
              onChange={(e) => setCore({ ...core, note: e.target.value })}
              placeholder="Anything the form missed"
              className="min-h-12 w-full rounded-lg border bg-background px-3 text-base"
            />
          </label>
          {errors.length > 0 && (
            <ul className="rounded-lg border border-destructive p-3 text-sm text-destructive" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <button type="button" disabled={stepIndex === 0} onClick={() => go(STEPS[stepIndex - 1])} className="inline-flex min-h-14 flex-1 items-center justify-center gap-1 rounded-xl border text-base font-semibold disabled:opacity-40">
          <ChevronLeft className="size-5" /> Back
        </button>
        {step === 'wrap' ? (
          <button type="button" disabled={busy} onClick={submit} className="min-h-14 flex-[2] rounded-xl bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60">
            {busy ? 'Saving…' : submitLabel}
          </button>
        ) : (
          <button type="button" onClick={() => go(STEPS[stepIndex + 1])} className="inline-flex min-h-14 flex-[2] items-center justify-center gap-1 rounded-xl bg-primary text-base font-semibold text-primary-foreground">
            Next <ChevronRight className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}
