# DEATHBOUND Data Architecture

## Repository boundary

Every product route consumes `ArenaDataContext`; presentation components do not query storage directly. The context selects one repository mode at startup:

```text
missing public Supabase config             valid public Supabase config
              |                                         |
    LocalArenaRepository                         SupabaseArenaRepository
 seed + deathbound.arena.v1                    normalized PostgreSQL rows
              |                                         |
              +--------- shared ArenaDataset -----------+
                                  |
       Overview / Matches / Players / Rankings / Analytics
```

Live mode never merges localStorage records. If the configured remote load fails, `ArenaDataBoundary` blocks product data with a clear retry state instead of showing local records under a live label.

## Actual normalized schema

| PostgreSQL relation | Primary key | Important relationships / purpose |
|---|---|---|
| `players` | `player_id` | case-insensitive unique `username`; referenced by participants and rating history |
| `maps` | `map_id` | unique `map_code` and `map_name`; referenced by matches |
| `matches` | `match_id` | unique `match_code`; FK `map_id`; immutable after `status = 'completed'` |
| `match_teams` | `team_id` | FK `match_id`; unique `(match_id, side)` and `(match_id, team_id)` |
| `match_participants` | `participant_id` | FKs to match, composite match/team, and player; unique `(match_id, player_id)` |
| `skill_tiers` | `tier_id` | bounded provisional-score ranges |
| `player_rating_history` | `rating_id` | FKs to player and match; reserved durable 0–100 score history |
| `weapons` | `weapon_id` | unique weapon catalogue |
| `match_weapon_stats` | `(participant_id, weapon_id)` | normalized participant weapon facts |

The live client currently needs the first six relations. Weapon and rating-history tables remain preserved and out of the Phase 3 UI scope.

## Domain mapping

`SupabaseArenaRepository` maps database IDs to string IDs expected by the existing React domain. `matches.match_code` remains the user-facing route identifier. The remote adapter reads normalized tables for complete encounter structure and reads `competitive_leaderboard` and `player_map_performance` for database-computed aggregates. The MVP is derived deterministically from participant K/D/A because the existing schema intentionally does not store an MVP column.

The four original analytical views remain the source of truth for career totals, match results, player-map performance, and provisional standings. Migration 09 recreates them with `security_invoker = true` so their queries obey underlying RLS. It also adds the read-only `player_match_details` JOIN view used by Database Lab.

## Atomic submission

The browser performs exactly one write call: `submit_match_with_players(p_submission jsonb)`.

1. PostgreSQL verifies `auth.uid()` belongs to an active `demo_operators` row.
2. The function validates match metadata, non-tied nonnegative scores, two arrays of exactly three players, and nonnegative integer K/D/A.
3. Each slot resolves one existing player ID or creates one missing case-insensitive username.
4. It verifies six distinct resolved players.
5. It delegates to the existing `submit_match`, which creates one draft match, two teams, and six participant rows.
6. Existing `finalize_match` verifies both teams, three members per side, six unique participants, and a winner before setting `completed`.
7. Any exception aborts the statement and rolls back every row created by the call.

Direct public table inserts/updates/deletes remain unavailable. The legacy functions remain revoked from browser roles; only the narrow wrapper RPC is executable by `authenticated`, and it independently checks the database allowlist.

## Local compatibility

`LocalArenaRepository` remains available for disconnected development. Its `deathbound.arena.v1` payload stores only browser-created players, matches, teams, and participants. Malformed or relationally invalid payloads recover to empty local additions. Local and remote adapters both produce the same `ArenaDataset`, preserving the Phase 2 screens and selectors.

## Source map

- `src/data/models.ts` — storage-neutral domain types
- `src/data/database.types.ts` — TypeScript representation of the actual PostgreSQL schema
- `src/data/repository.ts` — pure validation, local transaction, persistence, and derived selectors
- `src/data/supabaseRepository.ts` — remote reads, view mapping, pagination, evidence queries, and RPC call
- `src/context/ArenaDataContext.tsx` — mode selection, authoritative dataset, auth state, refresh, and route-facing API
- `database/sql/09_secure_frontend_integration.sql` — additive RLS/grant/view/operator/RPC migration
