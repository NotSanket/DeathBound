import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync(new URL('../database/sql/10_secure_match_submission.sql', import.meta.url), 'utf8')
const supabaseClient = readFileSync(new URL('../src/lib/supabase.ts', import.meta.url), 'utf8')
const arenaContext = readFileSync(new URL('../src/context/ArenaDataContext.tsx', import.meta.url), 'utf8')

test('Phase 3B migration is additive and preserves existing gameplay records', () => {
  assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE)\s+TABLE\b/i)
  assert.doesNotMatch(migration, /DELETE\s+FROM\s+public\./i)
  assert.doesNotMatch(migration, /DISABLE\s+ROW\s+LEVEL\s+SECURITY/i)
  assert.match(migration, /BEGIN;/)
  assert.match(migration, /COMMIT;/)
})

test('operator authorization is database-managed, self-readable, and never browser-writable', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.demo_operators/)
  assert.match(migration, /REFERENCES auth\.users\(id\)/)
  assert.match(migration, /ALTER TABLE public\.demo_operators ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /user_id\s*=\s*\(SELECT auth\.uid\(\)\)/)
  assert.match(migration, /REVOKE ALL ON TABLE public\.demo_operators FROM PUBLIC, anon, authenticated/)
  assert.doesNotMatch(migration, /GRANT\s+(?:INSERT|UPDATE|DELETE)/i)
})

test('the single match RPC authenticates and authorizes inside a hardened definer boundary', () => {
  assert.equal((migration.match(/CREATE OR REPLACE FUNCTION public\.submit_match/gi) ?? []).length, 1)
  assert.match(migration, /SECURITY DEFINER/)
  assert.match(migration, /SET search_path = pg_catalog, public/)
  assert.match(migration, /v_actor := auth\.uid\(\)/)
  assert.match(migration, /public\.demo_operators[\s\S]*allowed_operator\.is_active/)
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.submit_match\([\s\S]*FROM PUBLIC, anon, authenticated/)
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.submit_match\([\s\S]*TO authenticated/)
  assert.doesNotMatch(migration, /TO anon\s*;/i)
})

test('the transaction resolves players, validates 3v3 integrity, and reuses finalization', () => {
  assert.match(migration, /jsonb_array_length\(p_a_players\) <> 3/)
  assert.match(migration, /Participant K\/D\/A must use nonnegative integers/)
  assert.match(migration, /v_distinct_players <> 6/)
  assert.match(migration, /Completed matches cannot end in a tie/)
  assert.match(migration, /INSERT INTO public\.players/)
  assert.match(migration, /INSERT INTO public\.matches/)
  assert.equal((migration.match(/INSERT INTO public\.match_teams/gi) ?? []).length, 2)
  assert.equal((migration.match(/INSERT INTO public\.match_participants/gi) ?? []).length, 2)
  assert.match(migration, /PERFORM public\.finalize_match\(v_match_id\)/)
  assert.doesNotMatch(migration, /EXCEPTION\s+WHEN[\s\S]*RETURN/i)
})

test('the frontend persists Auth sessions but exposes no public sign-up flow', () => {
  assert.match(supabaseClient, /persistSession:\s*true/)
  assert.match(supabaseClient, /autoRefreshToken:\s*true/)
  assert.match(arenaContext, /signInWithPassword/)
  assert.match(arenaContext, /auth\.signOut/)
  assert.doesNotMatch(`${supabaseClient}\n${arenaContext}`, /\.signUp\s*\(/)
})
