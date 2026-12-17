# Skunkworks Scouting App
[Temporary Dev Server Link](https://skunkworks-scouting-webapp--skunkworks-scouting.us-central1.hosted.app)


Test User Username: test@test.com
Test User Password: test123

Admin Test User Username: admin@test.com
Admin Test User Password: test1234

## Preparing tablets for a competition
Tablets can scout with no internet, but each one has to download the event first. Do this on Wi-Fi that really works (pits, hotel, school):

1. **Open the app in Chrome and install it**: menu → *Add to Home screen*. Use the same web address on every tablet, because everything stored belongs to that address.
2. **Open it from the home screen and sign in.** The first sign-in needs internet.
3. **Pick the event** in the top bar.
4. **Tap "Get ready for offline"** on the Dashboard, and wait for the green **Offline ready**. If it lists a problem, it also says what to do. If it says *New version available*, tap **Update** first.
5. **Test it**: turn on airplane mode, close the app, and open Match Scout from the home screen. The event, scouts and matches should all be there.

The icon in the top bar shows the same status on every page. Tap **Get ready for offline** again whenever the schedule changes, for example when playoff matches are added.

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

### Overall Architecture
```mermaid
flowchart LR
    subgraph Devices["Scouting tablets / phones"]
        UI["Next.js client<br/>(React, PWA service worker)"]
        LS[("localStorage<br/>saved QR codes,<br/>active scout & event")]
        UI <--> LS
    end

    subgraph AppHosting["Firebase App Hosting (Next.js server)"]
        RSC["Server Components<br/>cached with unstable_cache<br/>(tags: events, scouts, standings)"]
        SA["Server Actions<br/>(upload, scouts, events, RBAC)"]
        API["API routes<br/>/api/team-data/append<br/>/api/match-data/append"]
    end

    AUTH["Firebase Auth<br/>admin custom claim"]
    FS[("Cloud Firestore<br/>events / matches / teams /<br/>scoutStats / scouts")]
    ST[("Cloud Storage<br/>pit robot photos")]
    TBA["The Blue Alliance API"]
    EXT["External tools<br/>(e.g. OCR)"]

    UI -- "sign in" --> AUTH
    UI -- "page requests + ID token cookie" --> RSC
    UI -- "calls" --> SA
    UI -- "live reads (matches, teams)<br/>pit scouting writes" --> FS
    UI -- "photo upload" --> ST
    EXT -- "Bearer token (admin)" --> API
    RSC -- "Admin SDK reads" --> FS
    SA -- "Admin SDK writes" --> FS
    SA -- "verify token / claims" --> AUTH
    SA -- "import event" --> TBA
    API -- "Admin SDK writes" --> FS
```

### Authentication & Permissions
Accounts are **admin-created only** (self sign-up is disabled in Firebase Auth). Any signed-in account is a team member; admins also have the `admin` custom claim.

```mermaid
flowchart TD
    REQ["Incoming request"] --> KIND{"Entry point"}

    KIND -- "Page" --> AG["AuthGuard (client)<br/>redirects to /login if signed out"]
    AG --> ADM_PAGE{"/manage-users?"}
    ADM_PAGE -- "yes" --> AAG["AdminAuthGuard (server)<br/>verifyAdmin()"]
    ADM_PAGE -- "no" --> PAGE["Render page"]

    KIND -- "Server Action" --> ACT{"Which action?"}
    ACT -- "upload match, leaderboard,<br/>revalidate dashboards" --> MEMBER["Verify ID token<br/>(requireSignedIn / verifyIdToken)"]
    ACT -- "users, scouts roster,<br/>import / delete event, TBA" --> ADMIN["verifyAdmin() or<br/>token.admin == true"]

    KIND -- "API route" --> WA["withAuth({ requireAdmin: true })<br/>401 no/invalid token, 403 not admin"]

    KIND -- "Direct Firestore / Storage<br/>(client SDK)" --> RULES["Security rules<br/>read: signed in<br/>write: pit fields on team docs,<br/>pit photos (images under 10 MB)"]
```

| Capability | Anonymous | Member | Admin |
|---|:---:|:---:|:---:|
| View dashboards, schedule, standings | | ✅ | ✅ |
| Submit match / pit scouting | | ✅ | ✅ |
| Write analytics, matches, events, roster directly | | | (server only) |
| Manage users and scout roster | | | ✅ |
| Import / delete events from TBA | | | ✅ |
| External append API | | | ✅ |

### Event Setup (TBA Import)
```mermaid
sequenceDiagram
    actor Admin
    participant UI as Schedule page
    participant SA as importTbaEvent (Server Action)
    participant TBA as The Blue Alliance
    participant FS as Firestore

    Admin->>UI: Enter event key (e.g. 2026wasam)
    UI->>SA: importTbaEvent(eventKey, idToken)
    SA->>SA: Verify token has admin claim
    SA->>TBA: GET event, matches, teams
    TBA-->>SA: Event, schedule, team list
    SA->>FS: Batch write events/{eventId}<br/>matches/{matchKey} (red/blue teams, time)<br/>teams/{teamNumber}
    SA->>SA: revalidateTag('events'), revalidatePath
    SA-->>UI: Done. Event appears in the nav picker
```

### Pit Scout
```mermaid
sequenceDiagram
    actor Scout
    participant Form as Pit Scout form
    participant ST as Cloud Storage
    participant FS as Firestore
    participant SA as revalidateDashboards
    participant Cache as Next.js cache

    Scout->>Form: Pick team from the event's list
    Scout->>Form: Robot specs + capabilities<br/>(Zod: base pit schema + year schema)
    Scout->>Form: Take photo (compressed to ~1 MB)
    Form->>ST: Upload events/{eventId}/pitScout/{team}.{ext}
    ST-->>Form: Download URL
    Form->>FS: setDoc(teams/{team}, pit fields, merge)<br/>rules allow pit fields only
    Form->>SA: revalidateDashboards() (signed in)
    SA->>Cache: Expire team-viewer, standings,<br/>pre-match pages
```

### Match Scout
Scouts can submit straight to the database, or save a QR code when offline and upload it later (from the same device, or by scanning it on another device). Uploads are **idempotent**: the same team and match is only ever counted once.

```mermaid
sequenceDiagram
    actor Scout
    participant Form as Match Scout form
    participant LS as localStorage
    participant SA as uploadMatchScoutData
    participant FS as Firestore
    participant Game as lib/games/{year}
    participant Cache as Next.js cache

    Scout->>Form: Pick match, then team (or substitute)
    Scout->>Form: Auto, teleop, endgame<br/>(Zod: base match schema + year schema)
    alt Online
        Form->>SA: Submit to database (data, idToken)
    else Offline
        Form->>LS: Save to QR code
        Note over Form,LS: Later: "Upload All" from saved codes,<br/>or scan the QR on another device
        LS->>SA: Upload (data, idToken)
    end
    SA->>SA: Verify ID token
    SA->>FS: Read scouts/{scoutId} (roster name)
    rect rgba(127,127,127,0.12)
    Note over SA,FS: Firestore transaction
    SA->>FS: Read matches/{matchKey} and teams/{team}
    alt Team already in this match doc
        SA-->>Form: { duplicate: true }. Nothing written
    else New report
        SA->>FS: Merge raw report into matches/{matchKey}.{team}
        SA->>SA: Base analytics (matchCount, fouls, uptime, notes)
        SA->>Game: processAnalytics() + calculateMatchPoints()
        Game-->>SA: Year-specific totals, averages, matchHistory
        SA->>FS: teams/{team}.analytics
        SA->>FS: scoutStats/{scoutId} += 1 (roster scouts only)
    end
    end
    SA->>Cache: Expire dashboards + scoutStats-{eventId}
```

### Viewing Data (Dashboards & Caching)
```mermaid
flowchart LR
    FS[("Firestore")]

    subgraph Server["Next.js server (cached)"]
        L["App layout<br/>events + scouts<br/>tags: events, scouts"]
        TV["Team Viewer<br/>teams of event<br/>tag: events"]
        SD["Standings<br/>calculateStandings()<br/>tags: events, standings"]
        LB["Scout leaderboard<br/>tag: scoutStats-{eventId}"]
    end

    subgraph Client["Browser (live listeners)"]
        SCH["Schedule<br/>matches ordered by time"]
        PM["Pre-Match Dashboard<br/>matches + teams"]
        MS["Match Scout<br/>match picker"]
    end

    FS -- "Admin SDK" --> L & TV & SD & LB
    FS -- "onSnapshot (rules: signed in)" --> SCH & PM & MS
    W["Writes: match upload, pit scout,<br/>event import, roster changes"] -. "revalidateTag / revalidatePath" .-> Server
```

Server-rendered pages are cached until a write expires their tag, so the tablets don't hit Firestore on every view. Pages that need live data subscribe from the browser instead.

### Adding a Game Year
```mermaid
flowchart LR
    CMD["npm run generate-year 2027 'Game Name'"] --> CHK{"lib/games/2027<br/>exists?"}
    CHK -- "yes" --> STOP["Exit 1. Existing year<br/>is never overwritten"]
    CHK -- "no" --> GEN["Scaffold schemas, forms,<br/>analytics, standings, viewer,<br/>pre-match, api.ts"]
    GEN --> REG["Register in GAME_CONFIGS<br/>(lib/games/index.ts)"]
    REG --> IMPL["You implement:<br/>schemas → forms → processAnalytics<br/>→ team viewer → standings"]
```
