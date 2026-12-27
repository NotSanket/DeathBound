# DEATHBOUND

DEATHBOUND is a premium 3v3 competitive analytics client. Phase 3A connects the existing VANTA ROSE interface to an existing Supabase PostgreSQL project for secure, read-only gameplay data while preserving Phase 2 local demo functionality.

## Data modes

- **Local demo mode** is selected when Supabase environment values are absent. Deterministic seed records and browser submissions use the versioned `deathbound.arena.v1` localStorage contract.
- **Live Supabase mode** is selected when both public environment values are configured. PostgreSQL is authoritative for Overview, Matches, Players, Rankings, and Analytics.
- Local and remote records are never combined. If a configured remote project cannot be read, the client shows a blocking connection error instead of presenting local records as live data.
- Live database writes are intentionally disabled in Phase 3A. The Matches submission screen states: **Database match submission is being configured.**

## Run locally

Requirements: Node.js 20 or newer and pnpm 11.

```bash
pnpm install
pnpm run dev
```

Without `.env.local`, the client starts in local demo mode. Follow [docs/SUPABASE_INTEGRATION.md](docs/SUPABASE_INTEGRATION.md) to enable live reads. Do not rerun the all-in-one initialization script against the populated project.

Validation:

```bash
pnpm test
pnpm run lint
pnpm run build
```

## Routes

- `/` — synchronized Arena overview and recent encounter telemetry
- `/matches` and `/matches/:id` — searchable history, complete match detail, and local-only match submission
- `/players` and `/players/:id` — directory, comparison, derived careers, trends, and map affinity
- `/rankings` — PostgreSQL-view-backed or locally derived provisional standings
- `/analytics` — match, player, map, distribution, MVP, and elimination analysis

## Security boundary

The browser receives only the Supabase Project URL and publishable key. Migration `database/sql/09_live_read_access.sql` grants `SELECT` access to designated fictional records, filters encounters to `completed` through RLS, and exposes the four existing analytical views with invoker security. Browser roles retain no insert, update, delete, or function-based submission capability.

Never place a database password, service-role key, secret key, or privileged connection string in a Vite environment file.

## Structure

```text
database/sql/      Original schema/data scripts plus additive Phase 3A read migration
docs/              Architecture, integration, roadmap, and design notes
src/components/    Shared shell, Arena systems, primitives, and local submission UI
src/context/       Central local/live data-mode boundary
src/data/          Domain models, local repository, typed schema, remote read adapter
src/lib/           Supabase environment validation and singleton client
src/pages/         Overview, Matches, Players, Rankings, and Analytics
tests/             Local repository, remote mapping, and SQL security contract tests
```

Press `Ctrl+K` or `Cmd+K` for the command palette. Scoreboard competitors open the global dossier, and directory/ranking entries open full player profiles.
