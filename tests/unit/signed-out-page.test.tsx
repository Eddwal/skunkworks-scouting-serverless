import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SignedOutPage } from '@/components/signed-out-page';
import { isStorablePage, SIGNED_OUT_MARKER } from '@/lib/offline/page-cache';

const device = vi.hoisted(() => ({ online: true, user: null as object | null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/hooks/use-online', () => ({ useOnline: () => device.online }));
vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ user: device.user, renewSignIn: async () => {}, signOut: async () => {} }),
}));

const render = () => renderToStaticMarkup(<SignedOutPage />);

beforeEach(() => {
  device.online = true;
  device.user = null;
});

describe('SignedOutPage', () => {
  it('offline: says so and links to Match Scout, never to the sign-in page', () => {
    device.online = false;
    for (const user of [null, {}]) {
      device.user = user;
      expect(render()).toContain('This page needs internet');
      expect(render()).toContain('href="/match-scout"');
      expect(render()).not.toContain('/login');
    }
  });

  it('signed in on this device: renews the sign-in, without a link to the sign-in page', () => {
    device.user = {};
    expect(render()).toContain('Refreshing sign-in…');
    expect(render()).not.toContain('/login');
  });

  it('not signed in: links to the sign-in page', () => {
    expect(render()).toContain('href="/login"');
  });
});

describe('isStorablePage', () => {
  it('stores a normal page and leaves its body readable', async () => {
    const response = new Response('<table>Standings</table>');
    expect(await isStorablePage(response)).toBe(true);
    expect(await response.text()).toBe('<table>Standings</table>');
  });

  it('does not store the signed-out page, although its status is 200', async () => {
    expect(await isStorablePage(new Response(render()))).toBe(false);
  });

  it('recognises the signed-out page when Next splits its text anywhere', async () => {
    const page = render();
    const start = page.indexOf(SIGNED_OUT_MARKER);
    for (let at = start; at < start + 2 * SIGNED_OUT_MARKER.length + 1; at++) {
      const split = `${page.slice(0, at)}"])</script><script>self.__next_f.push([1,"${page.slice(at)}`;
      expect(await isStorablePage(new Response(split))).toBe(false);
    }
  });

  it('does not store errors or redirects', async () => {
    expect(await isStorablePage(new Response('', { status: 401 }))).toBe(false);
    expect(await isStorablePage(new Response('', { status: 500 }))).toBe(false);
    expect(await isStorablePage(Response.error())).toBe(false); // Status 0, like an opaque redirect.
  });
});
