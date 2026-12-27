# DEATHBOUND — relational model and review notes

## ER diagram

```mermaid
erDiagram
    PLAYERS ||--o{ MATCH_PARTICIPANTS : plays
    MAPS ||--o{ MATCHES : hosts
    MATCHES ||--|{ MATCH_TEAMS : contains
    MATCHES ||--|{ MATCH_PARTICIPANTS : records
    MATCH_TEAMS ||--|{ MATCH_PARTICIPANTS : consists_of
    PLAYERS ||--o{ PLAYER_RATING_HISTORY : receives
    MATCHES ||--o{ PLAYER_RATING_HISTORY : generates
    MATCH_PARTICIPANTS ||--o{ MATCH_WEAPON_STATS : includes
    WEAPONS ||--o{ MATCH_WEAPON_STATS : used_in

    PLAYERS {
      bigint player_id PK
      text username UK
      timestamptz joined_at
    }
    MAPS {
      bigint map_id PK
      text map_code UK
      text map_name UK
    }
    MATCHES {
      bigint match_id PK
      text match_code UK
      bigint map_id FK
      text status
    }
    MATCH_TEAMS {
      bigint team_id PK
      bigint match_id FK
      text side
      integer score
    }
    MATCH_PARTICIPANTS {
      bigint participant_id PK
      bigint match_id FK
      bigint team_id FK
      bigint player_id FK
      integer kills
      integer deaths
      integer assists
    }
    PLAYER_RATING_HISTORY {
      bigint rating_id PK
      bigint player_id FK
      bigint match_id FK
    }
    WEAPONS {
      bigint weapon_id PK
      text weapon_code UK
    }
    MATCH_WEAPON_STATS {
      bigint participant_id PK,FK
      bigint weapon_id PK,FK
      integer kills
    }
```

Note: Mermaid `|{` is a conceptual **completed match** cardinality. The SQL schema allows a draft match to be assembled incrementally and the `finalize_match` function enforces *exactly two teams, three players each* before completion.

## What to say to the faculty

> "Our frontend collects a single 3v3 match. The database stores it across normalized relations: one `matches` row, two `match_teams` rows, and six `match_participants` rows, referencing six `players` and one `maps` row. `submit_match` and `finalize_match` validate the structure and complete it as one atomic PostgreSQL statement. Player lifetime performance is not manually updated; SQL views compute it from match participants."

## Show it in this order (5 minutes)

1. Supabase Table Editor → select `players`, `matches`, `match_teams`, `match_participants` and show primary/foreign keys.
2. SQL Editor → run JOIN query [B] from `05_faculty_queries.sql`. Explain each join.
3. SQL Editor → run career-stat view query [C] and leaderboards [D]. Explain `SUM`, `COUNT`, `CASE`, `GROUP BY` and `ROW_NUMBER`.
4. SQL Editor → run `06_integrity_test.sql`. Explain duplicate participants, unique constraints, and transaction rollback.
5. SQL Editor → run `07_submit_demo_match.sql`. Show the inserted row in `matches`, the two related teams, six related participants, and that the views now report updated statistics.
6. Optionally run query [K] with `EXPLAIN ANALYZE` to discuss query planning and indexes. Don't claim the index is always chosen for small seed datasets.

## How normalization is actually used

- **1NF:** `match_participants` has one row per player participation, with atomic `kills`, `deaths`, and `assists`. No comma-separated players or repeating `player1/player2/player3` columns.
- **2NF:** Each table represents its own entity; player-specific attributes are kept in `players` and match-specific attributes in `matches`, not duplicated across participation rows.
- **3NF:** Map names belong to `maps` and depend on `map_id`; match rows reference that ID. A change to a map name happens in one place instead of updating every match.
- **Computed fields:** Win rate and K/D live in views instead of manually maintained, inconsistent total columns.

## Database features demonstrated

| Feature | Implementation |
| --- | --- |
| PK and FK | `players.player_id`, `matches.map_id`, composite team relationship in `match_participants` |
| UNIQUE | Case-insensitive usernames; one player per match; one A and one B team |
| CHECK | Nonnegative K/D/A and scores, positive duration, allowed match status |
| Trigger | Blocks edits to records after match finalization |
| Stored function | `submit_match`, `finalize_match` |
| ACID | Entire function call rolls back when duplicate player violates uniqueness |
| SQL views | `player_career_stats`, `match_results`, `player_map_performance`, `competitive_leaderboard` |
| Query optimization | Indexes on participation player/match keys and `EXPLAIN ANALYZE` |
| RLS | Enabled with no browser policies for the initial database-only review |

## Truthful project status

The existing React app may still use localStorage at review time. This is a real Supabase database demonstration **separate from the frontend** until integration. Skill rating is provisional and its history table remains empty until implemented. No weapons usage records were generated because no weapon inputs were provided.
