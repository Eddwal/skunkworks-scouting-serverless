'use client';

import { cn } from '@/lib/utils';
import { STATIONS, type Station } from '@/lib/scouting/report';
import { PHASE_IDS, ROBOT_STATUSES, type DefenseDimensionDef, type OptionDef, type PhaseId, type RobotStatus, type Season, type TierDef } from '@/lib/scouting/types';
import { STATUS_META, toggleClass } from '../meta';

/** Multi-select chips (intake sources, failure tags). */
export function TagChips({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly OptionDef[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  label?: string;
  className?: string;
}) {
  if (options.length === 0) return null;
  return (
    <fieldset className={cn('space-y-2', className)}>
      {label && <legend className="mb-2 text-sm font-semibold">{label}</legend>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              className={cn(toggleClass(on), 'rounded-full px-4')}
              onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface StatusValue {
  status: RobotStatus;
  troublePhase: PhaseId | null;
  failureTags: string[];
  tipped: boolean;
}

/** Robot status (one choice), plus where trouble started and what broke. */
export function StatusPicker({ season, value, onChange, className }: { season: Season; value: StatusValue; onChange: (v: StatusValue) => void; className?: string }) {
  const troubled = value.status !== 'normal' && value.status !== 'no-show';
  return (
    <div className={cn('space-y-4', className)}>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">How did the robot do?</legend>
        {/* auto-fit so it adapts to its container, not the viewport */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
          {ROBOT_STATUSES.map((s) => {
            const meta = STATUS_META[s];
            const Icon = meta.icon;
            const on = value.status === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                className={cn(
                  'flex min-h-14 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-semibold',
                  on ? cn(meta.bg, meta.text, 'border-transparent') : 'bg-background hover:bg-muted',
                )}
                onClick={() =>
                  onChange({
                    ...value,
                    status: s,
                    troublePhase: s === 'normal' || s === 'no-show' ? null : value.troublePhase,
                    failureTags: s === 'normal' || s === 'no-show' ? [] : value.failureTags,
                  })
                }
              >
                <Icon className="size-5 shrink-0" aria-hidden /> {meta.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      {troubled && (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">When did it start?</legend>
            <div className="flex gap-2">
              {PHASE_IDS.map((p) => (
                <button key={p} type="button" aria-pressed={value.troublePhase === p} className={cn(toggleClass(value.troublePhase === p), 'flex-1')} onClick={() => onChange({ ...value, troublePhase: p })}>
                  {season.phases[p].label}
                </button>
              ))}
            </div>
          </fieldset>
          <TagChips label="What went wrong?" options={season.failureTags} value={value.failureTags} onChange={(failureTags) => onChange({ ...value, failureTags })} />
        </>
      )}
      {value.status !== 'no-show' && (
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="size-6" checked={value.tipped} onChange={(e) => onChange({ ...value, tipped: e.target.checked })} />
          Tipped over
        </label>
      )}
    </div>
  );
}

/** Ordered endgame tiers: what it went for, and what it got. */
export function TierPicker({
  tiers,
  value,
  onChange,
  className,
}: {
  tiers: readonly TierDef[];
  value: { attempted: string; achieved: string };
  onChange: (v: { attempted: string; achieved: string }) => void;
  className?: string;
}) {
  const index = (id: string) => tiers.findIndex((t) => t.id === id);
  return (
    <div className={cn('space-y-4', className)}>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Went for</legend>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
          {tiers.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={value.attempted === t.id}
              className={toggleClass(value.attempted === t.id)}
              // Most robots get what they go for: default "got" to the same tier.
              onClick={() => onChange({ attempted: t.id, achieved: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>
      {index(value.attempted) > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Got</legend>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
            {tiers.map((t, i) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={value.achieved === t.id}
                disabled={i > index(value.attempted)}
                className={cn(toggleClass(value.achieved === t.id), 'disabled:opacity-30')}
                onClick={() => onChange({ ...value, achieved: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}

/** 1–5 defense rating with a written anchor per level, and "not rated" kept separate. */
export function RatingPicker({
  dimension,
  value,
  onChange,
  className,
}: {
  dimension: DefenseDimensionDef;
  value: number | null;
  onChange: (v: number | null) => void;
  className?: string;
}) {
  return (
    <fieldset className={cn('space-y-2', className)}>
      <legend className="mb-2 text-sm font-semibold">{dimension.label}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <button type="button" aria-pressed={value === null} className={cn(toggleClass(value === null), 'min-h-16 text-muted-foreground', value === null && 'text-primary-foreground')} onClick={() => onChange(null)}>
          Not rated
        </button>
        {dimension.anchors.map((anchor, i) => {
          const n = i + 1;
          return (
            <button key={n} type="button" aria-pressed={value === n} className={cn(toggleClass(value === n), 'flex min-h-16 flex-col items-center justify-center gap-0.5 px-2 py-1')} onClick={() => onChange(n)}>
              <span className="text-xl font-bold leading-none">{n}</span>
              <span className={cn('text-[11px] leading-tight', value === n ? 'text-primary-foreground/90' : 'text-muted-foreground')}>{anchor}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Tap the start zone on the alliance's half of the field. Zones are drawn
 * from the season's polygons (0–1 field coordinates, alliance wall at y = 0).
 */
export function ZonePicker({ season, value, onChange, className }: { season: Season; value: string | null; onChange: (v: string | null) => void; className?: string }) {
  const zones = season.startZones;
  if (zones.length === 0) return null;
  const maxY = Math.max(0.15, ...zones.flatMap((z) => z.polygon.map(([, y]) => y))) + 0.02;
  const W = 100;
  // x spans the field's width (W); y runs from the alliance wall toward the far wall,
  // which is `aspect` times longer than the field is wide.
  const H = W * maxY * season.field.aspect;
  const toPoints = (poly: [number, number][]) => poly.map(([x, y]) => `${x * W},${H - (y / maxY) * H}`).join(' ');
  return (
    <fieldset className={cn('space-y-2', className)}>
      <legend className="mb-2 text-sm font-semibold">Start zone</legend>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-md rounded-lg border bg-muted/40" role="group" aria-label="Field: tap a start zone">
        {zones.map((z) => {
          const on = value === z.id;
          const cx = (z.polygon.reduce((s, [x]) => s + x, 0) / z.polygon.length) * W;
          const cy = H - (z.polygon.reduce((s, [, y]) => s + y, 0) / z.polygon.length / maxY) * H;
          return (
            <g key={z.id} role="button" aria-pressed={on} aria-label={z.label} tabIndex={0} className="cursor-pointer" onClick={() => onChange(on ? null : z.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onChange(on ? null : z.id)}>
              <polygon points={toPoints(z.polygon)} className={on ? 'fill-primary stroke-primary' : 'fill-background stroke-border hover:fill-muted'} strokeWidth={0.6} />
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" className={cn('pointer-events-none text-[5px] font-semibold', on ? 'fill-primary-foreground' : 'fill-foreground')}>
                {z.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-center text-xs text-muted-foreground">▼ your alliance wall</p>
    </fieldset>
  );
}

/**
 * The scout picks their own station once; the team comes from the schedule.
 * Scouts choose for themselves; nobody is assigned.
 */
export function SeatPicker({
  value,
  onChange,
  match,
  className,
}: {
  value: Station | null;
  onChange: (v: Station) => void;
  match?: { red: string[]; blue: string[] } | null;
  className?: string;
}) {
  const teamAt = (s: Station) => {
    if (!match) return null;
    const i = Number(s.slice(-1)) - 1;
    return s.startsWith('red') ? match.red[i] : match.blue[i];
  };
  return (
    <fieldset className={cn('space-y-2', className)}>
      <legend className="mb-2 text-sm font-semibold">Your seat</legend>
      <div className="grid grid-cols-3 gap-2">
        {STATIONS.map((s) => {
          const on = value === s;
          const red = s.startsWith('red');
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(s)}
              className={cn(
                'flex min-h-16 flex-col items-center justify-center rounded-lg border-2 font-semibold',
                red ? 'border-alliance-red' : 'border-alliance-blue',
                on ? (red ? 'bg-alliance-red text-white' : 'bg-alliance-blue text-white') : 'bg-background',
              )}
            >
              <span className="text-sm">{red ? 'Red' : 'Blue'} {s.slice(-1)}</span>
              {teamAt(s) && <span className="text-xl tabular-nums">{teamAt(s)}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
