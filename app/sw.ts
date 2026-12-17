/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { RouteHandlerCallback, SerwistGlobalConfig } from "serwist";
import { ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist } from "serwist";
import { isStorablePage, PAGE_CACHE, RSC_CACHE } from "@/lib/offline/page-cache";
import { SHELL_PAGES } from "@/lib/offline/shell-pages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (string | { revision: string | null; url: string })[];
  }
}

declare const self: ServiceWorkerGlobalScope;

const NETWORK_TIMEOUT_SECONDS = 3;

/**
 * Network first, then the cached copy, then `fallback`.
 *
 * NetworkFirst's own timeout only applies when there is a cached copy. Without
 * one it keeps waiting for the network, which never answers on venue Wi-Fi that
 * connects but has no internet. The extra deadline here covers that case.
 */
function networkFirst(cacheName: string, fallback: () => Promise<Response | undefined>): RouteHandlerCallback {
  const strategy = new NetworkFirst({
    cacheName,
    networkTimeoutSeconds: NETWORK_TIMEOUT_SECONDS,
    plugins: [
      new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 7 * 24 * 60 * 60 }),
      { cacheWillUpdate: async ({ response }) => ((await isStorablePage(response)) ? response : null) },
    ],
  });
  return async (options) => {
    const deadline = new Promise<undefined>((resolve) =>
      // Slightly later, so a cached copy wins over the fallback.
      setTimeout(() => resolve(undefined), NETWORK_TIMEOUT_SECONDS * 1000 + 250),
    );
    const response = await Promise.race([strategy.handle(options).catch(() => undefined), deadline]);
    return response ?? (await fallback()) ?? Response.error();
  };
}

const serwist: Serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // A new worker waits until the user taps Update (Serwist then handles the
  // SKIP_WAITING message). Until then the old precache keeps serving the open app.
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      // Shell pages come from the precache whatever their query string (?event=…).
      // This is limited to page loads: Next's RSC requests use the same paths with
      // ?_rsc=…, and answering those with HTML would force full page reloads.
      matcher: ({ request, sameOrigin, url }) =>
        sameOrigin && request.mode === "navigate" && SHELL_PAGES.includes(url.pathname),
      handler: async ({ request, url }) => (await serwist.matchPrecache(url.pathname)) ?? fetch(request),
    },
    {
      matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/"),
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: networkFirst(PAGE_CACHE, () => serwist.matchPrecache("/~offline")),
    },
    {
      // When this fails, Next falls back to a full page load, handled above.
      matcher: ({ request, sameOrigin }) => sameOrigin && request.headers.get("RSC") === "1",
      handler: networkFirst(RSC_CACHE, async () => undefined),
    },
    // Only the static-asset rules (they match by file extension). The others would
    // also cache API responses and Firebase's cross-origin traffic.
    ...defaultCache.filter(({ matcher }) => matcher instanceof RegExp && matcher.source !== ".*"),
  ],
});

serwist.addEventListeners();
