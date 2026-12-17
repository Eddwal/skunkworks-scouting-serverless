"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { SerwistProvider } from "@serwist/turbopack/react"
import { UpdateBanner } from "@/components/pwa/update-banner"

interface PwaContextType {
  /** A new version is installed and waits for the user to tap Update. */
  updateWaiting: boolean
  applyUpdate: () => void
  /** The service worker is installed, so the app pages are stored on the device. */
  swActive: boolean
}

const PwaContext = createContext<PwaContextType>({
  updateWaiting: false,
  applyUpdate: () => {},
  swActive: false,
})

const disabled = process.env.NODE_ENV !== "production"

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const updateRequested = useRef(false)
  const [updateWaiting, setUpdateWaiting] = useState(false)
  const [swActive, setSwActive] = useState(false)

  useEffect(() => {
    if (disabled || !("serviceWorker" in navigator)) return
    const controller = new AbortController()
    const { signal } = controller

    navigator.serviceWorker.ready.then((registration) => {
      if (signal.aborted) return
      registrationRef.current = registration

      const sync = () => {
        setSwActive(registration.active !== null)
        setUpdateWaiting(registration.waiting !== null)
      }
      const watch = (worker: ServiceWorker | null) => worker?.addEventListener("statechange", sync, { signal })

      watch(registration.installing)
      watch(registration.waiting)
      registration.addEventListener("updatefound", () => watch(registration.installing), { signal })
      sync()
    })

    // The only reload in the app, and only after the user tapped Update.
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (!updateRequested.current) return
        updateRequested.current = false
        window.location.reload()
      },
      { signal },
    )

    return () => controller.abort()
  }, [])

  const applyUpdate = useCallback(() => {
    const waiting = registrationRef.current?.waiting
    if (!waiting) return
    updateRequested.current = true
    waiting.postMessage({ type: "SKIP_WAITING" })
  }, [])

  const value = useMemo(() => ({ updateWaiting, applyUpdate, swActive }), [updateWaiting, applyUpdate, swActive])

  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      register
      reloadOnOnline={false}
      cacheOnNavigation={false}
      disable={disabled}
    >
      <PwaContext.Provider value={value}>
        {children}
        <UpdateBanner />
      </PwaContext.Provider>
    </SerwistProvider>
  )
}

export function usePwa() {
  return useContext(PwaContext)
}
