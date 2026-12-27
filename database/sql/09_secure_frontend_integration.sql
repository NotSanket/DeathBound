-- DEATHBOUND / Phase 3 secure browser integration.
-- Apply ONCE after 01-04 to the existing populated project.
-- This migration is additive: it does not drop, truncate, reseed, or overwrite gameplay rows.

BEGIN;

CREATE TABLE IF NOT EXISTS public.demo_operators (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  authorized_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.demo_operators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_operators FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.demo_operators TO authenticated;

DROP POLICY IF EXISTS demo_operator_reads_self ON public.demo_operators;
CREATE POLICY demo_operator_reads_self ON public.demo_operators
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_demo_operator()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.demo_operators
    WHERE user_id = auth.uid() AND active
  );
$$;

REVOKE ALL ON FUNCTION public.is_demo_operator() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_demo_operator() TO authenticated;

-- Explicit public read scope. Drafts and operator records remain private.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.players, public.maps, public.matches, public.match_teams,
  public.match_participants, public.skill_tiers, public.player_rating_history,
  public.weapons, public.match_weapon_stats
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.players, public.maps, public.matches,
  public.match_teams, public.match_participants, public.skill_tiers
  TO anon, authenticated;

DROP POLICY IF EXISTS demo_read_players ON public.players;
CREATE POLICY demo_read_players ON public.players FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS demo_read_maps ON public.maps;
CREATE POLICY demo_read_maps ON public.maps FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS demo_read_completed_matches ON public.matches;
CREATE POLICY demo_read_completed_matches ON public.matches
  FOR SELECT TO anon, authenticated USING (status = 'completed');

DROP POLICY IF EXISTS demo_read_completed_match_teams ON public.match_teams;
CREATE POLICY demo_read_completed_match_teams ON public.match_teams
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.matches m
    WHERE m.match_id = match_teams.match_id AND m.status = 'completed'
  ));

DROP POLICY IF EXISTS demo_read_completed_participants ON public.match_participants;
CREATE POLICY demo_read_completed_participants ON public.match_participants
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public.matches m
    WHERE m.match_id = match_participants.match_id AND m.status = 'completed'
  ));

DROP POLICY IF EXISTS demo_read_skill_tiers ON public.skill_tiers;
CREATE POLICY demo_read_skill_tiers ON public.skill_tiers FOR SELECT TO anon, authenticated USING (TRUE);

-- Recreate the analytical views as invoker-security views so underlying RLS is honored.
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
 ROUND(COALESCE(SUM(c.kills),0)::NUMERIC / GREATEST(COALESCE(SUM(c.deaths),0),1),2) AS kd_ratio,
 ROUND((COALESCE(SUM(c.kills),0) + COALESCE(SUM(c.assists),0)*0.5)::NUMERIC / GREATEST(COALESCE(SUM(c.deaths),0),1),2) AS kda,
 ROUND(COALESCE(SUM(c.won),0) * 100.0 / GREATEST(COUNT(c.player_id),1),2) AS win_rate_pct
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
LEFT JOIN public.skill_tiers t ON sc.provisional_score BETWEEN t.minimum_score AND t.maximum_score;

CREATE OR REPLACE VIEW public.player_match_details
WITH (security_invoker = true) AS
SELECT m.match_id, m.match_code, mp.map_name, m.played_at,
       t.side, t.team_name, t.score, pl.player_id, pl.username,
       p.kills, p.deaths, p.assists
FROM public.matches m
JOIN public.maps mp ON mp.map_id=m.map_id
JOIN public.match_teams t ON t.match_id=m.match_id
JOIN public.match_participants p ON p.match_id=m.match_id AND p.team_id=t.team_id
JOIN public.players pl ON pl.player_id=p.player_id
WHERE m.status='completed';

GRANT SELECT ON TABLE public.player_career_stats, public.match_results,
  public.player_map_performance, public.competitive_leaderboard,
  public.player_match_details TO anon, authenticated;

