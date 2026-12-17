// What the runner visits. Each item is either a single page ("page") or a
// scripted walk through several screens ("flow"). Screens are captured with
// capture(id, opts), which runs the checks and takes the screenshots.
//
// The runner never submits a form: wizards stop at their review step, so a
// UI run writes nothing to Firestore.

/**
 * Select an option in a base-ui Select. Triggers are role=combobox; on app
 * pages the first two are the global nav's scout and event pickers.
 */
export async function pick(page, comboIndex, optionName) {
  const trigger = page.getByRole('combobox').nth(comboIndex);
  await trigger.click();
  const option = optionName ? page.getByRole('option', { name: optionName, exact: true }) : page.getByRole('option').first();
  await option.click();
  await page.waitForTimeout(250);
}

/** Wizard Next. exact: the Next.js dev-tools button also matches name "Next". */
export async function next(page, marker) {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  if (marker) await page.locator(marker).first().waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(250);
}

const q = (params) => '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();

export function buildPlan(manifest, { scenarios = ['mid', 'early', 'empty'], admin = true } = {}) {
  const ev = Object.fromEntries((manifest?.events || []).map((e) => [e.scenario, e]));
  const user = [];
  const adminItems = [];

  const mid = scenarios.includes('mid') && ev.mid;
  if (mid) {
    const e = mid, t = e.teams, eq = { event: e.id };
    const nextMatch = e.nextUnplayedMatch?.label;
    user.push(
      { kind: 'page', id: 'dashboard', route: '/dashboard', query: eq, event: e, waitFor: { text: 'Apps' } },
      { kind: 'page', id: 'standings-mid', route: '/standings', query: eq, event: e, waitFor: { selector: '.recharts-surface' }, expect: { charts: 1 }, tieTeams: t.tieExact ? t.tie : null },
      { kind: 'page', id: 'team-viewer-mid-top', route: '/team-viewer', query: { ...eq, team: t.top }, event: e, waitFor: { selector: '.recharts-surface' }, expect: { charts: 1, noText: ['No Pit Scout Data'] }, note: `top-scoring team ${t.top}, pit data + photo + long notes` },
      t.scoutedNoPit && { kind: 'page', id: 'team-viewer-mid-no-pit', route: '/team-viewer', query: { ...eq, team: t.scoutedNoPit }, event: e, waitFor: { text: 'Robot Specs' }, expect: { anyText: ['No Pit Scout Data'] }, note: `team ${t.scoutedNoPit}: match data, no pit data` },
      t.pitButNoMatches && { kind: 'page', id: 'team-viewer-mid-no-matches', route: '/team-viewer', query: { ...eq, team: t.pitButNoMatches }, event: e, waitFor: { text: 'Robot Specs' }, note: `team ${t.pitButNoMatches}: pit data, never scouted in a match` },
      t.longNickname && { kind: 'page', id: 'team-viewer-mid-long-name', route: '/team-viewer', query: { ...eq, team: t.longNickname }, event: e, waitFor: { text: 'Robot Specs' }, note: `team ${t.longNickname}: very long nickname` },
      {
        kind: 'flow', id: 'pre-match-mid', route: '/pre-match-dashboard', query: eq, event: e,
        async run(page, capture) {
          await page.getByRole('combobox').nth(2).waitFor({ timeout: 20_000 });
          await page.locator('.recharts-surface').first().waitFor({ timeout: 15_000 });
          await capture('pre-match-mid', { expect: { charts: 2 }, note: `${e.firstMatch?.label ?? 'first match'} (default selection)` });
          const stats = page.getByRole('button', { name: 'Detailed Stats' }).first();
          if (await stats.count()) {
            await stats.click();
            await page.getByRole('dialog').waitFor({ timeout: 10_000 });
            await capture('pre-match-mid-detailed-stats', { full: false, note: 'Detailed Stats dialog for the first red team' });
            await page.keyboard.press('Escape');
            await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
          }
          if (e.matchWithUnscoutedTeam) {
            await pick(page, 2, e.matchWithUnscoutedTeam.label);
            await page.waitForTimeout(600);
            await capture('pre-match-mid-unscouted', { note: `${e.matchWithUnscoutedTeam.label}: includes a team with no scouting data` });
          }
        },
      },
      { kind: 'page', id: 'schedule-mid', route: '/schedule', query: eq, event: e, waitFor: { text: 'Quals 1' }, note: '58 quals' },
      {
        kind: 'flow', id: 'match-scout', route: '/match-scout', query: eq, event: e, scoutingForm: 'form',
        async run(page, capture) {
          await page.getByRole('combobox').nth(3).waitFor({ timeout: 20_000 });
          await capture('match-scout-1-setup-empty');
          await pick(page, 2, nextMatch);
          await pick(page, 3, null);
          await capture('match-scout-1-setup', { note: `${nextMatch}, first scheduled team` });
          await next(page, '#auto-moved');
          await capture('match-scout-2-auto');
          await next(page, '#teleop-dead');
          const plus = page.locator('form button:has(svg.lucide-plus)').first();
          for (let i = 0; i < 3; i++) await plus.click();
          await capture('match-scout-3-teleop', { note: 'Fuel Scored tapped +3' });
          await next(page, '#yellowCard');
          await page.locator('form textarea').first().fill('Fast cycles from the trench; got pinned twice in the last 30s and lost a wheel module at the buzzer.');
          await capture('match-scout-4-endgame');
          await next(page, 'button:has-text("Submit to Database")');
          await capture('match-scout-5-export', { note: 'review step; the runner never submits' });
          await page.getByRole('button', { name: 'Leaderboard' }).click();
          await page.getByRole('dialog').waitFor({ timeout: 10_000 });
          await page.getByRole('dialog').getByText(/Loading rankings/).waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {});
          await capture('match-scout-leaderboard', { full: false, scoutingForm: null });
          await page.keyboard.press('Escape');
        },
      },
      {
        kind: 'flow', id: 'pit-scout', route: '/pit-scout', query: eq, event: e, scoutingForm: 'form',
        async run(page, capture) {
          await page.getByRole('combobox').nth(2).waitFor({ timeout: 20_000 });
          await capture('pit-scout-1-setup-empty');
          await pick(page, 2, t.scoutedNoPit || null);
          await capture('pit-scout-1-setup', { note: `team ${t.scoutedNoPit ?? '(first)'} (no pit data yet)` });
          await next(page, 'text=Length (in)');
          await capture('pit-scout-2-robot-empty');
          const nums = page.locator('form input[type=number]');
          const values = ['28', '27.5', '24', '118', '40'];
          for (let i = 0; i < Math.min(await nums.count(), values.length); i++) await nums.nth(i).fill(values[i]);
          await pick(page, 2, 'Swerve');
          await pick(page, 3, 'Kraken X60');
          await capture('pit-scout-2-robot', { note: 'filled in' });
          await next(page, 'text=Auto Description');
          await capture('pit-scout-3-capabilities');
          await next(page, 'label[for=camera-input]');
          await capture('pit-scout-4-picture');
          await next(page, 'text=Raw Form Data');
          await capture('pit-scout-5-review', { note: 'review step; the runner never submits' });
        },
      },
    );
  }

  const early = scenarios.includes('early') && ev.early;
  if (early) {
    const e = early, eq = { event: e.id };
    user.push(
      { kind: 'page', id: 'standings-early', route: '/standings', query: eq, event: e, waitFor: { selector: '.recharts-surface' }, expect: { charts: 1 }, note: `${e.playedQuals} quals played` },
      { kind: 'page', id: 'team-viewer-early', route: '/team-viewer', query: { ...eq, team: e.teams.top }, event: e, waitFor: { text: 'Robot Specs' } },
      {
        kind: 'flow', id: 'pre-match-early', route: '/pre-match-dashboard', query: eq, event: e,
        async run(page, capture) {
          await page.getByRole('combobox').nth(2).waitFor({ timeout: 20_000 });
          if (e.nextUnplayedMatch) await pick(page, 2, e.nextUnplayedMatch.label);
          await page.waitForTimeout(600);
          await capture('pre-match-early', { expect: { charts: 2 }, note: e.nextUnplayedMatch?.label });
        },
      },
      { kind: 'page', id: 'schedule-early', route: '/schedule', query: eq, event: e, waitFor: { text: 'Quals 1' } },
    );
  }

  const empty = scenarios.includes('empty') && ev.empty;
  if (empty) {
    const e = empty, eq = { event: e.id };
    const none = ['No team data', 'No match data', 'No data', 'No matches', 'not scouted', 'No scouting data'];
    user.push(
      { kind: 'page', id: 'standings-empty', route: '/standings', query: eq, event: e, expect: { anyText: none, why: 'No matches have been scouted at this event' }, note: 'roster imported, no matches yet' },
      { kind: 'page', id: 'team-viewer-empty', route: '/team-viewer', query: eq, event: e, waitFor: { text: 'Select Team' }, expect: { anyText: none, why: 'No matches have been scouted at this event, so match stats (averages, ranks) have nothing behind them' } },
      { kind: 'page', id: 'pre-match-empty', route: '/pre-match-dashboard', query: eq, event: e, waitFor: { text: 'Pre-Match Dashboard' }, expect: { anyText: ['No matches', 'No schedule', 'not been released', 'Please select a match', 'No data'] } },
      { kind: 'page', id: 'schedule-empty', route: '/schedule', query: eq, event: e, waitFor: { text: 'No matches found' }, expect: { anyText: ['No matches found'] } },
      { kind: 'page', id: 'match-scout-empty', route: '/match-scout', query: eq, event: e, waitFor: { selector: 'form' }, scoutingForm: 'form', note: 'no schedule: match picker has nothing to offer' },
    );
  }

  if (admin) {
    const e = mid || early || empty;
    const eq = e ? { event: e.id } : {};
    adminItems.push(
      { kind: 'page', id: 'admin-dashboard', route: '/dashboard', query: eq, event: e, waitFor: { text: 'Manage Users' }, note: 'admin sees the Manage Users card' },
      { kind: 'page', id: 'admin-manage-users', route: '/manage-users', query: eq, event: e, waitFor: { text: 'admin@test.com' }, expect: { noText: ['Access Denied'] } },
      { kind: 'page', id: 'admin-schedule', route: '/schedule', query: eq, event: e, waitFor: { text: 'Delete Event' }, note: 'admin controls: import, refresh, delete' },
    );
  }
  return { user: user.filter(Boolean), admin: adminItems };
}

export const urlFor = (base, item) => base + item.route + (item.query ? q(item.query) : '');
