import type { SupabaseClient } from '@supabase/supabase-js'
import type { ArenaDataset, ArenaMap, LeaderboardEntry, MapPerformance, MatchSubmission, ParticipantSubmission, SkillTier, TierDefinition } from './models.ts'
import type { Database, LeaderboardRow, MapPerformanceRow, MapRow, MatchParticipantRow, MatchRow, MatchTeamRow, PlayerRow, TierRow } from './database.types.ts'
import { mvpValue, validateDataset } from './repository.ts'

export type DatabaseTableName = 'players' | 'maps' | 'matches' | 'match_teams' | 'match_participants'

export interface RemoteArenaSnapshot {
  data: ArenaDataset
  maps: ArenaMap[]
  tiers: TierDefinition[]
  leaderboard: LeaderboardEntry[]
  mapPerformanceByPlayer: Record<string, MapPerformance[]>
  counts: Record<DatabaseTableName, number>
}

export interface RemoteRows {
  players: PlayerRow[]
  maps: MapRow[]
  matches: MatchRow[]
  teams: MatchTeamRow[]
  participants: MatchParticipantRow[]
  tiers: TierRow[]
  leaderboard: LeaderboardRow[]
  mapPerformance: MapPerformanceRow[]
}

const tierColors: Record<SkillTier, string> = {
  Unranked: '#8E838D', Bronze: '#A66F55', Silver: '#C3BEC7', Gold: '#D5B68A', Diamond: '#A8C9C3', Elite: '#A89CC7',
}

const isSkillTier = (tier: string | null): tier is SkillTier => ['Unranked', 'Bronze', 'Silver', 'Gold', 'Diamond', 'Elite'].includes(tier ?? '')

const mapConfiguration = (code: string): ArenaMap['configuration'] => ({
  'KST-07': 'cross', 'UV-12': 'vault', 'HD-05': 'split', 'OR-09': 'ring',
})[code] as ArenaMap['configuration'] ?? 'ring'

export type RpcParticipant = { player_id?: number; username?: string; kills: number; deaths: number; assists: number }

export function toRpcParticipant(slot: ParticipantSubmission): RpcParticipant {
  const statistics = { kills: slot.kills, deaths: slot.deaths, assists: slot.assists }
  if (slot.playerId) {
    const playerId = Number(slot.playerId)
    if (!Number.isSafeInteger(playerId) || playerId <= 0) throw new Error('Live player identifiers must be positive database integers.')
    return { player_id: playerId, ...statistics }
  }
  const username = slot.newUsername?.trim().toUpperCase()
  if (!username) throw new Error('Every new live player requires a username.')
  return { username, ...statistics }
}

export function formatSubmissionError(error: { code?: string; message: string }) {
  if (error.code === '42501' || /not an active deathbound operator|authentication required|permission denied/i.test(error.message)) return error.message
  if (error.code === '23505' || /already exists|duplicate key/i.test(error.message)) return 'Match identifier or player username already exists.'
  if (error.code === '23503') return 'A selected player or map no longer exists. Refresh live data and try again.'
  return error.message || 'The database rejected this match report.'
}

