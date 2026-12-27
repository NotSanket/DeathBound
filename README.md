# DEATHBOUND

Phase 2 **ARENA EXPANSION** frontend for a fictional 3v3 competitive FPS analytics ecosystem. The client extends the VANTA ROSE visual system across a searchable match archive, atomic local match submission, player directory and profiles, head-to-head comparison, rankings, and interactive analytics.

The project remains frontend-only. Seeded and user-submitted records share one normalized in-browser data model; local submissions persist under the versioned `deathbound.arena.v1` key and can be reset from the Matches screen. No Supabase project, authentication, server, or deployment is included.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`).

Validation:

```bash
npm test
npm run lint
npm run build
```

## Implemented routes

- `/` — synchronized Arena overview and recent encounter telemetry
- `/matches` — searchable/filterable archive and validated six-player submission flow
- `/matches/:id` — complete team, participant, score, MVP, and map record
- `/players` — searchable directory and two-player comparison
- `/players/:id` — derived career statistics, trend, map affinity, and match history
- `/rankings` — top-three podium and sortable/filterable full leaderboard
- `/analytics` — global match, player, map, distribution, MVP, and elimination analysis

## Data flow

```text
deterministic seed records + validated local records
                    |
              shared repository
                    |
   selectors / aggregates / leaderboard / trends
                    |
 overview + matches + players + rankings + analytics
```

Every completed match has exactly two teams, three unique participants per team, one deterministic MVP, and nonnegative integer K/D/A values. Career totals and rankings are always derived from participant records rather than stored separately. See `docs/DATA_ARCHITECTURE.md` for the future PostgreSQL mapping.

## Structure

```text
src/
  components/       Shared shell, Arena systems, Phase 2 primitives, submission UI
  context/          Shared repository-backed data and Blacksite interaction state
  data/             Domain models, deterministic seeds, validation, selectors, storage
  pages/            Overview, Matches, Players, Rankings, and Analytics routes
  App.tsx            Route map and providers
  styles.css         VANTA ROSE foundation
  phase2.css         Phase 2 responsive route layer
tests/               Repository, validation, derivation, filtering, and persistence tests
docs/                Design system, roadmap, and data architecture
```

## VANTA ROSE controls

- Press `Ctrl+K` or `Cmd+K` to search routes, competitors, match records, and interface commands.
- Select any scoreboard competitor to open the global player dossier.
- Use the Arena arrows or archive strip to switch matches.
- Use **Focus** in the command strip to isolate the selected match.
- Use **Reset local data** on Matches to remove browser-submitted records and restore the deterministic seed state.
