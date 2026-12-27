import assert from 'node:assert/strict'
import test from 'node:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../src/data/database.types.ts'
import type { MatchSubmission } from '../src/data/models.ts'
import { formatSubmissionError, mapRemoteRows, SupabaseArenaRepository, toRpcParticipant, type RemoteRows } from '../src/data/supabaseRepository.ts'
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

function mockClient(failure?: { relation: string; message: string }) {
  const rows = remoteRows()
  const relations: Record<string, object[]> = {
    players: rows.players,
    maps: rows.maps,
    matches: rows.matches,
    match_teams: rows.teams,
    match_participants: rows.participants,
    skill_tiers: rows.tiers,
    competitive_leaderboard: rows.leaderboard,
    player_map_performance: rows.mapPerformance,
  }
  return {
    from(relation: string) {
      const result = failure?.relation === relation ? { data: null, error: { message: failure.message } } : { data: relations[relation], error: null }
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        then: (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      }
      return query
    },
  } as unknown as SupabaseClient<Database>
}

test('read repository retrieves and maps a successful Supabase response', async () => {
  const snapshot = await new SupabaseArenaRepository(mockClient()).load()
  assert.equal(snapshot.counts.matches, 1)
  assert.equal(snapshot.counts.match_teams, 2)
  assert.equal(snapshot.counts.match_participants, 6)
  assert.equal(snapshot.leaderboard.length, 6)
})

test('read repository surfaces invalid-key and RLS failures without mock fallback', async () => {
  await assert.rejects(() => new SupabaseArenaRepository(mockClient({ relation: 'players', message: 'Invalid API key' })).load(), /Supabase players read failed: Invalid API key/)
  await assert.rejects(() => new SupabaseArenaRepository(mockClient({ relation: 'matches', message: 'permission denied for table matches' })).load(), /Supabase matches read failed: permission denied for table matches/)
})

const validSubmission: MatchSubmission = {
  id: 'DB-LIVE-0002', playedAt: '2026-10-21T10:00', map: 'Kestrel Array', durationSeconds: 2100,
  teamAName: 'ROSEWARD', teamBName: 'VOID CHOIR', teamAScore: 13, teamBScore: 9,
  teamA: [
    { playerId: '1', kills: 18, deaths: 10, assists: 5 },
    { playerId: '2', kills: 14, deaths: 11, assists: 7 },
    { newUsername: 'APHELION', kills: 9, deaths: 12, assists: 4 },
  ],
  teamB: [
    { playerId: '4', kills: 12, deaths: 14, assists: 3 },
    { playerId: '5', kills: 11, deaths: 9, assists: 4 },
    { playerId: '6', kills: 10, deaths: 18, assists: 2 },
  ],
}

test('live submission maps existing and new identities into the single secured RPC', async () => {
  let invocation: { name: string; args: Record<string, unknown> } | undefined
  const client = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      invocation = { name, args }
      return { data: 51, error: null }
    },
  } as unknown as SupabaseClient<Database>
  const id = await new SupabaseArenaRepository(client).submitMatch(validSubmission, [{ databaseId: 1, name: 'Kestrel Array', code: 'KST-07', sector: 'Test', configuration: 'cross' }])
  assert.equal(id, 51)
  assert.equal(invocation?.name, 'submit_match')
  const args = invocation?.args as { p_a_players: Array<Record<string, unknown>> }
  assert.deepEqual(args.p_a_players[0], { player_id: 1, kills: 18, deaths: 10, assists: 5 })
  assert.deepEqual(args.p_a_players[2], { username: 'APHELION', kills: 9, deaths: 12, assists: 4 })
})

test('live submission surfaces authorization and integrity failures', async () => {
  const denied = { rpc: async () => ({ data: null, error: { code: '42501', message: 'This account is not an active DEATHBOUND operator.' } }) } as unknown as SupabaseClient<Database>
  await assert.rejects(() => new SupabaseArenaRepository(denied).submitMatch(validSubmission, [{ databaseId: 1, name: 'Kestrel Array', code: 'KST-07', sector: 'Test', configuration: 'cross' }]), /not an active DEATHBOUND operator/)
  assert.equal(formatSubmissionError({ code: '23505', message: 'duplicate key' }), 'Match identifier or player username already exists.')
  assert.throws(() => toRpcParticipant({ playerId: 'local-p01', kills: 1, deaths: 1, assists: 1 }), /positive database integers/)
})
