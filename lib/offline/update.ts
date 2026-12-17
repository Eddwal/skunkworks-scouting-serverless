/** The update banner may only appear when no scout would lose a form to the reload. */
export function canShowUpdate(s: { updateWaiting: boolean; formActive: boolean }): boolean {
  return s.updateWaiting && !s.formActive
}
