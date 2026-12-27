-- DEATHBOUND / Phase 3A secure read-only browser integration.
-- Apply ONCE after scripts 01-08 in the existing populated Supabase project.
-- This migration is additive. It does not drop, truncate, reseed, or overwrite data.

BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Browser roles remain read-only. Revoke writes explicitly even if a prior grant exists.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.players, public.maps, public.matches, public.match_teams,
  public.match_participants, public.skill_tiers, public.player_rating_history,
  public.weapons, public.match_weapon_stats
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.players, public.maps, public.matches,
  public.match_teams, public.match_participants, public.skill_tiers
  TO anon, authenticated;

-- Fictional identities and map/tier metadata are public demo records.
DROP POLICY IF EXISTS demo_read_players ON public.players;
CREATE POLICY demo_read_players ON public.players
  FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS demo_read_maps ON public.maps;
CREATE POLICY demo_read_maps ON public.maps
  FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS demo_read_skill_tiers ON public.skill_tiers;
CREATE POLICY demo_read_skill_tiers ON public.skill_tiers
  FOR SELECT TO anon, authenticated USING (TRUE);

-- Only finalized encounters and their dependent records are browser-readable.
DROP POLICY IF EXISTS demo_read_completed_matches ON public.matches;
CREATE POLICY demo_read_completed_matches ON public.matches
  FOR SELECT TO anon, authenticated
  USING (status = 'completed');

DROP POLICY IF EXISTS demo_read_completed_match_teams ON public.match_teams;
CREATE POLICY demo_read_completed_match_teams ON public.match_teams
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.matches m
    WHERE m.match_id = match_teams.match_id
      AND m.status = 'completed'
  ));

DROP POLICY IF EXISTS demo_read_completed_participants ON public.match_participants;
CREATE POLICY demo_read_completed_participants ON public.match_participants
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.matches m
    WHERE m.match_id = match_participants.match_id
      AND m.status = 'completed'
  ));

-- Recreate the existing analytical views as invoker-security views. Their queries
-- therefore obey the caller's grants and the underlying RLS policies above.
CREATE OR REPLACE VIEW public.player_career_stats
WITH (security_invoker = true) AS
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

CREATE OR REPLACE VIEW public.match_results
WITH (security_invoker = true) AS
SELECT m.match_id, m.match_code, m.played_at, m.duration_seconds,
       mp.map_name, ta.team_name AS team_a, ta.score AS score_a,
       tb.team_name AS team_b, tb.score AS score_b,
       CASE WHEN ta.score>tb.score THEN ta.team_name ELSE tb.team_name END AS winning_team
FROM public.matches m
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams ta ON ta.match_id=m.match_id AND ta.side='A'
JOIN public.match_teams tb ON tb.match_id=m.match_id AND tb.side='B'
WHERE m.status='completed';

CREATE OR REPLACE VIEW public.player_map_performance
WITH (security_invoker = true) AS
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

CREATE OR REPLACE VIEW public.competitive_leaderboard
WITH (security_invoker = true) AS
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
LEFT JOIN public.skill_tiers t
  ON sc.provisional_score BETWEEN t.minimum_score AND t.maximum_score;

GRANT SELECT ON TABLE public.player_career_stats, public.match_results,
  public.player_map_performance, public.competitive_leaderboard
  TO anon, authenticated;

COMMIT;
