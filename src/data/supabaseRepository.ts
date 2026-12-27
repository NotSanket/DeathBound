import type { SupabaseClient } from '@supabase/supabase-js'
import type { ArenaDataset, ArenaMap, LeaderboardEntry, MapPerformance, MatchSubmission, SkillTier, TierDefinition } from './models.ts'
import type { Database, Json, LeaderboardRow, MapPerformanceRow, MapRow, MatchParticipantRow, MatchRow, MatchTeamRow, PlayerRow, TierRow } from './database.types.ts'
import { mvpValue, validateDataset } from './repository.ts'

export type DatabaseTableName = 'players' | 'maps' | 'matches' | 'match_teams' | 'match_participants'
export type ShowcaseId = 'player_match_join' | 'career_stats' | 'match_history' | 'leaderboard' | 'map_analytics'

export interface DatabasePage {
  rows: Record<string, unknown>[]
  count: number
  page: number
  pageSize: number
}

export interface MatchEvidence {
  match: Record<string, unknown>[]
  teams: Record<string, unknown>[]
  participants: Record<string, unknown>[]
}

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

const toRecords = (rows: object[] | null): Record<string, unknown>[] => (rows ?? []).map((row) => ({ ...row }))

export function mapRemoteRows(rows: RemoteRows): RemoteArenaSnapshot {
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
    const mvp = [...matchParticipants].sort((a, b) => mvpValue(b) - mvpValue(a) || a.player_id - b.player_id)[0]
    if (!mvp) throw new Error(`Match ${match.match_code} has no database participants.`)
    const map = mapById.get(match.map_id)
    if (!map) throw new Error(`Match ${match.match_code} references unknown map ${match.map_id}.`)
    return { id: match.match_code, map: map.map_name, playedAt: match.played_at, durationSeconds: match.duration_seconds, mvpPlayerId: String(mvp.player_id) }
  }).sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())
  const data: ArenaDataset = { players, matches, teams, participants }
  if (!validateDataset(data)) throw new Error('Supabase returned records that violate the completed 3v3 contract.')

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

export function buildRemoteSubmissionPayload(input: MatchSubmission, mapId: number): Json {
  const participant = (slot: MatchSubmission['teamA'][number]) => ({ player_id: slot.playerId ? Number(slot.playerId) : null, new_username: slot.playerId ? null : slot.newUsername?.trim().toUpperCase(), kills: slot.kills, deaths: slot.deaths, assists: slot.assists })
  return {
    match_code: input.id.trim().toUpperCase(), map_id: mapId, played_at: new Date(input.playedAt).toISOString(), duration_seconds: input.durationSeconds,
    team_a: { name: input.teamAName.trim().toUpperCase(), score: input.teamAScore, players: input.teamA.map(participant) },
    team_b: { name: input.teamBName.trim().toUpperCase(), score: input.teamBScore, players: input.teamB.map(participant) },
  }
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
    const failure = [players, maps, matches, teams, participants, tiers, leaderboard, mapPerformance].find((result) => result.error)?.error
    if (failure) throw new Error(failure.message)
    return mapRemoteRows({ players: players.data ?? [], maps: maps.data ?? [], matches: matches.data ?? [], teams: teams.data ?? [], participants: participants.data ?? [], tiers: tiers.data ?? [], leaderboard: leaderboard.data ?? [], mapPerformance: mapPerformance.data ?? [] })
  }

  async submitMatch(input: MatchSubmission) {
    const mapResult = await this.client.from('maps').select('map_id').eq('map_name', input.map).single()
    if (mapResult.error) throw new Error(mapResult.error.message)
    const result = await this.client.rpc('submit_match_with_players', { p_submission: buildRemoteSubmissionPayload(input, mapResult.data.map_id) })
    if (result.error) throw new Error(result.error.message)
    const created = result.data?.[0]
    if (!created) throw new Error('The database did not return the created match.')
    return created.match_code
  }

  async isOperator() {
    const result = await this.client.rpc('is_demo_operator')
    if (result.error) return false
    return result.data === true
  }

  async tablePage(table: DatabaseTableName, page: number, pageSize: number): Promise<DatabasePage> {
    const from = Math.max(0, page - 1) * pageSize
    const to = from + pageSize - 1
    const result = table === 'players' ? await this.client.from('players').select('*', { count: 'exact' }).order('player_id').range(from, to)
      : table === 'maps' ? await this.client.from('maps').select('*', { count: 'exact' }).order('map_id').range(from, to)
      : table === 'matches' ? await this.client.from('matches').select('*', { count: 'exact' }).order('played_at', { ascending: false }).range(from, to)
      : table === 'match_teams' ? await this.client.from('match_teams').select('*', { count: 'exact' }).order('match_id', { ascending: false }).range(from, to)
      : await this.client.from('match_participants').select('*', { count: 'exact' }).order('match_id', { ascending: false }).range(from, to)
    if (result.error) throw new Error(result.error.message)
    return { rows: toRecords(result.data), count: result.count ?? 0, page, pageSize }
  }

  async runShowcase(showcase: ShowcaseId): Promise<Record<string, unknown>[]> {
    const result = showcase === 'player_match_join' ? await this.client.from('player_match_details').select('*').order('played_at', { ascending: false }).limit(18)
      : showcase === 'career_stats' ? await this.client.from('player_career_stats').select('*').order('kills', { ascending: false }).limit(12)
      : showcase === 'match_history' ? await this.client.from('match_results').select('*').order('played_at', { ascending: false }).limit(12)
      : showcase === 'leaderboard' ? await this.client.from('competitive_leaderboard').select('*').order('position').limit(12)
      : await this.client.from('player_map_performance').select('*').order('matches_played', { ascending: false }).limit(12)
    if (result.error) throw new Error(result.error.message)
    return toRecords(result.data)
  }

  async matchEvidence(matchCode: string): Promise<MatchEvidence> {
    const match = await this.client.from('matches').select('*').eq('match_code', matchCode).single()
    if (match.error) throw new Error(match.error.message)
    const [teams, participants] = await Promise.all([
      this.client.from('match_teams').select('*').eq('match_id', match.data.match_id).order('side'),
      this.client.from('match_participants').select('*').eq('match_id', match.data.match_id).order('team_id').order('kills', { ascending: false }),
    ])
    if (teams.error) throw new Error(teams.error.message)
    if (participants.error) throw new Error(participants.error.message)
    return { match: toRecords([match.data]), teams: toRecords(teams.data), participants: toRecords(participants.data) }
  }
}
