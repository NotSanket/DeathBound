-- DEATHBOUND / a safe invalid-match test: checks transactional rollback.
-- Run AFTER scripts 01-04. This script deliberately attempts a duplicate player.
-- Expected: NOTICE of rejected insert; no new match persisted.
DO $$
DECLARE
 v_before INTEGER;
 v_after INTEGER;
 v_map BIGINT;
 v_p1 BIGINT; v_p2 BIGINT; v_p3 BIGINT; v_p4 BIGINT; v_p5 BIGINT;
 v_caught BOOLEAN := FALSE;
BEGIN
 SELECT count(*) INTO v_before FROM public.matches;
 SELECT map_id INTO v_map FROM public.maps WHERE map_code='KST-07';
 SELECT player_id INTO v_p1 FROM public.players WHERE username='NOCTURNE';
 SELECT player_id INTO v_p2 FROM public.players WHERE username='WRAITH';
 SELECT player_id INTO v_p3 FROM public.players WHERE username='SABLE';
 SELECT player_id INTO v_p4 FROM public.players WHERE username='VEIL';
 SELECT player_id INTO v_p5 FROM public.players WHERE username='RIFT';

 BEGIN
  PERFORM public.submit_match(
   'DB-INVALID-ROLLBACK',v_map,now(),1600,
   'WRAITH UNIT',13,
   jsonb_build_array(
    jsonb_build_object('player_id',v_p1,'kills',12,'deaths',8,'assists',3),
    jsonb_build_object('player_id',v_p2,'kills',11,'deaths',7,'assists',4),
    jsonb_build_object('player_id',v_p3,'kills',10,'deaths',9,'assists',2)),
   'IRON VEIL',9,
   jsonb_build_array(
    jsonb_build_object('player_id',v_p4,'kills',9,'deaths',10,'assists',1),
    jsonb_build_object('player_id',v_p5,'kills',8,'deaths',11,'assists',2),
    jsonb_build_object('player_id',v_p1,'kills',7,'deaths',12,'assists',3))
  );
 EXCEPTION WHEN OTHERS THEN
  v_caught := TRUE;
  RAISE NOTICE 'EXPECTED ERROR: %', SQLERRM;
 END;
 SELECT count(*) INTO v_after FROM public.matches;
 IF NOT v_caught THEN RAISE EXCEPTION 'TEST FAILED: invalid match was accepted'; END IF;
 IF v_before <> v_after THEN RAISE EXCEPTION 'TEST FAILED: transaction left a match row'; END IF;
 RAISE NOTICE 'PASS: duplicate player rejected and match count unchanged (%)',v_after;
END; $$;

SELECT count(*) AS invalid_match_rows_should_be_zero
FROM public.matches WHERE match_code='DB-INVALID-ROLLBACK';
