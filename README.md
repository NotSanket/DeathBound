# DEATHBOUND

DEATHBOUND is a premium 3v3 competitive analytics client. Phase 3B adds authenticated, allowlisted, atomic PostgreSQL match submission to the VANTA ROSE client while preserving public Supabase reads and independent Phase 2 local demo functionality.

## Data modes

- **Local demo mode** is selected when Supabase environment values are absent. Deterministic seed records and browser submissions use the versioned `deathbound.arena.v1` localStorage contract.
- **Live Supabase mode** is selected when both public environment values are configured. PostgreSQL is authoritative for Overview, Matches, Players, Rankings, and Analytics.
- Local and remote records are never combined. If a configured remote project cannot be read, the client shows a blocking connection error instead of presenting local records as live data.
- Live public reads do not require authentication. The existing submission form is enabled only for a signed-in account with an active `demo_operators` row.
- Live submission calls one secured PostgreSQL RPC and reloads the authoritative remote dataset. It never writes a supposedly live result to localStorage.

## Run locally

Requirements: Node.js 20 or newer and pnpm 11.

```bash
pnpm install
pnpm run dev
```

Without `.env.local`, the client starts in local demo mode. Follow [docs/SUPABASE_INTEGRATION.md](docs/SUPABASE_INTEGRATION.md) to enable live reads, apply migration 10, and authorize the faculty-demo operator. Do not rerun the all-in-one initialization script against the populated project.

Validation:

```bash
pnpm test
pnpm run lint
pnpm run build
```

## Routes

- `/` — synchronized Arena overview and recent encounter telemetry
- `/matches` and `/matches/:id` — searchable history, complete match detail, local submission, and authorized live submission
- `/players` and `/players/:id` — directory, comparison, derived careers, trends, and map affinity
- `/rankings` — PostgreSQL-view-backed or locally derived provisional standings
- `/analytics` — match, player, map, distribution, MVP, and elimination analysis

## Security boundary

The browser receives only the Supabase Project URL and publishable key. Migration `database/sql/09_live_read_access.sql` supplies RLS-constrained public reads. Migration `database/sql/10_secure_match_submission.sql` adds the database-managed operator allowlist and grants `authenticated` access to one hardened `SECURITY DEFINER` RPC. The RPC verifies `auth.uid()` and active authorization before writing. Browser roles retain no direct insert, update, or delete privileges.

Never place a database password, service-role key, secret key, or privileged connection string in a Vite environment file.

## Structure

```text
database/sql/      Original schema/data scripts plus additive Phase 3A/3B migrations
docs/              Architecture, integration, roadmap, and design notes
src/components/    Shared shell, Arena systems, primitives, login, and submission UI
src/context/       Central local/live data and operator-session boundary
src/data/          Domain models, local repository, typed schema, and Supabase adapter
src/lib/           Supabase environment validation and Auth-enabled singleton client
src/pages/         Overview, Matches, Players, Rankings, and Analytics
tests/             Local repository, remote mapping, transaction, and SQL security tests
```

Press `Ctrl+K` or `Cmd+K` for the command palette. Scoreboard competitors open the global dossier, and directory/ranking entries open full player profiles.