-- One authenticated call resolves/creates players and delegates the complete result to
-- the existing submit_match/finalize_match transaction. Any exception rolls everything back.
CREATE OR REPLACE FUNCTION public.submit_match_with_players(p_submission JSONB)
RETURNS TABLE(match_id BIGINT, match_code TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_match_code TEXT;
  v_map_id BIGINT;
  v_played_at TIMESTAMPTZ;
  v_duration INTEGER;
  v_a_name TEXT;
  v_b_name TEXT;
  v_a_score INTEGER;
  v_b_score INTEGER;
  v_a_players JSONB;
  v_b_players JSONB;
  v_a_resolved JSONB := '[]'::JSONB;
  v_b_resolved JSONB := '[]'::JSONB;
  v_entry JSONB;
  v_player_id BIGINT;
  v_username TEXT;
  v_created_match BIGINT;
  v_unique_players INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_demo_operator() THEN
    RAISE EXCEPTION 'Authorized demo operator required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_submission) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Submission payload must be a JSON object';
  END IF;

  v_match_code := upper(trim(p_submission->>'match_code'));
  v_map_id := (p_submission->>'map_id')::BIGINT;
  v_played_at := (p_submission->>'played_at')::TIMESTAMPTZ;
  v_duration := (p_submission->>'duration_seconds')::INTEGER;
  v_a_name := upper(trim(p_submission#>>'{team_a,name}'));
  v_b_name := upper(trim(p_submission#>>'{team_b,name}'));
  v_a_score := (p_submission#>>'{team_a,score}')::INTEGER;
  v_b_score := (p_submission#>>'{team_b,score}')::INTEGER;
  v_a_players := p_submission#>'{team_a,players}';
  v_b_players := p_submission#>'{team_b,players}';

  IF v_match_code IS NULL OR length(v_match_code) < 3 THEN RAISE EXCEPTION 'Valid match code required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.maps WHERE maps.map_id = v_map_id) THEN RAISE EXCEPTION 'Unknown map ID: %', v_map_id; END IF;
  IF v_duration <= 0 THEN RAISE EXCEPTION 'Duration must be positive'; END IF;
  IF v_a_name = '' OR v_b_name = '' THEN RAISE EXCEPTION 'Both team names are required'; END IF;
  IF v_a_score < 0 OR v_b_score < 0 OR v_a_score = v_b_score THEN RAISE EXCEPTION 'Scores must be nonnegative and cannot tie'; END IF;
  IF jsonb_typeof(v_a_players) IS DISTINCT FROM 'array' OR jsonb_array_length(v_a_players) <> 3
     OR jsonb_typeof(v_b_players) IS DISTINCT FROM 'array' OR jsonb_array_length(v_b_players) <> 3 THEN
    RAISE EXCEPTION 'Exactly three players are required per team';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(v_a_players) LOOP
    IF COALESCE(v_entry->>'kills','') !~ '^[0-9]+$' OR COALESCE(v_entry->>'deaths','') !~ '^[0-9]+$' OR COALESCE(v_entry->>'assists','') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'K/D/A values must be nonnegative integers';
    END IF;
    v_player_id := NULLIF(v_entry->>'player_id','')::BIGINT;
    v_username := NULLIF(upper(trim(v_entry->>'new_username')), '');
    IF (v_player_id IS NULL) = (v_username IS NULL) THEN RAISE EXCEPTION 'Each slot must provide one existing player ID or one new username'; END IF;
    IF v_player_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.players WHERE players.player_id=v_player_id) THEN RAISE EXCEPTION 'Unknown player ID: %',v_player_id; END IF;
    ELSE
      INSERT INTO public.players(username) VALUES (v_username) ON CONFLICT DO NOTHING RETURNING players.player_id INTO v_player_id;
      IF v_player_id IS NULL THEN SELECT players.player_id INTO v_player_id FROM public.players WHERE lower(username)=lower(v_username); END IF;
    END IF;
    v_a_resolved := v_a_resolved || jsonb_build_object('player_id',v_player_id,'kills',(v_entry->>'kills')::INTEGER,'deaths',(v_entry->>'deaths')::INTEGER,'assists',(v_entry->>'assists')::INTEGER);
  END LOOP;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(v_b_players) LOOP
    IF COALESCE(v_entry->>'kills','') !~ '^[0-9]+$' OR COALESCE(v_entry->>'deaths','') !~ '^[0-9]+$' OR COALESCE(v_entry->>'assists','') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'K/D/A values must be nonnegative integers';
    END IF;
    v_player_id := NULLIF(v_entry->>'player_id','')::BIGINT;
    v_username := NULLIF(upper(trim(v_entry->>'new_username')), '');
    IF (v_player_id IS NULL) = (v_username IS NULL) THEN RAISE EXCEPTION 'Each slot must provide one existing player ID or one new username'; END IF;
    IF v_player_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.players WHERE players.player_id=v_player_id) THEN RAISE EXCEPTION 'Unknown player ID: %',v_player_id; END IF;
    ELSE
      INSERT INTO public.players(username) VALUES (v_username) ON CONFLICT DO NOTHING RETURNING players.player_id INTO v_player_id;
      IF v_player_id IS NULL THEN SELECT players.player_id INTO v_player_id FROM public.players WHERE lower(username)=lower(v_username); END IF;
    END IF;
    v_b_resolved := v_b_resolved || jsonb_build_object('player_id',v_player_id,'kills',(v_entry->>'kills')::INTEGER,'deaths',(v_entry->>'deaths')::INTEGER,'assists',(v_entry->>'assists')::INTEGER);
  END LOOP;

  SELECT count(DISTINCT (entry->>'player_id')::BIGINT) INTO v_unique_players
  FROM jsonb_array_elements(v_a_resolved || v_b_resolved) AS entries(entry);
  IF v_unique_players <> 6 THEN RAISE EXCEPTION 'All six participants must be distinct'; END IF;

  v_created_match := public.submit_match(
    v_match_code, v_map_id, v_played_at, v_duration,
    v_a_name, v_a_score, v_a_resolved,
    v_b_name, v_b_score, v_b_resolved
  );
  RETURN QUERY SELECT v_created_match, v_match_code;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_match_with_players(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_match_with_players(JSONB) TO authenticated;

COMMIT;

-- MANUAL OPERATOR BOOTSTRAP (run after creating the user in Authentication > Users):
-- INSERT INTO public.demo_operators(user_id,email,display_name)
-- SELECT id,email,'Faculty demo operator' FROM auth.users WHERE email='operator@example.com'
-- ON CONFLICT (user_id) DO UPDATE SET active=TRUE,email=EXCLUDED.email;
