import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchStatbotics } from '@/lib/scouting/server/external';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(Response.json([{ team: 101, epa: { breakdown: { total_points: 40 } } }]));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('STATBOTICS_ENABLED', () => {
  it.each([undefined, '', 'false', '1', 'TRUE'])('%s: returns nothing and sends no request', async (value) => {
    vi.stubEnv('STATBOTICS_ENABLED', value);
    expect((await fetchStatbotics('2026wasam')).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('true: returns the ratings', async () => {
    vi.stubEnv('STATBOTICS_ENABLED', 'true');
    expect(await fetchStatbotics('2026wasam')).toMatchObject({ ok: true, data: { 101: { epa: 40 } } });
  });
});
