-- DEATHBOUND / PostgreSQL stored functions + integrity triggers / run SECOND.
-- SQL Editor is privileged. Do not expose these functions to public browser clients yet.

-- A completed match cannot be quietly mutated. Drafts are assembled before finalization.
CREATE OR REPLACE FUNCTION public.prevent_completed_match_edits()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_match_id BIGINT;
BEGIN
  v_match_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.match_id ELSE OLD.match_id END;
  IF EXISTS (SELECT 1 FROM public.matches WHERE match_id = v_match_id AND status = 'completed') THEN
    RAISE EXCEPTION 'Completed match % is immutable', v_match_id;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.match_id <> OLD.match_id THEN
    RAISE EXCEPTION 'Moving a record between matches is not allowed';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_guard_match_teams ON public.match_teams;
CREATE TRIGGER trg_guard_match_teams
BEFORE INSERT OR UPDATE OR DELETE ON public.match_teams
FOR EACH ROW EXECUTE FUNCTION public.prevent_completed_match_edits();

DROP TRIGGER IF EXISTS trg_guard_match_participants ON public.match_participants;
CREATE TRIGGER trg_guard_match_participants
BEFORE INSERT OR UPDATE OR DELETE ON public.match_participants
FOR EACH ROW EXECUTE FUNCTION public.prevent_completed_match_edits();

CREATE OR REPLACE FUNCTION public.prevent_completed_match_header_edits()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'Completed match % header is immutable', OLD.match_id;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_guard_match_header ON public.matches;
CREATE TRIGGER trg_guard_match_header
BEFORE UPDATE OR DELETE ON public.matches
FOR EACH ROW EXECUTE FUNCTION public.prevent_completed_match_header_edits();

-- A stored function validates a full 3v3 result before changing status.
CREATE OR REPLACE FUNCTION public.finalize_match(p_match_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status TEXT;
  v_team_count INTEGER;
  v_participant_count INTEGER;
  v_distinct_players INTEGER;
  v_a_score INTEGER;
  v_b_score INTEGER;
BEGIN
  SELECT status INTO v_status FROM public.matches
  WHERE match_id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown match ID: %', p_match_id; END IF;
  IF v_status <> 'draft' THEN RAISE EXCEPTION 'Match % already finalized', p_match_id; END IF;

  SELECT count(*), max(score) FILTER (WHERE side = 'A'), max(score) FILTER (WHERE side = 'B')
  INTO v_team_count, v_a_score, v_b_score
  FROM public.match_teams WHERE match_id = p_match_id;
  IF v_team_count <> 2 OR v_a_score IS NULL OR v_b_score IS NULL THEN
    RAISE EXCEPTION 'A completed match must have exactly two sides (A and B)';
  END IF;
  IF v_a_score = v_b_score THEN RAISE EXCEPTION 'Completed matches cannot end in a tie'; END IF;

  SELECT count(*), count(DISTINCT player_id)
  INTO v_participant_count, v_distinct_players
  FROM public.match_participants WHERE match_id = p_match_id;
  IF v_participant_count <> 6 OR v_distinct_players <> 6 THEN
    RAISE EXCEPTION 'Match requires exactly six distinct players';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_teams t
    LEFT JOIN public.match_participants p ON p.team_id = t.team_id AND p.match_id = t.match_id
    WHERE t.match_id = p_match_id
    GROUP BY t.team_id
    HAVING count(p.participant_id) <> 3
  ) THEN
    RAISE EXCEPTION 'Each team must contain exactly three players';
  END IF;

  UPDATE public.matches SET status = 'completed' WHERE match_id = p_match_id;
END; $$;

-- One function call is one PostgreSQL statement and is atomic: errors roll back all its inserts.
-- Players must already exist; future integration can add a controlled player-creation operation.
CREATE OR REPLACE FUNCTION public.submit_match(
  p_match_code TEXT,
  p_map_id BIGINT,
  p_played_at TIMESTAMPTZ,
  p_duration_seconds INTEGER,
  p_a_name TEXT, p_a_score INTEGER, p_a_players JSONB,
  p_b_name TEXT, p_b_score INTEGER, p_b_players JSONB
) RETURNS BIGINT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_match_id BIGINT; v_team_a BIGINT; v_team_b BIGINT;
BEGIN
  IF jsonb_typeof(p_a_players) IS DISTINCT FROM 'array'
      OR jsonb_typeof(p_b_players) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Each team must supply a JSON array of exactly 3 players';
  END IF;
  IF jsonb_array_length(p_a_players) <> 3 OR jsonb_array_length(p_b_players) <> 3 THEN
    RAISE EXCEPTION 'Each team must contain exactly 3 players';
  END IF;

  INSERT INTO public.matches (match_code, map_id, played_at, duration_seconds)
    VALUES (p_match_code, p_map_id, p_played_at, p_duration_seconds)
    RETURNING match_id INTO v_match_id;
  INSERT INTO public.match_teams (match_id, side, team_name, score)
    VALUES (v_match_id, 'A', p_a_name, p_a_score) RETURNING team_id INTO v_team_a;
  INSERT INTO public.match_teams (match_id, side, team_name, score)
    VALUES (v_match_id, 'B', p_b_name, p_b_score) RETURNING team_id INTO v_team_b;

  INSERT INTO public.match_participants(match_id, team_id, player_id, kills, deaths, assists)
    SELECT v_match_id, v_team_a, x.player_id, x.kills, x.deaths, x.assists
    FROM jsonb_to_recordset(p_a_players) AS x(player_id BIGINT, kills INTEGER, deaths INTEGER, assists INTEGER);
  INSERT INTO public.match_participants(match_id, team_id, player_id, kills, deaths, assists)
    SELECT v_match_id, v_team_b, x.player_id, x.kills, x.deaths, x.assists
    FROM jsonb_to_recordset(p_b_players) AS x(player_id BIGINT, kills INTEGER, deaths INTEGER, assists INTEGER);

  PERFORM public.finalize_match(v_match_id);
  RETURN v_match_id;
END; $$;

REVOKE ALL ON FUNCTION public.submit_match(TEXT, BIGINT, TIMESTAMPTZ, INTEGER, TEXT, INTEGER, JSONB, TEXT, INTEGER, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_match(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_completed_match_edits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_completed_match_header_edits() FROM PUBLIC, anon, authenticated;
