/** Our own team number: highlighted on every dashboard. */
export const OUR_TEAM = process.env.NEXT_PUBLIC_OUR_TEAM || '1983';

const q = (params: Record<string, string | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');

export const teamHref = (eventId: string, team: string) => `/team-viewer?${q({ event: eventId, team })}`;
export const matchHref = (eventId: string, matchKey: string) => `/pre-match-dashboard?${q({ event: eventId, match: matchKey })}`;
export const standingsHref = (eventId: string) => `/standings?${q({ event: eventId })}`;
export const scheduleHref = (eventId: string) => `/schedule?${q({ event: eventId })}`;
