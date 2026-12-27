# DEATHBOUND Data Architecture

## Phase 2 repository

All screens read one `ArenaDataset` composed of deterministic seed records plus validated local records. `LocalArenaRepository` is the current persistence adapter; selectors and transactions remain storage-agnostic so Phase 3 can replace it with a Supabase implementation.

The browser payload is versioned as `deathbound.arena.v1`. It stores only locally created players, matches, teams, and participant rows. At startup those records are validated against the seed dataset before they are merged. Missing, malformed, incompatible, or relationally invalid payloads safely fall back to an empty local dataset.

## Normalized entities

| TypeScript entity | Phase 3 PostgreSQL table | Key and relationship intent |
|---|---|---|
| `Player` | `players` | `id` primary key; unique case-insensitive username |
| `ArenaMap` | `arena_maps` | map identifier/name primary key with code, sector, and configuration metadata |
| `Match` | `matches` | `id` primary key; map and MVP foreign keys; played time and positive duration |
| `MatchTeam` | `match_teams` | primary key `id`; match foreign key; unique `(match_id, side)`; nonnegative score; victory/defeat result |
| `MatchParticipant` | `match_participants` | composite uniqueness `(match_id, player_id)`; match, team, and player foreign keys; nonnegative integer K/D/A checks |
| `TierDefinition` | `skill_tiers` | stable tier key, rating threshold, description, and display metadata |
| `RatingHistory` | `rating_history` | primary key `id`; player and match foreign keys; rating, timestamp, and provisional/ranked source |

## Transaction boundaries

A completed-match write is atomic:

1. Validate match identity, map, time, duration, team names, final non-tied score, and all K/D/A values.
2. Resolve six distinct existing or new player identities.
3. Create exactly two match-team records and three participant records for each team.
4. Derive the winner from the score and MVP from `kills * 2 + assists - deaths`, with player ID as the deterministic tie-breaker.
5. Validate the complete candidate dataset before replacing the persisted local payload.

Phase 3 should perform these steps inside one PostgreSQL transaction, preferably behind a typed RPC or server-owned function. Constraints should reject partial, duplicated, or cross-match team references even if the client is bypassed.

## Derived data

Career totals, K/D, KDA, win rate, average kills, provisional rating, tier, ranking position, cumulative trends, map performance, MVP frequency, distributions, and dashboards are derived views. They are not independently editable facts.

In Phase 3, frequently requested aggregates may become SQL views or materialized views after measurement. `rating_history` becomes durable only when the Phase 5 ranking model is finalized; Phase 2 trend points are deterministic projections from match chronology.

## Migration boundary

The future Supabase adapter should implement the same repository responsibilities: load a coherent dataset, submit one validated completed-match transaction, and reset or invalidate development data only in explicitly non-production contexts. React pages must continue consuming the shared context/selectors instead of querying tables directly.
