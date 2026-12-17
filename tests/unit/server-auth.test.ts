import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMember, requireSignedIn } from '@/lib/firebase/server-auth';

const request = vi.hoisted(() => ({ authorization: null as string | null, cookie: undefined as string | undefined }));
const verifyIdToken = vi.hoisted(() => vi.fn());

vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => (name === 'Authorization' ? request.authorization : null) }),
  cookies: async () => ({
    get: (name: string) => (name === 'firebaseAuthToken' && request.cookie ? { value: request.cookie } : undefined),
  }),
}));
vi.mock('@/lib/firebase/firebase-admin', () => ({ adminAuth: { verifyIdToken } }));

const tokens: Record<string, object> = { 'header-token': { uid: 'header' }, 'cookie-token': { uid: 'cookie' } };

beforeEach(() => {
  request.authorization = null;
  request.cookie = undefined;
  verifyIdToken.mockReset().mockImplementation(async (token: string) => {
    if (token === 'expired') throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
    if (!tokens[token]) throw Object.assign(new Error('invalid'), { code: 'auth/argument-error' });
    return tokens[token];
  });
});

describe('getMember', () => {
  it('accepts a token from the Authorization header, before the cookie', async () => {
    request.authorization = 'Bearer header-token';
    request.cookie = 'cookie-token';
    expect(await getMember()).toEqual({ uid: 'header' });
  });

  it('accepts a token from the cookie', async () => {
    request.cookie = 'cookie-token';
    expect(await getMember()).toEqual({ uid: 'cookie' });
  });

  it('returns null without a token, and does not ask Firebase', async () => {
    expect(await getMember()).toBeNull();
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it.each(['forged', 'expired'])('returns null for a token that is %s', async (token) => {
    request.cookie = token;
    expect(await getMember()).toBeNull();
  });
});

describe('requireSignedIn', () => {
  it('returns the member, or throws', async () => {
    request.cookie = 'cookie-token';
    expect(await requireSignedIn()).toEqual({ uid: 'cookie' });
    request.cookie = 'expired';
    await expect(requireSignedIn()).rejects.toThrow('Unauthorized');
    request.cookie = undefined;
    await expect(requireSignedIn()).rejects.toThrow('Unauthorized');
  });
});
