import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRemoteSubmissionPayload, mapRemoteRows, type RemoteRows } from '../src/data/supabaseRepository.ts'
import type { MatchSubmission } from '../src/data/models.ts'
import { resolveSupabaseEnvironment } from '../src/lib/supabaseConfig.ts'

const remoteRows = (): RemoteRows => {
  const players = Array.from({ length: 6 }, (_, index) => ({ player_id: index + 1, username: `PLAYER${index + 1}`, joined_at: '2026-09-01T00:00:00.000Z' }))
  const participantStats = [[18, 10, 5], [14, 11, 7], [9, 12, 4], [12, 14, 3], [11, 9, 4], [10, 18, 2]]
  return {
    players,
    maps: [{ map_id: 1, map_code: 'KST-07', map_name: 'Kestrel Array', description: 'Compact industrial communications complex' }],
    matches: [{ match_id: 10, match_code: 'DB-LIVE-0001', map_id: 1, played_at: '2026-10-09T09:00:00.000Z', duration_seconds: 2100, status: 'completed', created_at: '2026-10-09T09:40:00.000Z' }],
    teams: [
      { team_id: 101, match_id: 10, side: 'A', team_name: 'WRAITH UNIT', score: 13 },
      { team_id: 102, match_id: 10, side: 'B', team_name: 'IRON VEIL', score: 9 },
    ],
    participants: participantStats.map(([kills, deaths, assists], index) => ({ participant_id: 201 + index, match_id: 10, team_id: index < 3 ? 101 : 102, player_id: index + 1, kills, deaths, assists })),
    tiers: [{ tier_id: 1, tier_name: 'Bronze', minimum_score: 0, maximum_score: 29.99 }],
    leaderboard: players.map((player, index) => ({ position: index + 1, player_id: player.player_id, username: player.username, matches_played: 1, wins: index < 3 ? 1 : 0, kills: participantStats[index][0], deaths: participantStats[index][1], assists: participantStats[index][2], kd_ratio: participantStats[index][0] / participantStats[index][1], kda: 1.5, win_rate_pct: index < 3 ? 100 : 0, provisional_score: null, tier: 'Unranked' })),
    mapPerformance: players.map((player, index) => ({ player_id: player.player_id, username: player.username, map_name: 'Kestrel Array', matches_played: 1, wins: index < 3 ? 1 : 0, kills: participantStats[index][0], deaths: participantStats[index][1], kd_ratio: participantStats[index][0] / participantStats[index][1] })),
  }
}

test('Supabase environment requires both public values and validates HTTPS', () => {
  assert.equal(resolveSupabaseEnvironment({}).configured, false)
  assert.equal(resolveSupabaseEnvironment({ VITE_SUPABASE_URL: 'http://unsafe.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'public' }).configured, false)
  const configured = resolveSupabaseEnvironment({ VITE_SUPABASE_URL: 'https://deathbound.supabase.co/path', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo' })
  assert.equal(configured.configured, true)
  assert.equal(configured.url, 'https://deathbound.supabase.co')
  assert.equal(configured.projectHost, 'deathbound.supabase.co')
})

test('remote PostgreSQL rows map to the existing coherent arena domain', () => {
  const snapshot = mapRemoteRows(remoteRows())
  assert.equal(snapshot.data.players.length, 6)
  assert.equal(snapshot.data.matches[0].id, 'DB-LIVE-0001')
  assert.equal(snapshot.data.matches[0].mvpPlayerId, '1')
  assert.equal(snapshot.data.teams.filter((team) => team.result === 'victory').length, 1)
  assert.equal(snapshot.data.participants.length, 6)
  assert.equal(snapshot.leaderboard[0].tier, 'Unranked')
  assert.equal(snapshot.maps[0].databaseId, 1)
  assert.equal(snapshot.mapPerformanceByPlayer['1'][0].assists, 5)
})

test('remote submission payload preserves existing IDs and new-player identities', () => {
  const slot = (playerId: string, kills: number) => ({ playerId, kills, deaths: 10, assists: 4 })
  const submission: MatchSubmission = {
    id: 'db-live-0002', playedAt: '2026-10-09T10:00', map: 'Kestrel Array', durationSeconds: 1900,
    teamAName: 'Wraith Unit', teamBName: 'Iron Veil', teamAScore: 13, teamBScore: 8,
    teamA: [slot('1', 14), slot('2', 13), slot('3', 12)],
    teamB: [slot('4', 11), slot('5', 10), { newUsername: 'aphelion', kills: 9, deaths: 12, assists: 3 }],
  }
  const payload = buildRemoteSubmissionPayload(submission, 7) as Record<string, unknown>
  assert.equal(payload.match_code, 'DB-LIVE-0002')
  assert.equal(payload.map_id, 7)
  const teamB = payload.team_b as { players: Array<{ player_id: number | null; new_username: string | null }> }
  assert.equal(teamB.players[0].player_id, 4)
  assert.equal(teamB.players[2].player_id, null)
  assert.equal(teamB.players[2].new_username, 'APHELION')
})