export function mapRemoteRows(rows: RemoteRows): RemoteArenaSnapshot {
  if (!rows.players.length || !rows.matches.length) throw new Error('Supabase returned no completed arena records. Confirm that the populated project and read migration are configured.')

  const maps: ArenaMap[] = rows.maps.map((map) => ({ databaseId: map.map_id, name: map.map_name, code: map.map_code, sector: map.description ?? 'PostgreSQL arena record', configuration: mapConfiguration(map.map_code) }))
  const mapById = new Map(rows.maps.map((map) => [map.map_id, map]))
  const matchCodeById = new Map(rows.matches.map((match) => [match.match_id, match.match_code]))
  const players = rows.players.map((player) => ({ id: String(player.player_id), username: player.username, callsign: 'PostgreSQL competitor', countryCode: 'DB', joinedAt: player.joined_at }))
  const teams = rows.teams.map((team) => {
    const opponent = rows.teams.find((candidate) => candidate.match_id === team.match_id && candidate.team_id !== team.team_id)
    if (!opponent) throw new Error(`Match ${team.match_id} does not contain two database teams.`)
    return { id: String(team.team_id), matchId: matchCodeById.get(team.match_id) ?? '', name: team.team_name, side: team.side, score: team.score, result: team.score > opponent.score ? 'victory' as const : 'defeat' as const }
  })
  const participants = rows.participants.map((entry) => ({ matchId: matchCodeById.get(entry.match_id) ?? '', playerId: String(entry.player_id), teamId: String(entry.team_id), kills: entry.kills, deaths: entry.deaths, assists: entry.assists }))
  const matches = rows.matches.map((match) => {
    const matchParticipants = rows.participants.filter((entry) => entry.match_id === match.match_id)
    const mvp = [...matchParticipants].sort((a, b) => mvpValue(b) - mvpValue(a) || String(a.player_id).localeCompare(String(b.player_id)))[0]
    if (!mvp) throw new Error(`Match ${match.match_code} has no database participants.`)
    const map = mapById.get(match.map_id)
    if (!map) throw new Error(`Match ${match.match_code} references unknown map ${match.map_id}.`)
    return { id: match.match_code, map: map.map_name, playedAt: match.played_at, durationSeconds: match.duration_seconds, mvpPlayerId: String(mvp.player_id) }
  }).sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())
  const data: ArenaDataset = { players, matches, teams, participants }
  if (!validateDataset(data)) throw new Error('Supabase records violate the completed 3v3 relational contract. Check RLS visibility and database integrity.')

  const playerById = new Map(players.map((player) => [player.id, player]))
  const leaderboard = rows.leaderboard.map((entry) => {
    const id = String(entry.player_id)
    const player = playerById.get(id)
    if (!player) throw new Error(`Leaderboard references unknown player ${id}.`)
    const matchesPlayed = Number(entry.matches_played ?? 0)
    const wins = Number(entry.wins ?? 0)
    return {
      ...player,
      rank: Number(entry.position ?? 0),
      rating: Number(entry.provisional_score ?? 0),
      tier: isSkillTier(entry.tier) ? entry.tier : 'Unranked',
      kills: Number(entry.kills ?? 0), deaths: Number(entry.deaths ?? 0), assists: Number(entry.assists ?? 0),
      matches: matchesPlayed, wins, losses: matchesPlayed - wins,
      kd: Number(entry.kd_ratio ?? 0), kda: Number(entry.kda ?? 0), winRate: Math.round(Number(entry.win_rate_pct ?? 0)),
      averageKills: matchesPlayed ? Number((Number(entry.kills ?? 0) / matchesPlayed).toFixed(1)) : 0,
    }
  }).sort((a, b) => a.rank - b.rank)
  if (leaderboard.length !== players.length) throw new Error('The competitive leaderboard is incomplete. Confirm analytical view permissions and RLS policies.')

  const mapPerformanceByPlayer = rows.mapPerformance.reduce<Record<string, MapPerformance[]>>((result, entry) => {
    if (entry.player_id == null || !entry.map_name) return result
    const playerId = String(entry.player_id)
    const assists = participants.filter((participant) => participant.playerId === playerId && matches.find((match) => match.id === participant.matchId)?.map === entry.map_name).reduce((sum, participant) => sum + participant.assists, 0)
    const matchesPlayed = Number(entry.matches_played ?? 0)
    const wins = Number(entry.wins ?? 0)
    const performance: MapPerformance = { map: entry.map_name, matches: matchesPlayed, wins, kills: Number(entry.kills ?? 0), deaths: Number(entry.deaths ?? 0), assists, kd: Number(entry.kd_ratio ?? 0), winRate: matchesPlayed ? Math.round((wins / matchesPlayed) * 100) : 0 }
    result[playerId] = [...(result[playerId] ?? []), performance].sort((a, b) => b.winRate - a.winRate || b.kd - a.kd)
    return result
  }, {})

  const tiers: TierDefinition[] = [
    { id: 'Unranked', threshold: 0, description: 'Fewer than five completed matches', color: tierColors.Unranked },
    ...rows.tiers.sort((a, b) => a.minimum_score - b.minimum_score).filter((tier): tier is TierRow & { tier_name: SkillTier } => isSkillTier(tier.tier_name) && tier.tier_name !== 'Unranked').map((tier) => ({ id: tier.tier_name, threshold: Number(tier.minimum_score), description: `${tier.minimum_score}–${tier.maximum_score} provisional database score`, color: tierColors[tier.tier_name] })),
  ]

  return { data, maps, tiers, leaderboard, mapPerformanceByPlayer, counts: { players: rows.players.length, maps: rows.maps.length, matches: rows.matches.length, match_teams: rows.teams.length, match_participants: rows.participants.length } }
}

