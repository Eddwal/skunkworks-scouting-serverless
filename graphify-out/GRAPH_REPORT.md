# Graph Report - skunkworks-scouting  (2026-12-16)

## Corpus Check
- Corpus is ~36,141 words - fits in a single context window. You may not need a graph.

## Summary
- 757 nodes · 2434 edges · 32 communities (26 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 42 edges (avg confidence: 0.84)
- Token cost: 80,200 input · 0 output

## Community Hubs (Navigation)
- User Management & Login UI
- Scouting Form Components
- Admin Server Actions & RBAC
- Dashboard & Scout Submission
- Pre-Match & Team Viewer
- Events, TBA & Data APIs
- Root Layout & Theming
- Seed & Codegen Scripts
- Dev Dependencies
- Runtime Dependencies
- README Architecture Docs
- 2027 Game Config
- Shadcn Config
- 2026 Game Config
- TypeScript Config
- Base Match Schemas
- 2025 Game Config
- Base Pit Schemas
- Service Worker (Serwist)
- Pre-Match Stat Widgets
- NPM Scripts
- Append API Schemas
- Game Config Types
- ESLint Config
- Allowed Install Scripts
- App Hosting Emulator Env
- App Hosting Config
- Tailwind Merge
- MSW Config
- PostCSS Config

## God Nodes (most connected - your core abstractions)
1. `cn()` - 102 edges
2. `react` - 55 edges
3. `Button()` - 41 edges
4. `Label()` - 38 edges
5. `next` - 31 edges
6. `FormComponentProps` - 30 edges
7. `react-hook-form` - 29 edges
8. `zod` - 26 edges
9. `TeamViewerClient()` - 24 edges
10. `GlobalNav()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `POST` --calls--> `getGameConfig()`  [EXTRACTED]
  app/api/match-data/append/route.ts → lib/games/index.ts
- `POST` --calls--> `getGameConfig()`  [EXTRACTED]
  app/api/team-data/append/route.ts → lib/games/index.ts
- `DashboardPageContent()` --calls--> `useAuth()`  [EXTRACTED]
  app/(app)/dashboard/page.tsx → hooks/use-auth.tsx
- `AppLayout()` --calls--> `GlobalNav()`  [EXTRACTED]
  app/(app)/layout.tsx → components/global-nav.tsx
- `ActionCell()` --calls--> `Button()`  [EXTRACTED]
  app/(app)/manage-users/columns.tsx → components/ui/button.tsx

## Import Cycles
- 2-file cycle: `lib/firebase/converters.ts -> lib/games/types.ts -> lib/firebase/converters.ts`

## Hyperedges (group relationships)
- **New game year implementation workflow** — readme_generate_year_script, readme_per_year_game_module, readme_zod_schemas, readme_team_viewer, readme_standings_leaderboard, readme_processanalytics, readme_game_configs_registry [EXTRACTED 1.00]
- **External append API (auth + optional schema validation)** — readme_append_team_data_api, readme_append_match_data_api, readme_firebase_auth_id_token, readme_api_append_schemas [EXTRACTED 1.00]

## Communities (32 total, 6 thin omitted)

### Community 0 - "User Management & Login UI"
Cohesion: 0.06
Nodes (66): ActionCell(), getColumns(), ActionCell(), getScoutColumns(), LoginPage(), GlobalNav(), LoginForm(), LoginFormValues (+58 more)

### Community 1 - "Scouting Form Components"
Cohesion: 0.08
Nodes (53): BaseAutoForm(), BaseAutoFormProps, BaseEndgameForm(), BaseEndgameFormProps, BaseTeleopForm(), BaseTeleopFormProps, BasePitScoutCapabilities(), BasePitScoutCapabilitiesProps (+45 more)

### Community 2 - "Admin Server Actions & RBAC"
Cohesion: 0.13
Nodes (45): importTbaEvent(), deleteEvent(), createUser(), deleteUser(), demoteUser(), getUsers(), makeUserAdmin(), promoteUser() (+37 more)

### Community 3 - "Dashboard & Scout Submission"
Cohesion: 0.12
Nodes (41): ScoutData, AppCard(), DashboardPage(), DashboardPageContent(), baseFormSchema, MatchScoutFormContent(), PitScoutPage(), baseSchema (+33 more)

### Community 4 - "Pre-Match & Team Viewer"
Cohesion: 0.12
Nodes (40): Match, PreMatchDashboard(), StatBox(), TeamViewerClient(), DriveTrain(), AllianceRadarChart(), BaseTeamCard(), TeamCard() (+32 more)

### Community 5 - "Events, TBA & Data APIs"
Cohesion: 0.09
Nodes (23): ScoutLeaderboardEntry, POST, POST, AppLayout(), getCachedEvents, getCachedScouts, getCachedTeams, metadata (+15 more)

### Community 6 - "Root Layout & Theming"
Cohesion: 0.09
Nodes (26): fontMono, ibmPlexSans, metadata, RootLayout(), spaceGroteskHeading, viewport, AuthGuard(), PUBLIC_ROUTES (+18 more)

### Community 7 - "Seed & Codegen Scripts"
Cohesion: 0.09
Nodes (22): args, db, __dirname, envPath, __filename, __dirname, __filename, db (+14 more)

### Community 8 - "Dev Dependencies"
Cohesion: 0.09
Nodes (29): devDependencies, mockdate@^3.0.5, prettier@^3.8.3, prettier-plugin-tailwindcss@^0.8.0, tailwindcss@^4, @tailwindcss/postcss@^4, @types/node@^20, @types/react@^19 (+21 more)

### Community 9 - "Runtime Dependencies"
Cohesion: 0.07
Nodes (30): dependencies, @base-ui/react@^1.6.0, browser-image-compression@^2.0.2, clsx@^2.1.1, firebase@^12.16.0, firebase-admin@^14.2.0, @hookform/resolvers@^5.4.0, html5-qrcode@^2.3.8 (+22 more)

### Community 10 - "README Architecture Docs"
Cohesion: 0.09
Nodes (21): teamAppendSchema / matchAppendSchema (lib/games/<year>/api.ts), POST /api/match-data/append, POST /api/team-data/append, AuthGuard, Base form wrappers (BasePitScoutRobot, BaseAutoForm), Demo event seed script (scripts/add-demo-event.mjs), Firebase Auth ID Token (Bearer), Firebase Local Emulators (App Hosting, Auth, Storage, Firestore) (+13 more)

### Community 11 - "2027 Game Config"
Cohesion: 0.15
Nodes (14): calculateMatchPoints(), processAnalytics(), analyticsSchema, autoSchema, endgameSchema, teleopSchema, capabilitiesSchema, robotSchema (+6 more)

### Community 12 - "Shadcn Config"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 13 - "2026 Game Config"
Cohesion: 0.15
Nodes (17): CapabilityViewerRow(), YesNoBadge(), calculateMatchPoints(), processAnalytics(), matchAppendSchema, teamAppendSchema, AnalyticsData2026, analyticsSchema (+9 more)

### Community 14 - "TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 15 - "Base Match Schemas"
Cohesion: 0.25
Nodes (11): baseAutoSchema, baseEndgameSchema, baseMatchSetupSchema, baseTeleopSchema, baseAnalyticsSchema, baseRobotSchema, getTeamDataConverter(), getTeamDataSchema() (+3 more)

### Community 16 - "2025 Game Config"
Cohesion: 0.25
Nodes (13): processAnalytics(), AnalyticsData2025, analyticsSchema, autoSchema, endgameSchema, MatchData2025, teleopSchema, capabilitiesSchema (+5 more)

### Community 17 - "Base Pit Schemas"
Cohesion: 0.23
Nodes (10): baseCapabilitiesSchema, baseRobotSchema, canOnlySchema, capRowSchema, dimensionsSchema, driveTrainSchema, CapabilityBadge(), ReefscapeCapabilitiesBadge() (+2 more)

### Community 18 - "Service Worker (Serwist)"
Cohesion: 0.18
Nodes (8): serwist, WorkerGlobalScope, nextConfig, withSerwist, serwist@^9.5.12, @serwist/next@^9.5.12, serwist, @serwist/next

### Community 19 - "Pre-Match Stat Widgets"
Cohesion: 0.33
Nodes (8): StatWithRank(), StatWithRankProps, getRankValues(), ReefscapeStats(), SmallStat(), getRankValues(), RebuiltStats(), SmallStat()

### Community 20 - "NPM Scripts"
Cohesion: 0.20
Nodes (10): scripts, build, dev, emulators, format, generate-year, lint, seed-demo-event (+2 more)

### Community 21 - "Append API Schemas"
Cohesion: 0.33
Nodes (6): matchAppendSchema, teamAppendSchema, matchAppendSchema, teamAppendSchema, baseSchema, zod

### Community 22 - "Game Config Types"
Cohesion: 0.29
Nodes (8): AllianceRadarChartProps, BaseTeamCardProps, TeamCardProps, TeamData, GameConfig, PreMatchConfig, StandingsConfig, TeamViewerConfig

### Community 23 - "ESLint Config"
Cohesion: 0.25
Nodes (7): eslintConfig, eslint@^9, eslint-config-next@16.2.6, eslint-plugin-storybook@^10.5.4, eslint, eslint-config-next, eslint-plugin-storybook

### Community 24 - "Allowed Install Scripts"
Cohesion: 0.40
Nodes (5): allowScripts, @firebase/util@1.15.1, protobufjs@7.6.5, sharp@0.34.5, unrs-resolver@1.12.2

### Community 25 - "App Hosting Emulator Env"
Cohesion: 0.50
Nodes (3): env, value, variable

## Knowledge Gaps
- **7 isolated node(s):** `Base form wrappers (BasePitScoutRobot, BaseAutoForm)`, `Standings leaderboard (calculateStandings)`, `Demo event seed script (scripts/add-demo-event.mjs)`, `The Blue Alliance API`, `processAnalytics (lib/games/<year>/analytics.ts)` (+2 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 162 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Pre-Match & Team Viewer` to `User Management & Login UI`, `Scouting Form Components`, `Admin Server Actions & RBAC`, `Dashboard & Scout Submission`, `Events, TBA & Data APIs`, `Root Layout & Theming`, `Dev Dependencies`, `Runtime Dependencies`, `Pre-Match Stat Widgets`?**
  _High betweenness centrality (0.105) - this node is a cross-community bridge._
- **What connects `Base form wrappers (BasePitScoutRobot, BaseAutoForm)`, `Standings leaderboard (calculateStandings)`, `Demo event seed script (scripts/add-demo-event.mjs)` to the rest of the system?**
  _7 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `User Management & Login UI` be split into smaller, more focused modules?**
  _Cohesion score 0.05851619644723093 - nodes in this community are weakly interconnected._
- **Why does `cn()` connect `User Management & Login UI` to `Scouting Form Components`, `Admin Server Actions & RBAC`, `Dashboard & Scout Submission`, `Pre-Match & Team Viewer`, `Root Layout & Theming`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Should `Scouting Form Components` be split into smaller, more focused modules?**
  _Cohesion score 0.08179271708683473 - nodes in this community are weakly interconnected._
- **Why does `firebase-admin` connect `Events, TBA & Data APIs` to `Dev Dependencies`, `Runtime Dependencies`, `Seed & Codegen Scripts`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Should `Admin Server Actions & RBAC` be split into smaller, more focused modules?**
  _Cohesion score 0.1256575102279369 - nodes in this community are weakly interconnected._