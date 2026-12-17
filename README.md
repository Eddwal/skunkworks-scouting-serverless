# Skunkworks Scouting App
[Temporary Dev Server Link](https://skunkworks-scouting-webapp--skunkworks-scouting.us-central1.hosted.app)


Test User Username: test@test.com
Test User Password: test123

Admin Test User Username: admin@test.com
Admin Test User Password: test1234
## Adding a New Game Year
Run the following command:

```bash
npm run generate-year <year> "<Game Name>"
```

**Example:**
```bash
npm run generate-year 2027 "Biocore"
```

### What this script does:
1. **Creates scaffolding**: Generates a new directory in `lib/games/<year>/` containing all required components for both Pit and Match scouting, including `schemas.ts`, pit-scout forms (`robot.tsx`, `capabilities.tsx`), match-scout forms (`auto.tsx`, `teleop.tsx`, `endgame.tsx`), `team-viewer.tsx`, and `analytics.ts`.
2. **Implements boilerplate**: The generated files automatically extend the base schemas and wrap the UI fields in base wrappers (like `BasePitScoutRobot` and `BaseAutoForm`), handling standard robot attributes and metrics automatically.
3. **Registers the game**: The script automatically injects the new game config into the `GAME_CONFIGS` registry located in `lib/games/index.ts`.

### Next Steps:
After running the script, you will need to implement the game-specific logic. The system is highly modular, so you only need to edit files within your newly generated `lib/games/<year>/` directory:

1. **Define Data Models**: 
   Open `lib/games/<year>/pit-scout/schema.ts` and `lib/games/<year>/match-scout/schema.ts`. These files uses [Zod](https://zod.dev/) to define the global data structures for Pit and Match scouting. Add your new game-specific fields (e.g., `canScoreHigh: z.boolean()`) to the appropriate schemas. You can also define analytics fields in `analyticsSchema` for calculated values from match data such as percent uptime. These schemas automatically power the form validation, Firestore document schemas, and TypeScript types across the app.

2. **Build Scouting Forms**: 
   Update the form components to include inputs for your new schema fields. These forms use [React Hook Form](https://react-hook-form.com/) combined with [Shadcn UI](https://ui.shadcn.com/docs/components/form) components. There is a small library of existing components for this in `components/`
   - **Pit Scouting**: Edit `lib/games/<year>/pit-scout/robot.tsx` and `lib/games/<year>/pit-scout/capabilities.tsx`.
   - **Match Scouting**: Edit `lib/games/<year>/match-scout/auto.tsx`, `lib/games/<year>/match-scout/teleop.tsx`, and `lib/games/<year>/match-scout/endgame.tsx`.

3. **Configure the Team Viewer**: 
   To display the collected data to users, edit `lib/games/<year>/team-viewer.tsx`. You will need to implement the `RobotViewerComponent`, `CapabilitiesViewerComponent`, and `AnalyticsViewerComponent` to format and display the year-specific data properly on the main Team Viewer dashboard.

4. **Configure Standings Leaderboard**:
   You can configure the global Standings app to show a leaderboard of teams by adding a `standings` config to your year's `GameConfig` in `lib/games/<year>/index.ts`.
   This config requires a `calculateStandings` function which maps raw team data to display values such as rank, auto points, teleop points, an array of `dataKeys` (to render as stacked chart segments), and a `chartConfig` (for UI labels and colors).
## Local Development & Emulators

This project is setup to use Firebase Local Emulators for development.

1. **Start the Emulators**: 
   Run `npm run emulators`. This will start the local Firebase App Hosting emulator (which builds and serves the Next.js app), Auth emulator, Cloud Storage, and Firestore emulator. The web app will automatically be available at `http://localhost:5002`. It also automatically saves and loads emulator data from the `./emulator-data` directory on exit.

2. **Seed a Demo Event**: 
   If your emulator database is empty, you can populate it with test teams and matches. **While the emulator is running**, open a new terminal tab and run:
   ```bash
   node scripts/add-demo-event.mjs --year 2027 --name "My Demo Event"
   ```
   Replacing the year and the event name with the current info

   You can also seed an event with randomly generated match scouting data sets, with example scripts existing for 2025 and 2026 in `scripts/`

To run the dev environment you need to configure the .env file with a Blue Alliance API key, as well as the Firebase Client Email and Private Key (see `.env.example`)

## Firebase & Architecture

### Database Structure
The application uses a **Cloud Firestore** document DB structured around events:
- `events/{eventId}`: Stores metadata for a given competition (e.g., 2026wasam).
- `events/{eventId}/matches/{matchKey}`: Stores the metadata imported from TBA for a match and the raw match scouting reports submitted for that match.
- `events/{eventId}/teams/{teamId}`: This contains all data collected for a given team, including match scout data and pit scout data
  - `robot` & `capabilities`: Contains the data collected from Pit Scouting.
  - `analytics`: Contains the aggregated stats calculated from all Match Scouting reports.

### How Analytics Work
The application stores pre-aggregated data in the `analytics` field directly on the team's document (`events/{eventId}/teams/{teamId}`).

When Match Scouting data is submitted, it updates this centralized `analytics` object for a given team.

The base analytics schema includes evergreen metrics for all years (e.g., `matchCount`, `uptime`, `fouls`). By defining an `analyticsSchema` in your year-specific config, you can define custom fields (like `totalCoralScored` or `avgCoralScored`).

**Adding Year-Specific Analytics Logic:**
To inject your year-specific metrics into this pipeline, you need to implement the `processAnalytics` function located in `lib/games/<year>/analytics.ts`.

The central upload transaction will automatically retrieve the existing team document, increment all standard base metrics (like fouls and match counts), and then pass the resulting analytics object to your game-specific `processAnalytics` function.

For example, to calculate a running total and average for a custom `coralScored` field:
```typescript
// Inside lib/games/<year>/analytics.ts
export function processAnalytics(currentAnalytics: any, matchData: any) {
  // Read the new coral scored from the submitted Match Scouting form
  const newCoralScored = matchData.teleop?.coralScored || 0;

  // Calculate the running total and average
  const totalCoral = (currentAnalytics.totalCoral || 0) + newCoralScored;
  currentAnalytics.totalCoral = totalCoral;
  currentAnalytics.avgCoralScored = totalCoral / currentAnalytics.matchCount;

  return currentAnalytics;
}
```

### Security Note
**Accounts must be admin-created.** The app treats any signed-in account as a team member, so turn off self sign-up in the Firebase console (Authentication → Settings → User actions → uncheck *Enable create (sign-up)*). Admins can still create users from **Manage Users**, because the Admin SDK isn't affected by that setting.

To help with fast dashboard load times and to minimize rendering work done on scouting tablets the `/team-viewer` and `/pre-match` routes are statically rendered server side, and are only rerendered when new match or pit scout data is submitted. 

This means that when a client requests one of these routes they will receive all scouting data for the selected team. If they are not authenticated they will still briefly receive this data before the `AuthGuard` routes them to login, meaning in theory a non-authenticated user could request the page via curl and access a JSON of the data. 

Given the fact that scouting data is not hyper-sensitive and accessing it unauthenticated would take a significant amount of effort, I am going with the speed boost

## External API

The application provides endpoints for admins to append data to Team or Match documents from outside the app (e.g., from OCR as in 2026). 
These endpoints require a valid Firebase Auth ID Token for an account with the `admin` custom claim, sent in the `Authorization` header (`Bearer <token>`). Tokens from non-admin accounts get `403 Forbidden`.

For now example API endpoints exist that just append any data passed to them to a team or match document.
### 1. Append Team Data
**Endpoint**: `POST /api/team-data/append`

Appends or merges data into a specific team's document for a given event.

**Payload**:
```json
{
  "eventId": "2026test",
  "teamId": "frc1318",
  "year": "2026",
  "target": "analytics", 
  "data": {
    "myCustomMetric": 42
  }
}
```
*Note: `target` can be "analytics" to merge into the analytics sub-object, or left out / set to "base" to merge into the root team document.*

### 2. Append Match Data
**Endpoint**: `POST /api/match-data/append`

Appends or merges data into a specific match document. (Match docs contain team entries keyed by teamId).

**Payload**:
```json
{
  "eventId": "2026test",
  "matchId": "qm1",
  "year": "2026",
  "data": {
    "frc1318": {
      "autoRoute": "mid"
    }
  }
}
```

### API Validation & Schemas
Both endpoints optionally validate the `data` payload against year-specific Zod schemas. 
You can define these in `lib/games/<year>/api.ts` (exported as `teamAppendSchema` and `matchAppendSchema`) to enforce what data external sources can append.

## Diagrams
TODO: Make slightly higher quality...
###
<img width="451" height="292" alt="SkunkworksFirebaseScouting-Overall Architecture drawio" src="https://github.com/user-attachments/assets/79e06624-d56e-4a6d-8c6a-6e95ae1fd5c2" />

### Pit Scout
<img width="765" height="293" alt="SkunkworksFirebaseScouting-Pit Scout Flow drawio" src="https://github.com/user-attachments/assets/bd2e3160-01ac-4822-ab50-768ddbdb99ed" />

### Match Scout
<img width="1084" height="291" alt="SkunkworksFirebaseScouting-Match Scout Flow drawio (1)" src="https://github.com/user-attachments/assets/94a8bb81-771c-482c-ab40-d38c8a54ca77" />


