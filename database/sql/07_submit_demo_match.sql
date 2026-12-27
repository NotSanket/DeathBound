-- DEATHBOUND / live faculty demonstration of one VALID 3v3 submission.
-- FIRST run 05_faculty_queries.sql section [A] and [C], note counts and player stats.
-- THEN run this ONE TIME. If rerunning, change match_code to DB-REVIEW-0002, etc.
-- This is an actual PostgreSQL stored function call: all linked inserts are atomic.

SELECT public.submit_match(
 'DB-REVIEW-0001',
 (SELECT map_id FROM public.maps WHERE map_code='KST-07'),
 now(), 2100,
 'WRAITH UNIT', 13,
 jsonb_build_array(
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='NOCTURNE'),'kills',18,'deaths',10,'assists',5),
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='WRAITH'),'kills',14,'deaths',11,'assists',7),
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='SABLE'),'kills',9,'deaths',12,'assists',4)
 ),
 'IRON VEIL', 9,
 jsonb_build_array(
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='VEIL'),'kills',12,'deaths',14,'assists',3),
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='RIFT'),'kills',11,'deaths',9,'assists',4),
  jsonb_build_object('player_id',(SELECT player_id FROM public.players WHERE username='DUSK'),'kills',10,'deaths',18,'assists',2)
 )
) AS newly_created_match_id;

-- SHOW THE LINKED RECORDS IN MULTIPLE TABLES (1 match, 2 teams, 6 participants)
SELECT m.match_code, mp.map_name, t.side, t.team_name, t.score,
       pl.username, p.kills, p.deaths, p.assists
FROM public.matches m
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams t ON t.match_id=m.match_id
JOIN public.match_participants p ON p.team_id=t.team_id
JOIN public.players pl ON pl.player_id=p.player_id
WHERE m.match_code='DB-REVIEW-0001'
ORDER BY t.side, p.kills DESC;

-- SHOW PLAYER TOTALS HAVE CHANGED AUTOMATICALLY (view is a live query)
SELECT username, matches_played, kills, deaths, assists, kd_ratio, win_rate_pct
FROM public.player_career_stats
WHERE username IN ('NOCTURNE','WRAITH','SABLE','VEIL','RIFT','DUSK')
ORDER BY username;
