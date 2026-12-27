import assert from 'node:assert/strict'
import test from 'node:test'
import type { MatchSubmission, StoredArenaData } from '../src/data/models.ts'
import { createSeedDataset, seedDataset } from '../src/data/seedData.ts'
import { STORAGE_KEY, applySubmission, buildLeaderboard, filterMatches, getParticipantsForTeam, getProvisionalTrend, getTeamsForMatch, mergeArenaData, persistStoredData, restoreStoredData, validateDataset, validateSubmission } from '../src/data/repository.ts'

const validSubmission = (): MatchSubmission => ({
  id: 'DB-TEST-01',
  playedAt: '2026-10-08T12:00',
  map: 'Kestrel Array',
  durationSeconds: 2040,
  teamAName: 'TEST ALPHA',
  teamBName: 'TEST BRAVO',
  teamAScore: 13,
  teamBScore: 8,
  teamA: [
    { playerId: 'p01', kills: 30, deaths: 10, assists: 8 },
    { playerId: 'p02', kills: 20, deaths: 15, assists: 10 },
    { playerId: 'p03', kills: 18, deaths: 16, assists: 7 },
  ],
  teamB: [
    { playerId: 'p04', kills: 19, deaths: 21, assists: 5 },
    { playerId: 'p05', kills: 16, deaths: 22, assists: 6 },
    { newUsername: 'TESTER', kills: 14, deaths: 24, assists: 9 },
  ],
})

test('deterministic seeding produces 24 players and 54 coherent matches', () => {
  assert.deepEqual(createSeedDataset(), createSeedDataset())
  assert.equal(seedDataset.players.length, 24)
  assert.equal(seedDataset.matches.length, 54)
  assert.equal(validateDataset(seedDataset), true)
})

test('every match has two teams, three participants per team, and six unique players', () => {
  for (const match of seedDataset.matches) {
    const teams = getTeamsForMatch(seedDataset, match.id)
    const entries = teams.flatMap((team) => getParticipantsForTeam(seedDataset, match.id, team.id))
    assert.equal(teams.length, 2)
    assert.deepEqual(teams.map((team) => getParticipantsForTeam(seedDataset, match.id, team.id).length), [3, 3])
    assert.equal(new Set(entries.map((entry) => entry.playerId)).size, 6)
  }
})

test('valid submission calculates winner, MVP, team associations, and a new player atomically', () => {
  const before = structuredClone(seedDataset)
  const result = applySubmission(seedDataset, validSubmission())
  assert.deepEqual(seedDataset, before)
  assert.equal(result.createdPlayerIds.length, 1)
  assert.equal(result.match.mvpPlayerId, 'p01')
  const teams = getTeamsForMatch(result.dataset, result.match.id)
  assert.equal(teams.find((team) => team.result === 'victory')?.name, 'TEST ALPHA')
  assert.deepEqual(teams.map((team) => getParticipantsForTeam(result.dataset, result.match.id, team.id).length), [3, 3])
  assert.equal(validateDataset(result.dataset), true)
})

test('invalid duplicate participants and negative K/D/A are rejected without changing data', () => {
  const input = validSubmission()
  input.teamB[0].playerId = 'p01'
  input.teamA[0].kills = -1
  const snapshot = JSON.stringify(seedDataset)
  const errors = validateSubmission(input, seedDataset)
  assert.ok(errors.some((error) => error.includes('distinct')))
  assert.ok(errors.some((error) => error.includes('nonnegative integers')))
  assert.throws(() => applySubmission(seedDataset, input))
  assert.equal(JSON.stringify(seedDataset), snapshot)
})

test('career aggregation and leaderboard update from submitted participant records', () => {
  const before = buildLeaderboard(seedDataset).find((player) => player.id === 'p01')!
  const result = applySubmission(seedDataset, validSubmission())
  const after = buildLeaderboard(result.dataset).find((player) => player.id === 'p01')!
  assert.equal(after.matches, before.matches + 1)
  assert.equal(after.wins, before.wins + 1)
  assert.equal(after.kills, before.kills + 30)
  assert.equal(after.deaths, before.deaths + 10)
  assert.equal(after.assists, before.assists + 8)
  assert.equal(after.kd, Number((after.kills / after.deaths).toFixed(2)))
  assert.equal(after.winRate, Math.round((after.wins / after.matches) * 100))
  assert.deepEqual(buildLeaderboard(result.dataset), buildLeaderboard(result.dataset))
})

test('live provisional trend follows the PostgreSQL view formula and five-match threshold', () => {
  const playerId = seedDataset.players[0].id
  const trend = getProvisionalTrend(seedDataset, playerId)
  assert.ok(trend.length >= 5)
  assert.ok(trend.slice(0, 4).every((point) => point.rating === 0))
  assert.ok(trend[4].rating >= 0 && trend[4].rating <= 100)
})

test('match filtering supports query, map, player, and chronological order', () => {
  const byMap = filterMatches(seedDataset, { map: 'Sunder Vault', sort: 'newest' })
  assert.ok(byMap.length > 0 && byMap.every((match) => match.map === 'Sunder Vault'))
  const byPlayer = filterMatches(seedDataset, { playerId: 'p01', sort: 'oldest' })
  assert.ok(byPlayer.length > 0 && byPlayer.every((match) => seedDataset.participants.some((entry) => entry.matchId === match.id && entry.playerId === 'p01')))
  assert.ok(new Date(byPlayer[0].playedAt).getTime() <= new Date(byPlayer.at(-1)!.playedAt).getTime())
  assert.equal(filterMatches(seedDataset, { query: 'DB-7319' })[0].id, 'DB-7319')
})

test('versioned local persistence restores valid records and ignores malformed payloads', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
  const result = applySubmission(seedDataset, validSubmission())
  const custom: StoredArenaData = { version: 1, players: result.dataset.players.filter((player) => result.createdPlayerIds.includes(player.id)), matches: [result.match], teams: result.dataset.teams.filter((team) => team.matchId === result.match.id), participants: result.dataset.participants.filter((entry) => entry.matchId === result.match.id) }
  persistStoredData(storage, custom)
  assert.deepEqual(restoreStoredData(storage), custom)
  assert.equal(validateDataset(mergeArenaData(seedDataset, restoreStoredData(storage))), true)
  values.set(STORAGE_KEY, '{malformed')
  assert.deepEqual(restoreStoredData(storage).matches, [])
})
