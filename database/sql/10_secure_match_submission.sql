-- DEATHBOUND / Phase 3B authenticated atomic match submission.
-- Apply ONCE after 09_live_read_access.sql in the existing populated project.
-- This migration is additive: it does not reseed, truncate, or alter completed records.

BEGIN;

-- SQL Editor administrators manage this allowlist. Application users cannot add,
-- activate, or remove operators through the browser.
CREATE TABLE IF NOT EXISTS public.demo_operators (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  authorized_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.demo_operators IS
  'Faculty-managed allowlist for authenticated DEATHBOUND match operators.';

ALTER TABLE public.demo_operators ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.demo_operators FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.demo_operators TO authenticated;

DROP POLICY IF EXISTS demo_operator_read_self ON public.demo_operators;
CREATE POLICY demo_operator_read_self ON public.demo_operators
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Preserve the original public.submit_match signature so existing database tooling
-- remains compatible. The JSON participant objects now accept exactly one identity:
-- {"player_id": 1, ...} for an existing player, or
-- {"username": "NEWNAME", ...} to resolve/create a player case-insensitively.
-- A PostgreSQL function call is one statement: any exception rolls back player,
-- match, team, and participant inserts from this invocation.
CREATE OR REPLACE FUNCTION public.submit_match(
  p_match_code TEXT,
  p_map_id BIGINT,
  p_played_at TIMESTAMPTZ,
  p_duration_seconds INTEGER,
  p_a_name TEXT, p_a_score INTEGER, p_a_players JSONB,
  p_b_name TEXT, p_b_score INTEGER, p_b_players JSONB
) RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor UUID;
  v_match_code TEXT;
  v_match_id BIGINT;
  v_team_a BIGINT;
  v_team_b BIGINT;
  v_side TEXT;
  v_payload JSONB;
  v_slot JSONB;
  v_player_id BIGINT;
  v_username TEXT;
  v_player_ids BIGINT[] := ARRAY[]::BIGINT[];
  v_a_player_ids BIGINT[] := ARRAY[]::BIGINT[];
  v_b_player_ids BIGINT[] := ARRAY[]::BIGINT[];
  v_distinct_players INTEGER;
  v_index INTEGER;
BEGIN
  v_actor := auth.uid();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required to submit a match.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.demo_operators AS allowed_operator
    WHERE allowed_operator.user_id = v_actor
      AND allowed_operator.is_active
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'This account is not an active DEATHBOUND operator.';
  END IF;

  v_match_code := upper(btrim(p_match_code));
  IF v_match_code IS NULL OR length(v_match_code) NOT BETWEEN 3 AND 40 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Match identifier must contain between 3 and 40 characters.';
  END IF;
  IF p_played_at IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid match date is required.';
  END IF;
  IF p_duration_seconds IS NULL OR p_duration_seconds <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Duration must be a positive number of seconds.';
  END IF;
  IF p_a_name IS NULL OR p_b_name IS NULL
      OR length(btrim(p_a_name)) NOT BETWEEN 1 AND 80
      OR length(btrim(p_b_name)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Both team names are required and must not exceed 80 characters.';
  END IF;
  IF p_a_score IS NULL OR p_b_score IS NULL OR p_a_score < 0 OR p_b_score < 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Scores must be nonnegative integers.';
  END IF;
  IF p_a_score = p_b_score THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Completed matches cannot end in a tie.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.maps WHERE map_id = p_map_id) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The selected arena map does not exist.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.matches WHERE match_code = v_match_code) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Match identifier already exists.';
  END IF;

  IF jsonb_typeof(p_a_players) IS DISTINCT FROM 'array'
      OR jsonb_typeof(p_b_players) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each team must supply a JSON array of exactly three players.';
  END IF;
  IF jsonb_array_length(p_a_players) <> 3
      OR jsonb_array_length(p_b_players) <> 3 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each team must contain exactly three players.';
  END IF;

  -- Resolve all identities before creating the match. Newly created players are still
  -- part of this transaction and disappear automatically if any later check fails.
  FOR v_side, v_payload IN
    SELECT side, payload
    FROM (VALUES ('A', p_a_players), ('B', p_b_players)) AS teams(side, payload)
  LOOP
    FOR v_slot IN SELECT value FROM jsonb_array_elements(v_payload)
    LOOP
      IF jsonb_typeof(v_slot) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Every participant must be a JSON object.';
      END IF;
      IF jsonb_typeof(v_slot -> 'kills') IS DISTINCT FROM 'number'
          OR jsonb_typeof(v_slot -> 'deaths') IS DISTINCT FROM 'number'
          OR jsonb_typeof(v_slot -> 'assists') IS DISTINCT FROM 'number'
          OR COALESCE(v_slot ->> 'kills', '') !~ '^[0-9]+$'
          OR COALESCE(v_slot ->> 'deaths', '') !~ '^[0-9]+$'
          OR COALESCE(v_slot ->> 'assists', '') !~ '^[0-9]+$' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Participant K/D/A must use nonnegative integers.';
      END IF;

      v_player_id := NULL;
      v_username := NULLIF(btrim(v_slot ->> 'username'), '');
      IF NULLIF(v_slot ->> 'player_id', '') IS NOT NULL THEN
        IF jsonb_typeof(v_slot -> 'player_id') IS DISTINCT FROM 'number'
            OR (v_slot ->> 'player_id') !~ '^[0-9]+$' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Existing player identifiers must be positive integers.';
        END IF;
        v_player_id := (v_slot ->> 'player_id')::BIGINT;
      END IF;

      IF (v_player_id IS NULL) = (v_username IS NULL) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each participant must provide either player_id or username, but not both.';
      END IF;

      IF v_player_id IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM public.players WHERE player_id = v_player_id) THEN
          RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'A participant references an unknown player.';
        END IF;
      ELSE
        IF jsonb_typeof(v_slot -> 'username') IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'New player usernames must be JSON strings.';
        END IF;
        IF length(v_username) NOT BETWEEN 3 AND 24 THEN
          RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'New usernames must contain between 3 and 24 characters.';
        END IF;
        SELECT player_id INTO v_player_id
        FROM public.players
        WHERE lower(username) = lower(v_username);

        IF v_player_id IS NULL THEN
          INSERT INTO public.players (username)
          VALUES (upper(v_username))
          ON CONFLICT DO NOTHING
          RETURNING player_id INTO v_player_id;

          IF v_player_id IS NULL THEN
            SELECT player_id INTO v_player_id
            FROM public.players
            WHERE lower(username) = lower(v_username);
          END IF;
        END IF;
      END IF;

      IF v_player_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Unable to resolve a participant identity.';
      END IF;

      v_player_ids := array_append(v_player_ids, v_player_id);
      IF v_side = 'A' THEN
        v_a_player_ids := array_append(v_a_player_ids, v_player_id);
      ELSE
        v_b_player_ids := array_append(v_b_player_ids, v_player_id);
      END IF;
    END LOOP;
  END LOOP;

  SELECT count(DISTINCT resolved_id)
  INTO v_distinct_players
  FROM unnest(v_player_ids) AS resolved(resolved_id);
  IF cardinality(v_player_ids) <> 6 OR v_distinct_players <> 6 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'All six participants must be distinct.';
  END IF;

  INSERT INTO public.matches (match_code, map_id, played_at, duration_seconds)
  VALUES (v_match_code, p_map_id, p_played_at, p_duration_seconds)
  RETURNING match_id INTO v_match_id;

  INSERT INTO public.match_teams (match_id, side, team_name, score)
  VALUES (v_match_id, 'A', upper(btrim(p_a_name)), p_a_score)
  RETURNING team_id INTO v_team_a;

  INSERT INTO public.match_teams (match_id, side, team_name, score)
  VALUES (v_match_id, 'B', upper(btrim(p_b_name)), p_b_score)
  RETURNING team_id INTO v_team_b;

  FOR v_index IN 0..2 LOOP
    v_slot := p_a_players -> v_index;
    INSERT INTO public.match_participants
      (match_id, team_id, player_id, kills, deaths, assists)
    VALUES
      (v_match_id, v_team_a, v_a_player_ids[v_index + 1],
       (v_slot ->> 'kills')::INTEGER, (v_slot ->> 'deaths')::INTEGER,
       (v_slot ->> 'assists')::INTEGER);

    v_slot := p_b_players -> v_index;
    INSERT INTO public.match_participants
      (match_id, team_id, player_id, kills, deaths, assists)
    VALUES
      (v_match_id, v_team_b, v_b_player_ids[v_index + 1],
       (v_slot ->> 'kills')::INTEGER, (v_slot ->> 'deaths')::INTEGER,
       (v_slot ->> 'assists')::INTEGER);
  END LOOP;

  -- Reuse the existing locked integrity boundary. It verifies both teams, three
  -- players per team, six distinct players, and a decisive score before completion.
  PERFORM public.finalize_match(v_match_id);
  RETURN v_match_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_match(
  TEXT, BIGINT, TIMESTAMPTZ, INTEGER, TEXT, INTEGER, JSONB, TEXT, INTEGER, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_match(
  TEXT, BIGINT, TIMESTAMPTZ, INTEGER, TEXT, INTEGER, JSONB, TEXT, INTEGER, JSONB
) TO authenticated;

-- These internal integrity functions remain unavailable as direct browser RPCs.
REVOKE ALL ON FUNCTION public.finalize_match(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_completed_match_edits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_completed_match_header_edits() FROM PUBLIC, anon, authenticated;

COMMIT;
