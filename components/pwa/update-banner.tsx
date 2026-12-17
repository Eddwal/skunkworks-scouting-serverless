"use client"

import { useSyncExternalStore } from "react"
import { Button } from "@/components/ui/button"
import { usePwa } from "@/components/pwa/pwa-provider"
import { isAnyFormActive, subscribeFormActivity } from "@/lib/offline/form-activity"
import { canShowUpdate } from "@/lib/offline/update"

export function UpdateBanner() {
  const { updateWaiting, applyUpdate } = usePwa()
  const formActive = useSyncExternalStore(subscribeFormActivity, isAnyFormActive, () => false)

  if (!canShowUpdate({ updateWaiting, formActive })) return null

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-4 rounded-lg border bg-popover p-3 pl-4 text-popover-foreground shadow-lg"
    >
      <span className="text-sm font-medium">New version available</span>
      <Button size="lg" onClick={applyUpdate}>
        Update
      </Button>
    </div>
  )
}
