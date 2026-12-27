-- DEATHBOUND / deterministic fictional seed data / run THIRD.
-- Repeatable: rerunning this file won't duplicate players, maps or matches.

INSERT INTO public.maps(map_code, map_name, description) VALUES
 ('KST-07', 'Kestrel Array', 'Compact industrial communications complex'),
 ('UV-12', 'Under Vault', 'Subterranean transit and maintenance station'),
 ('HD-05', 'Halcyon Divide', 'Split-level research station'),
 ('OR-09', 'Obsidian Relay', 'High-altitude relay outpost')
ON CONFLICT (map_code) DO NOTHING;

INSERT INTO public.skill_tiers (tier_name, minimum_score, maximum_score) VALUES
 ('Bronze',0,29.99),('Silver',30,49.99),('Gold',50,64.99),
 ('Diamond',65,79.99),('Elite',80,100)
ON CONFLICT (tier_name) DO NOTHING;

INSERT INTO public.players(username)
SELECT unnest(ARRAY[
 'NOCTURNE','WRAITH','SABLE','VEIL','RIFT','DUSK','ECHO','ONYX','EMBER','CIRRUS',
 'SPECTRE','PHANTOM','REVENANT','ALLOY','KRAKEN','CIPHER','FABLE','STATIC','VOLT','BLAZE',
 'NOVA','FROST','HAZE','MIRAGE','TALON','GHOST','HALO','MANTIS','RAVEN','DRIFT'
]::TEXT[])
ON CONFLICT DO NOTHING;

DO $$
DECLARE
 v_names TEXT[] := ARRAY[
  'NOCTURNE','WRAITH','SABLE','VEIL','RIFT','DUSK','ECHO','ONYX','EMBER','CIRRUS',
  'SPECTRE','PHANTOM','REVENANT','ALLOY','KRAKEN','CIPHER','FABLE','STATIC','VOLT','BLAZE',
  'NOVA','FROST','HAZE','MIRAGE','TALON','GHOST','HALO','MANTIS','RAVEN','DRIFT'];
 v_players BIGINT[];
 v_maps BIGINT[];
 v_i INTEGER;
 ak1 INTEGER; ak2 INTEGER; ak3 INTEGER;
 bk1 INTEGER; bk2 INTEGER; bk3 INTEGER;
 v_a JSONB; v_b JSONB;
 v_a_score INTEGER; v_b_score INTEGER;
BEGIN
 SELECT array_agg(player_id ORDER BY username) INTO v_players
 FROM public.players WHERE username = ANY(v_names);
 SELECT array_agg(map_id ORDER BY map_code) INTO v_maps
 FROM public.maps WHERE map_code = ANY(ARRAY['KST-07','UV-12','HD-05','OR-09']);
 IF cardinality(v_players) <> 30 OR cardinality(v_maps) <> 4 THEN
  RAISE EXCEPTION 'Expected exactly 30 named players and 4 maps';
 END IF;

 FOR v_i IN 1..50 LOOP
  IF NOT EXISTS(SELECT 1 FROM public.matches
                WHERE match_code = 'DB-DEMO-' || lpad(v_i::TEXT,4,'0')) THEN
   -- Match figures are deterministic. Team A eliminations equal Team B deaths, and vice versa.
   ak1 := 7 + (v_i % 14);
   ak2 := 10 + ((v_i * 3) % 10);
   ak3 := 6 + ((v_i * 5) % 11);
   bk1 := 7 + ((v_i * 2) % 12);
   bk2 := 9 + ((v_i * 4) % 12);
   bk3 := 6 + ((v_i * 7) % 10);

   v_a := jsonb_build_array(
    jsonb_build_object('player_id',v_players[1+((v_i*7+0)%30)],'kills',ak1,'deaths',bk3,'assists',2+(v_i%7)),
    jsonb_build_object('player_id',v_players[1+((v_i*7+3)%30)],'kills',ak2,'deaths',bk1,'assists',1+((v_i*2)%8)),
    jsonb_build_object('player_id',v_players[1+((v_i*7+6)%30)],'kills',ak3,'deaths',bk2,'assists',1+((v_i*3)%6))
   );
   v_b := jsonb_build_array(
    jsonb_build_object('player_id',v_players[1+((v_i*7+9)%30)],'kills',bk1,'deaths',ak2,'assists',2+((v_i*4)%7)),
    jsonb_build_object('player_id',v_players[1+((v_i*7+12)%30)],'kills',bk2,'deaths',ak3,'assists',1+((v_i*3)%8)),
    jsonb_build_object('player_id',v_players[1+((v_i*7+15)%30)],'kills',bk3,'deaths',ak1,'assists',1+((v_i*5)%6))
   );
   IF (v_i % 2 = 0) THEN
     v_a_score := 13; v_b_score := 6 + (v_i % 7);
   ELSE
     v_a_score := 6 + (v_i % 7); v_b_score := 13;
   END IF;

   PERFORM public.submit_match(
      'DB-DEMO-' || lpad(v_i::TEXT,4,'0'),
      v_maps[1+((v_i-1)%4)],
      '2026-09-01 09:00:00+00'::TIMESTAMPTZ + (v_i * INTERVAL '5 hours'),
      1200 + ((v_i%9)*90),
      'WRAITH UNIT',v_a_score,v_a,
      'IRON VEIL',v_b_score,v_b
   );
  END IF;
 END LOOP;
END; $$;

-- Expected on an empty project: 30 players, 4 maps, 50 completed matches,
-- 100 match teams, 300 match participants. Rating history is intentionally empty
-- until the later, real rating engine is built. Weapon usage is not invented.
SELECT
 (SELECT count(*) FROM public.players) AS players,
 (SELECT count(*) FROM public.maps) AS maps,
 (SELECT count(*) FROM public.matches WHERE status='completed') AS completed_matches,
 (SELECT count(*) FROM public.match_teams) AS teams,
 (SELECT count(*) FROM public.match_participants) AS participant_rows;
