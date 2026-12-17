"use client"

import { useSyncExternalStore } from "react"
import { CheckCircleIcon, DownloadSimpleIcon, SpinnerIcon, WarningIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { usePwa } from "@/components/pwa/pwa-provider"
import { useEvent } from "@/hooks/use-event"
import { useOfflineReady } from "@/hooks/use-offline-ready"
import { useOnline } from "@/hooks/use-online"

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

const useOrigin = () =>
  useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  )

/** Downloads the active event to this device and shows what is stored. */
export function OfflineReadyCard() {
  const { activeEvent } = useEvent()
  const { readiness, snapshot, checkedAt, preparing, prepare } = useOfflineReady()
  const { updateWaiting } = usePwa()
  const online = useOnline()
  const origin = useOrigin()

  if (!activeEvent) return null

  const handlePrepare = async () => {
    try {
      await prepare()
    } catch (error) {
      console.error("Get ready for offline failed:", error)
      toast.error("Couldn't download everything. Check the Wi‑Fi and try again.")
    }
  }

  const details = [
    checkedAt &&
      `Downloaded ${new Date(checkedAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`,
    snapshot && `Storage: ${snapshot.storagePersisted ? "kept" : "may be cleared"}`,
    `Version ${process.env.NEXT_PUBLIC_BUILD_ID?.slice(0, 8)}`,
    updateWaiting && "Update waiting",
    origin,
  ].filter(Boolean)

  return (
    <Card role="region" aria-label="Offline status">
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2" role="status">
          {!snapshot ? (
            "Checking this device…"
          ) : readiness.ready ? (
            <>
              <CheckCircleIcon weight="fill" className="size-5 text-green-600 dark:text-green-500" />
              Offline ready
            </>
          ) : (
            <>
              <WarningIcon weight="fill" className="size-5 text-amber-600 dark:text-amber-500" />
              Not ready for offline
            </>
          )}
        </CardTitle>
        <Button
          size="lg"
          variant={readiness.ready ? "outline" : "default"}
          onClick={handlePrepare}
          disabled={!online || preparing}
        >
          {preparing ? <SpinnerIcon className="animate-spin" /> : <DownloadSimpleIcon />}
          {preparing ? "Downloading…" : "Get ready for offline"}
        </Button>
      </CardHeader>
      {snapshot && (
        <CardContent className="space-y-2">
          <p>
            <span className="font-medium">{activeEvent.name}</span>
            {" · "}
            {plural(snapshot.matches, "match", "matches")}
            {" · "}
            {plural(snapshot.teams, "team")}
            {" · "}
            {plural(snapshot.scouts, "scout")}
          </p>
          {readiness.problems.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {readiness.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
        </CardContent>
      )}
    </Card>
  )
}
