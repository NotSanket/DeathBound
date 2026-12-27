DEATHBOUND — SUPABASE POSTGRESQL QUICK START (faculty review pack)

REQUIRES: a new EMPTY Supabase project, with SQL Editor access.
DO NOT PUT DATABASE PASSWORDS, SERVICE_ROLE KEYS, OR OTHER SECRETS IN THIS FOLDER.

Open Supabase Dashboard -> your project -> SQL Editor -> New query.

EASIEST: open DeathBound_All_In_One_Setup.sql in a text editor, copy all text,
paste into SQL Editor, press Run, and wait for success. Run this ONCE on a fresh project.
It creates real normalized PostgreSQL tables, constraints, triggers, a stored function,
30 fictional players, 4 maps, 50 completed 3v3 matches, and analytics SQL views.

OR run the individual scripts in this EXACT order:
  01_schema.sql
  02_functions.sql
  03_seed.sql
  04_views.sql
Then 05_faculty_queries.sql as needed.
Then 06_integrity_test.sql to demonstrate a duplicate-player error rolling back.
Then 07_submit_demo_match.sql ONCE for a before/after database demonstration.

EXPECTED COUNTS on a fresh project, BEFORE 07:
 players: 30
 maps: 4
 matches: 50
 match_teams: 100
 match_participants: 300

NOTE: tables use the public schema; no browser read/write access is enabled at this stage.
The privileged Supabase SQL Editor can view them. Supabase Table Editor can also view rows.
Do not disable RLS or add open public INSERT policies just to connect the frontend.

FOR YOUR FACULTY DEMO:
 1. Open Supabase Table Editor: show players/matches/match_teams/match_participants.
 2. Run 05 query [B] to show a JOIN across 5 tables producing six player rows.
 3. Run 05 query [C] to show stats derived from match rows.
 4. Run 05 query [D] to show an automatically computed leaderboard.
 5. Run 06 to show a rejected duplicate-player match leaves NO partial rows.
 6. Note current row counts, run 07 ONCE, and rerun 05 [A]/[C] to show changes.

NORMALIZATION EXPLANATION:
 1NF: one player per participation row, atomic kills/deaths/assists, no lists in table cells.
 2NF: player identity in players, map identity in maps, not repeated per participation.
 3NF: map name depends on map_id in maps, not transitively on match_id in matches.
 No independent career K/D is stored; it is derived in SQL views.

IMPORTANT TRUTHFULNESS:
 This demonstration database is REAL Supabase PostgreSQL.
 The existing React site remains a LOCAL demo until a later integration phase.
 The stored ratings table is intentionally empty; the leaderboard uses a documented
 provisional formula. The weapons tables are optional and unpopulated.
 This pack has NOT been executed against your Supabase project by ChatGPT.
 Verify errors/results in SQL Editor before claiming the scripts are working remotely.

IF ERRORS OCCUR: copy the exact Supabase SQL error text back into ChatGPT.
