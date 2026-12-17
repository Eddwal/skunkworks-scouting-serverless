'use client';

import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

const bigButton =
  'flex min-h-16 min-w-16 items-center justify-center rounded-xl border text-2xl font-semibold select-none ' +
  'transition-colors active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

export interface ExactCounterProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  /** Shown under the label, e.g. "Auto · 7 pts each". */
  hint?: string;
  /** When the cell tracks misses, a second, smaller counter. */
  missed?: { value: number; onChange: (value: number) => void };
  className?: string;
}

/** One-at-a-time counter with large −/+ buttons; the count reads at arm's length. */
export function ExactCounter({ label, value, onChange, max = 999, hint, missed, className }: ExactCounterProps) {
  return (
    <div className={cn('rounded-xl border bg-card p-3', className)}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`${label}: one less`} className={cn(bigButton, 'bg-background')} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))}>
          <Minus className="size-7" />
        </button>
        <output aria-live="polite" aria-label={`${label} count`} className="min-w-16 flex-1 text-center text-5xl font-bold tabular-nums">
          {value}
        </output>
        <button type="button" aria-label={`${label}: one more`} className={cn(bigButton, 'border-primary bg-primary text-primary-foreground')} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
          <Plus className="size-7" />
        </button>
      </div>
      {missed && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3">
          <span className="text-sm text-muted-foreground">Missed</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={`${label} missed: one less`} className="min-h-11 min-w-11 rounded-lg border text-lg disabled:opacity-40" disabled={missed.value <= 0} onClick={() => missed.onChange(Math.max(0, missed.value - 1))}>
              −
            </button>
            <output className="w-10 text-center text-2xl font-semibold tabular-nums">{missed.value}</output>
            <button type="button" aria-label={`${label} missed: one more`} className="min-h-11 min-w-11 rounded-lg border text-lg" onClick={() => missed.onChange(missed.value + 1)}>
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export interface EstimateCounterProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  steps?: number[];
  hint?: string;
  className?: string;
}

/** Counter for pieces too many to count one by one: +1 / +5 / +10 and −1. */
export function EstimateCounter({ label, value, onChange, steps = [1, 5, 10], hint, className }: EstimateCounterProps) {
  return (
    <div className={cn('rounded-xl border bg-card p-3', className)}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold">{label}</span>
        <span className="text-xs text-muted-foreground">{hint ?? 'Estimate'}</span>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`${label}: one less`} className={cn(bigButton, 'bg-background')} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))}>
          <Minus className="size-7" />
        </button>
        <output aria-live="polite" aria-label={`${label} estimate`} className="flex-1 text-center text-5xl font-bold tabular-nums">
          {value}
        </output>
      </div>
      <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => (
          <button key={s} type="button" className={cn(bigButton, 'border-primary bg-primary text-primary-foreground text-xl')} onClick={() => onChange(value + s)}>
            +{s}
          </button>
        ))}
      </div>
    </div>
  );
}
