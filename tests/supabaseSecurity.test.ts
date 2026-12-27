import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync(new URL('../database/sql/09_secure_frontend_integration.sql', import.meta.url), 'utf8')

test('Phase 3 migration is additive and leaves existing data intact', () => {
  assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE)\s+TABLE\b/i)
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\s+public\./i)
  assert.match(migration, /BEGIN;/)
  assert.match(migration, /COMMIT;/)
})

test('analytical views are security invokers over explicit read policies', () => {
  assert.ok((migration.match(/security_invoker\s*=\s*true/gi) ?? []).length >= 5)
  assert.match(migration, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER/)
  assert.match(migration, /CREATE POLICY demo_read_completed_matches/)
  assert.match(migration, /status\s*=\s*'completed'/)
  assert.match(migration, /GRANT SELECT ON TABLE public\.player_career_stats/)
})

test('atomic write RPC requires auth and the database-managed allowlist', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.submit_match_with_players/)
  assert.match(migration, /SECURITY DEFINER/)
  assert.match(migration, /auth\.uid\(\) IS NULL OR NOT public\.is_demo_operator\(\)/)
  assert.match(migration, /count\(DISTINCT \(entry->>'player_id'\)::BIGINT\)/)
  assert.match(migration, /v_unique_players <> 6/)
  assert.match(migration, /public\.submit_match\(/)
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.submit_match_with_players\(JSONB\) FROM PUBLIC, anon/)
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.submit_match_with_players\(JSONB\) TO authenticated/)
})
