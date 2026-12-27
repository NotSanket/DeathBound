# DEATHBOUND Data Architecture

## Central repository boundary

Every route consumes `ArenaDataContext`; presentation components do not query storage directly. The context selects exactly one source at startup:

```text
no valid public Supabase configuration      valid public Supabase configuration
                  |                                        |
       LocalArenaRepository                      SupabaseArenaRepository
    seed + deathbound.arena.v1                 PostgreSQL rows + one RPC
                  |                                        |
                  +--------- ArenaDataset -----------------+
                                      |
          Overview / Matches / Players / Rankings / Analytics
```

In live mode PostgreSQL is authoritative. LocalStorage records are not loaded into, appended to, or displayed with the remote dataset. If a live request fails, `ArenaDataBoundary` shows the database error and retry action; it does not fall back to seed records.

## PostgreSQL schema

| Relation | Primary key | Important relationships / purpose |
|---|---|---|
| `players` | `player_id` | case-insensitive unique username; referenced by participants and rating history |
| `maps` | `map_id` | unique `map_code` and `map_name`; referenced by matches |
| `matches` | `match_id` | unique `match_code`; FK `map_id`; draft/completed lifecycle |
| `match_teams` | `team_id` | FK `match_id`; unique `(match_id, side)` and `(match_id, team_id)` |
| `match_participants` | `participant_id` | FKs to match, composite match/team, and player; unique `(match_id, player_id)` |
| `skill_tiers` | `tier_id` | bounded provisional-score ranges |
| `player_rating_history` | `rating_id` | FKs to player and match; durable 0–100 score history |
| `weapons` | `weapon_id` | unique weapon catalogue |
| `match_weapon_stats` | `(participant_id, weapon_id)` | participant weapon facts |
| `demo_operators` | `user_id` | Phase 3B faculty-managed allowlist linked to `auth.users`; added by migration 10 |

The client reads players, maps, completed matches, teams, participants, and tiers. Weapon and rating-history records remain preserved and outside this delivery slice.

## Live mapping

`SupabaseArenaRepository` reads the five normalized gameplay relations plus `skill_tiers`, `competitive_leaderboard`, and `player_map_performance`. Numeric database IDs map to the existing string-based React domain, while `matches.match_code` remains the route identifier.

Career statistics and provisional standings come from existing SQL views. Map performance uses the existing aggregate view and supplements assists from normalized participant rows because that view does not expose assists. MVP is deterministically derived from participant K/D/A because the existing schema has no MVP column.

Migration `09_live_read_access.sql` recreates all four analytical views with `security_invoker = true`, so their queries obey underlying RLS and caller grants.

## Read and write security model

- `anon` and `authenticated` receive `SELECT` only on the required fictional demo relations.
- Matches are readable only when `status = 'completed'`; team and participant policies require a visible completed parent match.
- Analytical views execute with invoker security.
- Gameplay tables expose no direct browser writes.
- `demo_operators` is readable only by the matching authenticated user and is writable only through privileged SQL administration.
- `authenticated` may execute only the existing-signature `submit_match` RPC. `anon` and `PUBLIC` remain revoked.
- `submit_match` is a fixed-search-path `SECURITY DEFINER` boundary that checks `auth.uid()` against an active allowlist row before resolving players or inserting records.
- The function creates or resolves players, inserts the normalized draft, and calls the existing `finalize_match`; any failure rolls the full PostgreSQL statement back.
- `finalize_match` and integrity-trigger functions remain revoked as direct browser RPCs.

The UI tracks the Supabase Auth session to expose sign-in, sign-out, and operator status, but database authorization never relies on UI state.

## Local compatibility

`LocalArenaRepository` remains unchanged for disconnected development. Its `deathbound.arena.v1` payload stores only browser-created players, matches, teams, and participants. The local transaction validates the entire candidate dataset before persistence and safely recovers from malformed storage.

## Source map

- `src/data/models.ts` — storage-neutral domain types
- `src/data/database.types.ts` — typed representation of the PostgreSQL tables, views, and RPC
- `src/data/repository.ts` — local persistence, validation, aggregation, and selectors
- `src/data/supabaseRepository.ts` — remote reads, domain mapping, and the single RPC call
- `src/context/ArenaDataContext.tsx` — centralized mode selection, connection/auth state, submission, and route-facing dataset
- `database/sql/09_live_read_access.sql` — additive Phase 3A grants, policies, and invoker-security views
- `database/sql/10_secure_match_submission.sql` — additive Phase 3B allowlist and atomic authenticated submission boundary
