/** Service worker caches for server-rendered pages: page loads, and Next's RSC requests. */
export const PAGE_CACHE = "pages"
export const RSC_CACHE = "rsc"

/** Marks the page sent to a signed-out visitor. See components/signed-out-page.tsx. */
export const SIGNED_OUT_MARKER = "signed-out-page"

/**
 * Whether the service worker may keep this response for offline use. The signed-out
 * page must not replace a good copy, and only its text gives it away: the layout has
 * started streaming by then, so its status is 200 too.
 */
export async function isStorablePage(response: Response): Promise<boolean> {
  if (response.status !== 200) return false
  return !(await response.clone().text()).includes(SIGNED_OUT_MARKER)
}

/** Removes the stored pages, which hold scouting data. The scouting shell stays. */
export async function clearStoredPages(): Promise<void> {
  // Missing on plain-http addresses.
  if (!globalThis.caches) return
  await Promise.all([caches.delete(PAGE_CACHE), caches.delete(RSC_CACHE)])
}
