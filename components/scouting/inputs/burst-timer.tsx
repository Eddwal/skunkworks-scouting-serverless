'use client';

import { useEffect, useState } from 'react';
import { Pause, Play, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Burst {
  startSec: number;
  endSec: number;
  estimate: number;
}

export interface BurstTimerProps {
  label: string;
  bursts: Burst[];
  onChange: (bursts: Burst[]) => void;
  /** When the phase started (ms since epoch); burst times are seconds from here. */
  phaseStartedAt: number;
  /** Estimate buttons offered when a burst ends. */
  estimates?: number[];
  /** Injected clock, for tests and the gallery. */
  now?: () => number;
  className?: string;
}

/**
 * For bulk pieces scored in bursts: tap to open a window while the robot
 * scores, tap again to close it, then pick an estimate. Records when each
 * burst happened, so the official score can be spread back over them.
 */
export function BurstTimer({ label, bursts, onChange, phaseStartedAt, estimates = [5, 10, 15, 20, 30, 40], now = Date.now, className }: BurstTimerProps) {
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [pending, setPending] = useState<{ startSec: number; endSec: number } | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (openedAt === null) return;
    const id = setInterval(() => tick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [openedAt]);

  const sec = (ms: number) => Math.max(0, Math.round((ms - phaseStartedAt) / 100) / 10);
  const total = bursts.reduce((s, b) => s + b.estimate, 0);

  const toggle = () => {
    if (openedAt === null) {
      setPending(null);
      setOpenedAt(now());
    } else {
      setPending({ startSec: sec(openedAt), endSec: sec(now()) });
      setOpenedAt(null);
    }
  };

  return (
    <div className={cn('rounded-xl border bg-card p-3', className)}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold">{label}</span>
        <span className="text-sm text-muted-foreground">
          {bursts.length} {bursts.length === 1 ? 'burst' : 'bursts'} · <span className="font-semibold text-foreground tabular-nums">{total}</span> total
        </span>
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={openedAt !== null}
        className={cn(
          'flex min-h-20 w-full items-center justify-center gap-3 rounded-xl border text-xl font-semibold select-none',
          openedAt !== null ? 'border-status-critical bg-status-critical text-white' : 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {openedAt !== null ? (
          <>
            <Pause className="size-7" /> Scoring… {((now() - openedAt) / 1000).toFixed(1)} s — tap when it stops
          </>
        ) : (
          <>
            <Play className="size-7" /> Tap when it starts scoring
          </>
        )}
      </button>
      {pending && (
        <div className="mt-3" role="group" aria-label="How many in that burst?">
          <div className="mb-2 text-sm text-muted-foreground">
            How many in that burst? ({(pending.endSec - pending.startSec).toFixed(1)} s)
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {estimates.map((e) => (
              <button
                key={e}
                type="button"
                className="min-h-14 rounded-lg border bg-background text-xl font-semibold active:bg-muted"
                onClick={() => {
                  onChange([...bursts, { ...pending, estimate: e }]);
                  setPending(null);
                }}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      )}
      {bursts.length > 0 && !pending && openedAt === null && (
        <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="truncate">
            {bursts.map((b) => `${b.estimate} @ ${Math.round(b.startSec)}s`).join(' · ')}
          </span>
          <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg border px-3" onClick={() => onChange(bursts.slice(0, -1))}>
            <Undo2 className="size-4" /> Undo last
          </button>
        </div>
      )}
    </div>
  );
}
