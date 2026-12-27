# DEATHBOUND

DEATHBOUND is a premium 3v3 competitive analytics client. Phase 3 connects the Phase 2 VANTA ROSE interface to an existing Supabase PostgreSQL project while retaining the deterministic local repository for offline development.

## Data modes

- **Local demo mode** is selected when Supabase environment values are absent. Seed records and browser submissions use the versioned `deathbound.arena.v1` localStorage contract.
- **Live database mode** is selected only when both public Supabase values are valid. PostgreSQL becomes authoritative; localStorage records are never merged or presented as live data.
- A configured but unreachable or unauthorized project produces an explicit blocking connection state. It never silently falls back to mock records.

## Run locally

Requirements: Node.js 20 or newer and pnpm 11 (the repository includes `pnpm-lock.yaml`).

```bash
pnpm install
pnpm run dev
```

Without `.env.local`, the app starts in local demo mode. For live mode, follow [docs/SUPABASE_INTEGRATION.md](docs/SUPABASE_INTEGRATION.md); do not rerun the all-in-one database setup against the populated project.

Validation:

```bash
pnpm test
pnpm run lint
pnpm run build
```

## Routes

- `/` — synchronized Arena overview and recent encounter telemetry
- `/matches` and `/matches/:id` — history, match detail, and validated atomic 3v3 submission
- `/players` and `/players/:id` — directory, comparisons, derived career records, trends, and map affinity
- `/rankings` — PostgreSQL-view-backed or locally derived provisional standings
- `/analytics` — match, player, map, distribution, MVP, and elimination analysis
- `/database` — DATABASE LAB: connection status, authorized table explorer, ER relationships, curated SQL demonstrations, and insertion evidence

## Live security model

Anonymous visitors receive read-only access to explicitly designated fictional demo records and security-invoker analytical views. Browser roles have no direct write grants. An authenticated Supabase user must also be active in `public.demo_operators` before the restricted `submit_match_with_players(jsonb)` RPC accepts a write. The RPC resolves or creates players and commits one match, two teams, six participants, and finalization as one PostgreSQL transaction.

Only the project URL and publishable key belong in the browser. Never place a database password, secret key, service-role key, or privileged connection string in a Vite environment file.

## Structure

```text
database/sql/      Existing database scripts plus additive Phase 3 migration 09
docs/              Architecture, integration, live-demo, roadmap, and design notes
src/components/    Shared shell, VANTA ROSE systems, primitives, and submission UI
src/context/       Shared local/live data and interaction state
src/data/          Domain models, local repository, typed DB schema, remote adapter
src/lib/           Supabase environment validation and singleton client
src/pages/         Product routes including Database Lab
tests/             Local repository and remote mapping/configuration contract tests
```

Press `Ctrl+K` or `Cmd+K` for the command palette. Scoreboard competitors open the global dossier, and directory/ranking entries open full player profiles.
