import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync(new URL('../database/sql/09_live_read_access.sql', import.meta.url), 'utf8')
const matchSubmission = readFileSync(new URL('../src/components/MatchSubmission.tsx', import.meta.url), 'utf8')
const appRoutes = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')

test('Phase 3A migration is additive and leaves existing data intact', () => {
  assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE)\s+TABLE\b/i)
  assert.doesNotMatch(migration, /\b(?:INSERT|UPDATE|DELETE)\s+(?:INTO|FROM|public\.)/i)
  assert.doesNotMatch(migration, /DISABLE\s+ROW\s+LEVEL\s+SECURITY/i)
  assert.match(migration, /BEGIN;/)
  assert.match(migration, /COMMIT;/)
})

test('browser roles receive completed-record reads and no table writes', () => {
  assert.match(migration, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER/)
  assert.match(migration, /GRANT SELECT ON TABLE public\.players, public\.maps, public\.matches/)
  assert.match(migration, /CREATE POLICY demo_read_completed_matches/)
  assert.match(migration, /status\s*=\s*'completed'/)
  assert.doesNotMatch(migration, /FOR\s+(?:INSERT|UPDATE|DELETE)/i)
})

test('all four analytical views use invoker security and no write RPC is added', () => {
  assert.equal((migration.match(/security_invoker\s*=\s*true/gi) ?? []).length, 4)
  assert.match(migration, /GRANT SELECT ON TABLE public\.player_career_stats/)
  assert.doesNotMatch(migration, /CREATE OR REPLACE FUNCTION/i)
  assert.doesNotMatch(migration, /submit_match_with_players/i)
})

test('Phase 3A UI exposes no database lab or live write path', () => {
  assert.doesNotMatch(appRoutes, /path=["']\/database["']/)
  assert.match(matchSubmission, /Database match submission is being configured\./)
  assert.doesNotMatch(matchSubmission, /\.rpc\s*\(/)
})
