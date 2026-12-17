type TokenProvider = { getToken: (...args: any[]) => Promise<unknown> }

/**
 * Makes an App Check provider fail instead of waiting forever without internet.
 *
 * Firebase's reCAPTCHA loader has no error handler, so when its script can't load
 * getToken() never settles. Firebase Auth waits for that token before it restores
 * the signed-in user, which would leave an offline tablet on "Verifying
 * authentication...". After a failure Auth carries on and keeps the stored user.
 *
 * Changes the provider in place, because App Check also calls its internal methods.
 */
export function limitTokenWait<T extends object>(
  provider: T,
  { timeoutMs, isOnline }: { timeoutMs: number; isOnline: () => boolean },
): T {
  // getToken() exists on every provider but is left out of Firebase's public types.
  const target = provider as unknown as TokenProvider
  const getToken = target.getToken.bind(provider)

  target.getToken = async (...args) => {
    if (!isOnline()) throw new Error("App Check skipped: the device is offline")
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("App Check timed out")), timeoutMs)
    })
    try {
      return await Promise.race([getToken(...args), timeout])
    } finally {
      clearTimeout(timer)
    }
  }
  return provider
}
