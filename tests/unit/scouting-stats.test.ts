import { describe, expect, it } from 'vitest';
import { countLabel, formatValue, median, sampleLevel, seededRandom, summarize } from '@/lib/scouting/stats';

describe('summarize', () => {
  it('returns null with no values', () => {
    expect(summarize([])).toBeNull();
  });

  it('gives median, second best and second worst', () => {
    const s = summarize([4, 10, 2, 8, 6])!;
    expect(s.n).toBe(5);
    expect(s.mean).toBe(6);
    expect(s.median).toBe(6);
    expect(s.min).toBe(2);
    expect(s.max).toBe(10);
    expect(s.secondBest).toBe(8);
    expect(s.secondWorst).toBe(4);
  });

  it('averages the last 4 values in match order', () => {
    expect(summarize([100, 1, 2, 3, 4])!.last4).toBe(2.5);
    expect(summarize([5, 7])!.last4).toBe(6);
  });

  it('has no second best or worst for a single value', () => {
    const s = summarize([3])!;
    expect(s.secondBest).toBeNull();
    expect(s.secondWorst).toBeNull();
  });

  it('takes the median of an even count as the middle mean', () => {
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
});

describe('labels', () => {
  it('sampleLevel follows the spec thresholds', () => {
    expect(sampleLevel(0)).toBe('none');
    expect(sampleLevel(3)).toBe('low');
    expect(sampleLevel(4)).toBe('provisional');
    expect(sampleLevel(7)).toBe('provisional');
    expect(sampleLevel(8)).toBe('ok');
  });

  it('countLabel leads with the count', () => {
    expect(countLabel(1, 8)).toBe('1 of 8');
  });

  it('formats values by unit', () => {
    expect(formatValue(0.875, 'rate')).toBe('88%');
    expect(formatValue(12, 'pts', 1)).toBe('12');
    expect(formatValue(12.345, 'pts', 1)).toBe('12.3');
    expect(formatValue(null, 'count')).toBe('—');
  });
});

describe('seededRandom', () => {
  it('is deterministic', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
