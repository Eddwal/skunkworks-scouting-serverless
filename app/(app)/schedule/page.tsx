"use client"

import { useState, useEffect, useRef } from "react"
import { useAuth } from "@/hooks/use-auth"
import { useEvent } from "@/hooks/use-event"
import { importTbaEvent } from "@/app/actions/events/add-event"
import { deleteEvent } from "@/app/actions/events/delete-event"
import { recomputeEventAction } from "@/app/actions/scouting-admin"
import { OUR_TEAM, matchHref, teamHref } from "@/lib/scouting/links"
import { cn } from "@/lib/utils"
import { formatMatchName } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

import { toast } from "sonner"
import Link from "next/link"
import { ArrowLeftIcon, TrashIcon } from "@phosphor-icons/react"
import { db } from "@/lib/firebase/firebase-client"
import { collection, onSnapshot, query, orderBy, getDocs } from "firebase/firestore"

interface Match {
  id: string
  matchKey: string
  compLevel: string
  matchNumber: number
  setNumber: number
  time: number
  redTeams: string[]
  blueTeams: string[]
  /** Official result once TBA has it (null or missing before). */
  result?: { red: { score: number }; blue: { score: number }; winner: string } | null
}

const played = (m: Match) => typeof m.result?.red?.score === "number" && m.result.red.score >= 0