export class SupabaseArenaRepository {
  private readonly client: SupabaseClient<Database>

  constructor(client: SupabaseClient<Database>) {
    this.client = client
  }

  async load(): Promise<RemoteArenaSnapshot> {
    const [players, maps, matches, teams, participants, tiers, leaderboard, mapPerformance] = await Promise.all([
      this.client.from('players').select('*').order('player_id'),
      this.client.from('maps').select('*').order('map_id'),
      this.client.from('matches').select('*').eq('status', 'completed').order('played_at', { ascending: false }),
      this.client.from('match_teams').select('*').order('match_id').order('side'),
      this.client.from('match_participants').select('*').order('match_id').order('team_id'),
      this.client.from('skill_tiers').select('*').order('minimum_score'),
      this.client.from('competitive_leaderboard').select('*').order('position'),
      this.client.from('player_map_performance').select('*').order('player_id'),
    ])
    const failures = [
      ['players', players.error], ['maps', maps.error], ['matches', matches.error], ['match_teams', teams.error],
      ['match_participants', participants.error], ['skill_tiers', tiers.error], ['competitive_leaderboard', leaderboard.error], ['player_map_performance', mapPerformance.error],
    ] as const
    const failure = failures.find(([, error]) => error)
    if (failure?.[1]) throw new Error(`Supabase ${failure[0]} read failed: ${failure[1].message}`)
    return mapRemoteRows({
      players: players.data ?? [], maps: maps.data ?? [], matches: matches.data ?? [], teams: teams.data ?? [],
      participants: participants.data ?? [], tiers: tiers.data ?? [], leaderboard: leaderboard.data ?? [], mapPerformance: mapPerformance.data ?? [],
    })
  }

  async submitMatch(input: MatchSubmission, maps: ArenaMap[]): Promise<number> {
    const map = maps.find((entry) => entry.name === input.map)
    if (!map?.databaseId) throw new Error('The selected arena map is not linked to a PostgreSQL record.')
    const { data, error } = await this.client.rpc('submit_match', {
      p_match_code: input.id.trim().toUpperCase(),
      p_map_id: map.databaseId,
      p_played_at: new Date(input.playedAt).toISOString(),
      p_duration_seconds: input.durationSeconds,
      p_a_name: input.teamAName.trim().toUpperCase(),
      p_a_score: input.teamAScore,
      p_a_players: input.teamA.map(toRpcParticipant),
      p_b_name: input.teamBName.trim().toUpperCase(),
      p_b_score: input.teamBScore,
      p_b_players: input.teamB.map(toRpcParticipant),
    })
    if (error) throw new Error(formatSubmissionError(error))
    const matchId = Number(data)
    if (!Number.isSafeInteger(matchId) || matchId <= 0) throw new Error('The database did not return a valid match identifier.')
    return matchId
  }
}
