# DBMS Faculty Live Demo

Prepare the environment and operator using `docs/SUPABASE_INTEGRATION.md`, start the app, and keep the Supabase SQL Editor open in a second tab. Never rerun the all-in-one setup.

## 1. Open Database Lab

Navigate to `/database` from the command rail or `Ctrl+K` palette. Point out:

- **Connected / Supabase PostgreSQL / Remote records only** status
- real row counts for players, maps, matches, teams, and participants
- public reader or authenticated operator identity

If the page says **Local demo mode**, stop: the Vite environment is not connected and nothing on the page is being claimed as a database result.

## 2. Inspect normalized tables

Use the Table Explorer tabs and pagination. Start with `matches`, then follow one `match_id` into `match_teams` and `match_participants`. Explain that performance facts live in participant rows, not duplicated on the player record.

Use Relationship Visualizer to identify:

- primary keys: `player_id`, `map_id`, `match_id`, `team_id`, `participant_id`
- `matches.map_id → maps.map_id`
- `match_teams.match_id → matches.match_id`
- `match_participants.player_id → players.player_id`
- composite `match_participants(match_id, team_id) → match_teams(match_id, team_id)`

A completed match has one match header, two team rows, and six participant rows (three per team).

## 3. Demonstrate SQL operations

In SQL Operations Showcase, select **Player-match JOIN**. Read the displayed SQL, then run it. The result resolves five normalized relations into readable combat rows without storing duplicate match/player labels.

Run the other curated examples:

- Career statistics: aggregate K/D/A, wins, K/D, KDA, and win rate
- Match history: combine each match with its map and both teams
- Leaderboard: rank the documented provisional score with a window function
- Map-wise analytics: group completed participant facts by player and map

The browser cannot execute arbitrary SQL; each demonstration targets an explicitly granted security-invoker view.

## 4. Show insertion evidence before a write

In Match Insertion Trace, select an existing match and choose **Trace relational rows**. Confirm the three panels show exactly 1 `matches` row, 2 `match_teams` rows, and 6 `match_participants` rows.

Optionally capture baseline counts in Supabase SQL Editor:

```sql
SELECT
  (SELECT count(*) FROM public.matches) AS matches,
  (SELECT count(*) FROM public.match_teams) AS teams,
  (SELECT count(*) FROM public.match_participants) AS participants;
```

## 5. Submit one valid 3v3 match

1. Sign in as the allowlisted operator in Database Lab.
2. Open `/matches` and choose the new-match action.
3. Enter a unique match code, completed time, database map, duration, team names, and a non-tied score.
4. Select existing competitors or create new usernames until all six slots resolve to unique players.
5. Enter nonnegative integer kills, deaths, and assists for every participant.
6. Review the transaction preview and submit.

The browser sends one RPC call. The database authorizes the caller, resolves/creates players, inserts the normalized rows, validates the completed 3v3 structure, and finalizes the match in one transaction.

## 6. Verify the committed records

After submission, the client refreshes from PostgreSQL. Confirm the match appears in Match History, participating player profiles reflect the new totals, and Overview, Rankings, and Analytics use the same refreshed dataset. Reload the browser to demonstrate that the result persists in PostgreSQL rather than localStorage.

In Database Lab, refresh and select the new match in Match Insertion Trace. Then verify independently in SQL Editor:

```sql
SELECT * FROM public.match_results
WHERE match_code = 'YOUR-MATCH-CODE';

SELECT t.side, t.team_name, t.score, p.username,
       mp.kills, mp.deaths, mp.assists
FROM public.matches m
JOIN public.match_teams t ON t.match_id = m.match_id
JOIN public.match_participants mp
  ON mp.match_id = m.match_id AND mp.team_id = t.team_id
JOIN public.players p ON p.player_id = mp.player_id
WHERE m.match_code = 'YOUR-MATCH-CODE'
ORDER BY t.side, mp.kills DESC;
```

## 7. Show derived statistics

Run Career Statistics and Leaderboard again in Database Lab. Open one participating player profile and compare it with:

```sql
SELECT * FROM public.player_career_stats
WHERE username = 'PLAYER-NAME';
```

Explain that no career-total update statement was needed; the view recomputed from completed participant records.

## 8. Demonstrate rollback

Record the three baseline counts, then attempt an invalid submission—use the same player in two slots, a tied score, or a negative K/D/A. Client validation should reject it. For database-enforced proof, call the RPC as the authenticated operator with an invalid payload from an authorized client or temporarily use the website network inspector to replay a payload with duplicate IDs.

After the error, rerun the count query. All three counts must be unchanged. No draft match, team, participant, or newly requested player should remain, because an exception rolls back the entire function statement.

Also demonstrate authorization by signing out and attempting to open submission: the UI disables the action, while the database independently revokes direct writes and rejects unauthenticated RPC execution.