export default function SchedulePage() {
  const { user, claims } = useAuth()
  const { activeEvent } = useEvent()
  const activeEventId = activeEvent?.id || ""
  const [eventKey, setEventKey] = useState("")
  const [loading, setLoading] = useState(false)
  const [matches, setMatches] = useState<Match[]>([])
  const [loadingMatches, setLoadingMatches] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")
  const [backfill, setBackfill] = useState(false)
  const currentRef = useRef<HTMLDivElement>(null)
  const scrolledFor = useRef("")

  useEffect(() => {
    if (!activeEventId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMatches([])
      return
    }

    setLoadingMatches(true)
    const matchesRef = collection(db, "events", activeEventId, "matches")
    const q = query(matchesRef, orderBy("time", "asc"))

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedMatches = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Match[]
      setMatches(fetchedMatches)
      setLoadingMatches(false)
    }, (error) => {
      console.error("Error fetching matches:", error)
      setLoadingMatches(false)
    })

    return () => unsubscribe()
  }, [activeEventId])

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await importTbaEvent(eventKey, token)
      if (res.success) {
        toast.success(res.message)
        setEventKey("")
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred importing the event")
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteEvent = async () => {
    if (!user || !activeEventId) return
    setLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await deleteEvent(activeEventId, token)
      if (res.success) {
        toast.success(res.message)
        setDeleteDialogOpen(false)
        window.location.reload() // Reload to fetch fresh events from layout
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to delete event")
    } finally {
      setLoading(false)
    }
  }

  const handleRecompute = async () => {
    if (!user || !activeEventId) return
    setLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await recomputeEventAction(activeEventId, { backfill }, token)
      toast.success(
        `Recomputed ${res.teams} team summaries from ${res.reports} reports` +
          (res.backfilled ? `, converted ${res.backfilled} old-format reports` : "") +
          (res.removed ? `, removed ${res.removed} stale summaries` : ""),
      )
    } catch (err: any) {
      toast.error(err.message || "Recompute failed")
    } finally {
      setLoading(false)
    }
  }

  // The current match: the first without an official result. Without any results yet, the first one.
  const anyPlayed = matches.some(played)
  const currentId = (anyPlayed ? matches.find((m) => !played(m)) : matches[0])?.id ?? ""

  // Open at the current match, once per event.
  useEffect(() => {
    if (!currentId || scrolledFor.current === activeEventId) return
    scrolledFor.current = activeEventId
    currentRef.current?.scrollIntoView({ block: "center" })
  }, [currentId, activeEventId])

  const handleRefreshMatches = async () => {
    if (!user || !activeEventId) return
    setLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await importTbaEvent(activeEventId, token)
      if (res.success) {
        toast.success(`Successfully refreshed matches for ${activeEvent?.name || "event"}`)
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred refreshing matches")
    } finally {
      setLoading(false)
    }
  }



  return (
    <div className="flex min-h-svh flex-col bg-background p-6 md:p-10">
      <div className="mx-auto w-full max-w-5xl space-y-8">
        <div>
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Schedule</h1>
              <p className="text-muted-foreground">View upcoming matches and events.</p>
            </div>
          </div>
        </div>

        {claims?.admin && (
          <div className="flex items-center gap-4 bg-muted/50 p-3 rounded-lg w-fit border shadow-sm">
            <div className="text-sm font-medium">Add Event:</div>
            <form onSubmit={handleImport} className="flex items-center gap-2">
              <Input 
                id="eventKey" 
                placeholder="TBA Event Key" 
                value={eventKey} 
                onChange={(e) => setEventKey(e.target.value)} 
                required 
                className="h-8 w-40 text-sm bg-background"
              />
              <Button type="submit" size="sm" className="h-8" disabled={loading || !eventKey}>
                {loading ? "Importing..." : "Import"}
              </Button>
            </form>
          </div>
        )}
        
        {activeEvent ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight">{activeEvent.name} Schedule</h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {claims?.admin && (
                  <>
                    <label className="flex items-center gap-1.5 text-sm" title="Also convert reports saved by the old form (stored on the match documents)">
                      <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} className="size-4" />
                      Include old-format reports
                    </label>
                    <Button variant="outline" size="sm" onClick={handleRecompute} disabled={loading}>
                      {loading ? "Working..." : "Recompute summaries"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleRefreshMatches} disabled={loading}>
                      {loading ? "Refreshing..." : "Refresh Matches"}
                    </Button>
                    <Dialog open={deleteDialogOpen} onOpenChange={(open) => {
                      setDeleteDialogOpen(open)
                      if (!open) setDeleteConfirmText("")
                    }}>
                      <DialogTrigger
                        render={
                          <Button variant="destructive" size="sm">
                            <TrashIcon className="mr-2 size-4" />
                            Delete Event
                          </Button>
                        }
                      />
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Are you absolutely sure?</DialogTitle>
                        <DialogDescription>
                          This will permanently delete the event and all associated matches from the database.
                          This action cannot be undone.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="py-4">
                        <Label htmlFor="confirm-delete">
                          Type <span className="font-bold select-all">delete event</span> to confirm.
                        </Label>
                        <Input
                          id="confirm-delete"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          className="mt-2"
                        />
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
                        <Button 
                          variant="destructive" 
                          onClick={handleDeleteEvent} 
                          disabled={loading || deleteConfirmText !== "delete event"}
                        >
                          {loading ? "Deleting..." : "Delete Event"}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                  </>
                )}
              </div>
            </div>
            
            <div className="space-y-6">
            {loadingMatches ? (
              <div className="text-center text-muted-foreground p-8">Loading matches...</div>
            ) : matches.length > 0 ? (
              <div className="grid gap-2">
                {matches.map((match) => {
                  const isCurrent = match.id === currentId
                  const done = played(match)
                  const teamLink = (t: string, side: "red" | "blue") => (
                    <Link
                      key={t}
                      href={teamHref(activeEventId, t)}
                      className={cn(
                        "inline-flex min-h-11 min-w-14 items-center justify-center rounded-md px-1 font-bold tabular-nums underline-offset-2 hover:underline",
                        side === "red" ? "text-red-700 dark:text-red-300" : "text-blue-700 dark:text-blue-300",
                        t === OUR_TEAM && "underline decoration-2",
                      )}
                    >
                      {t}
                    </Link>
                  )
                  return (
                  <Card key={match.id} ref={isCurrent ? currentRef : undefined} className={cn("overflow-hidden py-0", isCurrent && "ring-2 ring-primary", done && "opacity-80")}>
                    <div className="flex flex-col sm:flex-row items-stretch">
                      {/* Match Info Side */}
                      <Link href={matchHref(activeEventId, match.matchKey)} className="w-full sm:w-56 p-3 flex items-center justify-between sm:justify-start sm:gap-3 border-b sm:border-b-0 sm:border-r hover:bg-muted">
                        <span className="font-semibold text-sm underline-offset-2">
                          {formatMatchName(match.compLevel, match.setNumber, match.matchNumber)}
                        </span>
                        {isCurrent && <Badge>Next</Badge>}
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {done
                            ? `${match.result!.red.score}–${match.result!.blue.score}`
                            : match.time
                              ? new Date(match.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : 'TBD'}
                        </span>
                      </Link>
                      
                      {/* Alliances Side */}
                      <div className="flex-1 flex text-sm">
                        {/* Red Alliance */}
                        <div className={cn("flex-1 bg-red-500/10 px-2 flex items-center justify-evenly border-r border-red-500/20", match.result?.winner === "red" && "bg-red-500/20")}>
                          {match.redTeams?.map(t => teamLink(t, "red"))}
                        </div>
                        
                        {/* Blue Alliance */}
                        <div className={cn("flex-1 bg-blue-500/10 px-2 flex items-center justify-evenly", match.result?.winner === "blue" && "bg-blue-500/20")}>
                          {match.blueTeams?.map(t => teamLink(t, "blue"))}
                        </div>
                      </div>
                    </div>
                  </Card>
                  )
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
                No matches found for this event.
              </div>
            )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            No events available. {claims?.admin ? "Import an event to get started." : ""}
          </div>
        )}
      </div>
    </div>
  )
}
