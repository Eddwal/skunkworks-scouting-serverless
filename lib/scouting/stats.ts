import type { MetricStats, Unit } from './types';

/** Below this many matches a stat is "low data"; below PROVISIONAL_N it is provisional. Our judgment, per the spec. */
export const LOW_DATA_N = 4;
export const PROVISIONAL_N = 8;

export type SampleLevel = 'none' | 'low' | 'provisional' | 'ok';

export function sampleLevel(n: number): SampleLevel {
  if (n <= 0) return 'none';
  if (n < LOW_DATA_N) return 'low';
  if (n < PROVISIONAL_N) return 'provisional';
  return 'ok';
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Summarizes per-match values that are already in match order.
 * Second-best and second-worst stand in for ceiling and floor: with 8–12
 * matches, percentiles are just the 2nd value from each end anyway.
 */
export function summarize(valuesInMatchOrder: readonly number[]): MetricStats | null {
  const n = valuesInMatchOrder.length;
  if (n === 0) return null;
  const sorted = [...valuesInMatchOrder].sort((a, b) => a - b);
  return {
    n,
    mean: mean(valuesInMatchOrder),
    median: median(sorted),
    min: sorted[0],
    max: sorted[n - 1],
    secondBest: n >= 2 ? sorted[n - 2] : null,
    secondWorst: n >= 2 ? sorted[1] : null,
    last4: mean(valuesInMatchOrder.slice(-4)),
  };
}

/** "2 of 9" */
export function countLabel(k: number, n: number): string {
  return `${k} of ${n}`;
}

/** Formats a metric value for display: rates as %, ratings and counts with fixed digits. */
export function formatValue(value: number | null | undefined, unit: Unit, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === 'rate') return `${Math.round(value * 100)}%`;
  const fixed = value.toFixed(digits);
  // Drop a trailing ".0" so whole numbers read cleanly.
  return digits > 0 && /\.0+$/.test(fixed) ? fixed.replace(/\.0+$/, '') : fixed;
}

export function unitSuffix(unit: Unit): string {
  switch (unit) {
    case 'pts':
      return ' pts';
    case 'sec':
      return ' s';
    case 'rating':
      return ' / 5';
    default:
      return '';
  }
}

/**
 * Deterministic pseudo-random generator (mulberry32). Used by fixtures and the
 * bootstrap so the same inputs always give the same output.
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash of a string (FNV-1a), for seeding. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
