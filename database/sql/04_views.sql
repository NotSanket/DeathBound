-- DEATHBOUND / computed SQL analytics / run FOURTH.
-- These are standard views: results come from real normalized rows.

CREATE OR REPLACE VIEW public.player_career_stats AS
WITH completed AS (
 SELECT p.player_id, p.kills, p.deaths, p.assists,
        CASE WHEN own.score > opposing.score THEN 1 ELSE 0 END AS won
 FROM public.match_participants p
 JOIN public.matches m ON m.match_id=p.match_id AND m.status='completed'
 JOIN public.match_teams own ON own.team_id=p.team_id
 JOIN public.match_teams opposing
   ON opposing.match_id=own.match_id AND opposing.team_id<>own.team_id
)
SELECT pl.player_id, pl.username,
 COUNT(c.player_id)::INTEGER AS matches_played,
 COALESCE(SUM(c.won),0)::INTEGER AS wins,
 (COUNT(c.player_id) - COALESCE(SUM(c.won),0))::INTEGER AS losses,
 COALESCE(SUM(c.kills),0)::INTEGER AS kills,
 COALESCE(SUM(c.deaths),0)::INTEGER AS deaths,
 COALESCE(SUM(c.assists),0)::INTEGER AS assists,
 ROUND(COALESCE(SUM(c.kills),0)::NUMERIC /
    GREATEST(COALESCE(SUM(c.deaths),0),1),2) AS kd_ratio,
 ROUND((COALESCE(SUM(c.kills),0) + COALESCE(SUM(c.assists),0)*0.5)::NUMERIC /
    GREATEST(COALESCE(SUM(c.deaths),0),1),2) AS kda,
 ROUND(COALESCE(SUM(c.won),0) * 100.0 /
    GREATEST(COUNT(c.player_id),1),2) AS win_rate_pct
FROM public.players pl
LEFT JOIN completed c ON c.player_id=pl.player_id
GROUP BY pl.player_id, pl.username;

CREATE OR REPLACE VIEW public.match_results AS
SELECT m.match_id, m.match_code, m.played_at, m.duration_seconds,
       mp.map_name, ta.team_name AS team_a, ta.score AS score_a,
       tb.team_name AS team_b, tb.score AS score_b,
       CASE WHEN ta.score>tb.score THEN ta.team_name ELSE tb.team_name END AS winning_team
FROM public.matches m
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams ta ON ta.match_id=m.match_id AND ta.side='A'
JOIN public.match_teams tb ON tb.match_id=m.match_id AND tb.side='B'
WHERE m.status='completed';

CREATE OR REPLACE VIEW public.player_map_performance AS
SELECT pl.player_id, pl.username, mp.map_name,
       count(*)::INTEGER AS matches_played,
       sum(CASE WHEN own.score > opp.score THEN 1 ELSE 0 END)::INTEGER AS wins,
       sum(p.kills)::INTEGER AS kills,
       sum(p.deaths)::INTEGER AS deaths,
       round(sum(p.kills)::NUMERIC / greatest(sum(p.deaths),1),2) AS kd_ratio
FROM public.match_participants p
JOIN public.players pl ON pl.player_id=p.player_id
JOIN public.matches m ON m.match_id=p.match_id AND m.status='completed'
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams own ON own.team_id=p.team_id
JOIN public.match_teams opp ON opp.match_id=own.match_id AND opp.team_id<>own.team_id
GROUP BY pl.player_id, pl.username, mp.map_name;

-- A PROVISIONAL score for demonstrating SQL analytics; not a validated matchmaking rating.
-- Once Phase 5 adds a real rating engine, replace this score with rating-history output.
CREATE OR REPLACE VIEW public.competitive_leaderboard AS
WITH scores AS (
 SELECT s.*,
 CASE WHEN s.matches_played < 5 THEN NULL
      ELSE ROUND(0.65 * LEAST(100, 40 * s.kda) + 0.35 * s.win_rate_pct,2)
 END AS provisional_score
 FROM public.player_career_stats s
)
SELECT ROW_NUMBER() OVER (ORDER BY sc.provisional_score DESC NULLS LAST,
                    sc.wins DESC, sc.kills DESC, sc.username) AS position,
 sc.player_id, sc.username, sc.matches_played, sc.wins,
 sc.kills, sc.deaths, sc.assists, sc.kd_ratio, sc.kda,
 sc.win_rate_pct, sc.provisional_score,
 COALESCE(t.tier_name,'Unranked') AS tier
FROM scores sc
LEFT JOIN public.skill_tiers t ON sc.provisional_score BETWEEN t.minimum_score AND t.maximum_score;

-- Security: views are for privileged SQL Editor review only at this stage.
-- Do not grant browser roles SELECT on these views before an auth/RLS design exists.
REVOKE ALL ON TABLE public.player_career_stats, public.match_results,
 public.player_map_performance, public.competitive_leaderboard FROM anon, authenticated;
