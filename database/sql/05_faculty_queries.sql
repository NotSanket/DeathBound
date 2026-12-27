-- DEATHBOUND / faculty-friendly SQL demonstrations / run AFTER scripts 01-04.
-- All queries read actual Supabase PostgreSQL tables and views.

-- [A] TABLE COUNTS (expected: 30 players, 4 maps, 50 matches, 100 teams, 300 participants)
SELECT 'players' AS table_name, count(*) AS total FROM public.players
UNION ALL SELECT 'maps', count(*) FROM public.maps
UNION ALL SELECT 'matches', count(*) FROM public.matches
UNION ALL SELECT 'match_teams', count(*) FROM public.match_teams
UNION ALL SELECT 'match_participants', count(*) FROM public.match_participants;

-- [B] INNER JOIN: SIX PLAYERS IN ONE 3v3 MATCH
SELECT m.match_code, mp.map_name, t.side, t.team_name, t.score,
       pl.username, p.kills, p.deaths, p.assists
FROM public.matches m
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams t ON t.match_id=m.match_id
JOIN public.match_participants p ON p.team_id=t.team_id
JOIN public.players pl ON pl.player_id=p.player_id
WHERE m.match_code='DB-DEMO-0001'
ORDER BY t.side, p.kills DESC;

-- [C] VIEW, AGGREGATES: PLAYER CAREER STATS AUTOMATICALLY CALCULATED FROM MATCHES
SELECT username, matches_played, wins, losses, kills, deaths, assists,
       kd_ratio, kda, win_rate_pct
FROM public.player_career_stats ORDER BY kills DESC LIMIT 10;

-- [D] WINDOW FUNCTION: COMPETITIVE LEADERBOARD (PROVISIONAL SCORE)
SELECT position, username, tier, provisional_score, wins, kd_ratio, win_rate_pct
FROM public.competitive_leaderboard ORDER BY position LIMIT 15;

-- [E] WHERE + ORDER BY: MATCHES ON A SPECIFIC MAP
SELECT match_code, played_at, winning_team, score_a, score_b
FROM public.match_results
WHERE map_name='Kestrel Array'
ORDER BY played_at DESC LIMIT 10;

-- [F] GROUP BY + HAVING: PLAYERS WITH 10+ MATCHES
SELECT username, count(*) AS appearances, sum(kills) AS eliminations
FROM public.match_participants p
JOIN public.players pl ON pl.player_id=p.player_id
GROUP BY username
HAVING count(*) >= 10
ORDER BY eliminations DESC;

-- [G] LEFT JOIN: INCLUDE PLAYERS WHO MAY HAVE ZERO MATCHES
SELECT pl.username, count(p.participant_id) AS participations
FROM public.players pl
LEFT JOIN public.match_participants p ON p.player_id=pl.player_id
GROUP BY pl.player_id, pl.username
ORDER BY participations DESC, pl.username;

-- [H] CTE + SUBQUERY: ABOVE-AVERAGE KILLS PER PLAYER
WITH career AS (
 SELECT username, kills, matches_played FROM public.player_career_stats
)
SELECT * FROM career WHERE kills > (SELECT avg(kills) FROM career)
ORDER BY kills DESC;

-- [I] MAP-WISE PLAYER PERFORMANCE VIEW
SELECT username, map_name, matches_played, wins, kills, kd_ratio
FROM public.player_map_performance
ORDER BY matches_played DESC, kills DESC LIMIT 15;

-- [J] RANK() AND DENSE_RANK() DEMONSTRATION
SELECT username, kills,
 RANK() OVER (ORDER BY kills DESC) AS rank_with_gaps,
 DENSE_RANK() OVER (ORDER BY kills DESC) AS dense_rank_no_gaps
FROM public.player_career_stats ORDER BY kills DESC LIMIT 12;

-- [K] INDEX / EXPLAIN (small datasets may still favor sequential scans!)
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.player_id, p.match_id, p.kills
FROM public.match_participants p
WHERE p.player_id=(SELECT player_id FROM public.players WHERE username='NOCTURNE')
ORDER BY p.match_id DESC LIMIT 20;

-- [L] CHECK COMPLETED MATCHES HAVE 6 UNIQUE PLAYERS AND TWO 3-PLAYER TEAMS
SELECT m.match_code, count(DISTINCT t.team_id) AS teams,
       count(p.participant_id) AS participants,
       count(DISTINCT p.player_id) AS unique_players
FROM public.matches m
JOIN public.match_teams t ON t.match_id=m.match_id
JOIN public.match_participants p ON p.team_id=t.team_id
WHERE m.status='completed'
GROUP BY m.match_id, m.match_code
ORDER BY m.match_code LIMIT 10;
