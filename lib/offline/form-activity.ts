export type FormId = "match" | "pit"

const activeForms = new Set<FormId>()
const listeners = new Set<() => void>()

/** Marks a scouting form as in progress. In memory only, so it resets with the page. */
export function setFormActive(formId: FormId, active: boolean): void {
  if (activeForms.has(formId) === active) return
  if (active) activeForms.add(formId)
  else activeForms.delete(formId)
  for (const listener of [...listeners]) listener()
}

export function isAnyFormActive(): boolean {
  return activeForms.size > 0
}

export function subscribeFormActivity(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
