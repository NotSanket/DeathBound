import type { User } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ArenaDataset, LeaderboardEntry, Match, MatchSubmission, StoredArenaData } from '../data/models'
import { arenaMaps as seedMaps, seedDataset, tierDefinitions as seedTiers } from '../data/seedData'
import { applySubmission, buildLeaderboard, emptyStoredData, getMapPerformance, getParticipantsForTeam, getPlayerMatches, getPlayerTrend, getProvisionalTrend, getTeamsForMatch, LocalArenaRepository, mergeArenaData, validateSubmission } from '../data/repository'
import { SupabaseArenaRepository, type DatabaseTableName, type RemoteArenaSnapshot } from '../data/supabaseRepository'
import { supabase, supabaseEnvironment } from '../lib/supabase'

export type ArenaDataMode = 'local' | 'live'
export type ArenaConnectionStatus = 'ready' | 'loading' | 'error'
export type OperatorStatus = 'unavailable' | 'checking' | 'signed_out' | 'unauthorized' | 'authorized' | 'error'

export interface ArenaSourceState {
  mode: ArenaDataMode
  status: ArenaConnectionStatus
  configured: boolean
  projectHost: string | null
  message: string
  lastSyncedAt: string | null
  counts: Partial<Record<DatabaseTableName, number>>
}

export interface ArenaOperatorState {
  status: OperatorStatus
  userId: string | null
  email: string | null
  displayName: string | null
  message: string
}

interface ArenaDataState {
  data: ArenaDataset
  players: ArenaDataset['players']
  matches: ArenaDataset['matches']
  teams: ArenaDataset['teams']
  participants: ArenaDataset['participants']
  leaderboard: LeaderboardEntry[]
  totals: { players: number; matches: number; eliminations: number; leader: LeaderboardEntry }
  arenaMaps: typeof seedMaps
  tierDefinitions: typeof seedTiers
  localMatchCount: number
  source: ArenaSourceState
  operator: ArenaOperatorState
  signInOperator: (email: string, password: string) => Promise<void>
  signOutOperator: () => Promise<void>
  submitMatch: (input: MatchSubmission) => Promise<Match>
  resetLocalData: () => void
  refreshData: () => Promise<void>
  getPlayer: (id: string) => ArenaDataset['players'][number] | undefined
  getLeaderboardPlayer: (id: string) => LeaderboardEntry | undefined
  getMatch: (id: string) => Match | undefined
  getTeamsForMatch: (id: string) => ArenaDataset['teams']
  getParticipantsForTeam: (matchId: string, teamId: string) => ArenaDataset['participants']
  getPlayerMatches: (playerId: string) => Match[]
  getPlayerTrend: (playerId: string) => ReturnType<typeof getPlayerTrend>
  getMapPerformance: (playerId: string) => ReturnType<typeof getMapPerformance>
}

const ArenaDataContext = createContext<ArenaDataState | null>(null)
const browserStorage = () => typeof window === 'undefined' ? null : window.localStorage
const signedOutOperator = (message = 'Sign in with an authorized faculty-demo operator account.'): ArenaOperatorState => ({ status: 'signed_out', userId: null, email: null, displayName: null, message })

export function ArenaDataProvider({ children }: { children: ReactNode }) {
  const localRepository = useMemo(() => new LocalArenaRepository(browserStorage()), [])
  const remoteRepository = useMemo(() => supabase ? new SupabaseArenaRepository(supabase) : null, [])
  const mode: ArenaDataMode = remoteRepository ? 'live' : 'local'
  const [custom, setCustom] = useState<StoredArenaData>(() => localRepository.load())
  const [remote, setRemote] = useState<RemoteArenaSnapshot | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<ArenaConnectionStatus>(remoteRepository ? 'loading' : 'ready')
  const [connectionMessage, setConnectionMessage] = useState(remoteRepository ? 'Connecting to Supabase PostgreSQL…' : supabaseEnvironment.issue ?? 'Local demo repository active.')
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [operator, setOperator] = useState<ArenaOperatorState>(() => remoteRepository
    ? { status: 'checking', userId: null, email: null, displayName: null, message: 'Checking operator session…' }
    : { status: 'unavailable', userId: null, email: null, displayName: null, message: 'Operator authentication is only available in live mode.' })

  const checkOperator = useCallback(async (user: User | null) => {
    if (!supabase || !remoteRepository) return
    if (!user) {
      setOperator(signedOutOperator())
      return
    }
    setOperator({ status: 'checking', userId: user.id, email: user.email ?? null, displayName: null, message: 'Verifying the database operator allowlist…' })
    const { data: record, error } = await supabase.from('demo_operators').select('display_name, is_active').eq('user_id', user.id).maybeSingle()
    if (error) {
      setOperator({ status: 'error', userId: user.id, email: user.email ?? null, displayName: null, message: `Operator verification failed: ${error.message}` })
      return
    }
    if (!record?.is_active) {
      setOperator({ status: 'unauthorized', userId: user.id, email: user.email ?? null, displayName: record?.display_name ?? null, message: 'This authenticated account is not an active DEATHBOUND operator.' })
      return
    }
    setOperator({ status: 'authorized', userId: user.id, email: user.email ?? null, displayName: record.display_name, message: 'Authorized for atomic PostgreSQL match submission.' })
  }, [remoteRepository])

  useEffect(() => {
    if (!supabase || !remoteRepository) return
    let active = true
    const pending = new Set<number>()
    const scheduleCheck = (user: User | null) => {
      const task = window.setTimeout(() => {
        pending.delete(task)
        if (active) void checkOperator(user)
      }, 0)
      pending.add(task)
    }
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setOperator({ status: 'error', userId: null, email: null, displayName: null, message: `Unable to restore the operator session: ${error.message}` })
      else void checkOperator(data.session?.user ?? null)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) scheduleCheck(session?.user ?? null)
    })
    return () => {
      active = false
      pending.forEach((task) => window.clearTimeout(task))
      listener.subscription.unsubscribe()
    }
  }, [checkOperator, remoteRepository])

  const signInOperator = useCallback(async (email: string, password: string) => {
    if (!supabase || !remoteRepository) throw new Error('Supabase live mode is not configured.')
    setOperator({ status: 'checking', userId: null, email: email.trim(), displayName: null, message: 'Authenticating operator…' })
    const { data: auth, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setOperator(signedOutOperator(error.message))
      throw new Error(error.message)
    }
    await checkOperator(auth.user)
  }, [checkOperator, remoteRepository])

  const signOutOperator = useCallback(async () => {
    if (!supabase || !remoteRepository) return
    const { error } = await supabase.auth.signOut()
    if (error) throw new Error(error.message)
    setOperator(signedOutOperator('Operator session closed.'))
  }, [remoteRepository])

  const refreshData = useCallback(async () => {
    if (!remoteRepository) return
    setConnectionStatus('loading')
    setConnectionMessage('Reading normalized PostgreSQL records…')
    try {
      const snapshot = await remoteRepository.load()
      setRemote(snapshot)
      setLastSyncedAt(new Date().toISOString())
      setConnectionStatus('ready')
      setConnectionMessage('Live Supabase PostgreSQL records are authoritative. Phase 3B secure operator submission is available.')
    } catch (error) {
      setRemote(null)
      setConnectionStatus('error')
      setConnectionMessage(error instanceof Error ? error.message : 'Unable to read the configured Supabase project.')
    }
  }, [remoteRepository])

  useEffect(() => {
    void Promise.resolve().then(refreshData)
  }, [refreshData])

  const localData = useMemo(() => mergeArenaData(seedDataset, custom), [custom])
  const data = mode === 'live' && remote ? remote.data : localData
  const leaderboard = useMemo(() => mode === 'live' && remote ? remote.leaderboard : buildLeaderboard(data), [data, mode, remote])
  const maps = mode === 'live' && remote ? remote.maps : seedMaps
  const tiers = mode === 'live' && remote ? remote.tiers : seedTiers

  const submitMatch = useCallback(async (input: MatchSubmission) => {
    if (mode === 'live') {
      if (!remoteRepository || !remote) throw new Error('Live PostgreSQL records are not ready.')
      if (operator.status !== 'authorized') throw new Error('An active DEATHBOUND operator session is required.')
      const errors = validateSubmission(input, data, maps.map((map) => map.name))
      if (errors.length) throw new Error(errors.join('\n'))
      const databaseMatchId = await remoteRepository.submitMatch(input, maps)
      let snapshot: RemoteArenaSnapshot
      try {
        snapshot = await remoteRepository.load()
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Unable to reload PostgreSQL records.'
        setConnectionStatus('error')
        setConnectionMessage(`Match committed as database ID ${databaseMatchId}, but the live refresh failed: ${detail}`)
        throw new Error(`PostgreSQL committed match ${input.id.trim().toUpperCase()} (database ID ${databaseMatchId}), but refresh failed. Do not resubmit; retry the live connection.`)
      }
      setRemote(snapshot)
      setLastSyncedAt(new Date().toISOString())
      setConnectionStatus('ready')
      setConnectionMessage('Live PostgreSQL data refreshed after an atomic match commit.')
      const created = snapshot.data.matches.find((match) => match.id.toLowerCase() === input.id.trim().toLowerCase())
      if (!created) throw new Error(`PostgreSQL committed database match ID ${databaseMatchId}, but the refreshed read model did not expose it. Do not resubmit; check completed-record RLS policies.`)
      return created
    }
    const result = applySubmission(data, input)
    const newPlayers = result.createdPlayerIds.map((id) => result.dataset.players.find((player) => player.id === id)!).filter(Boolean)
    const next: StoredArenaData = {
      version: 1,
      players: [...custom.players, ...newPlayers],
      matches: [result.match, ...custom.matches],
      teams: [...custom.teams, ...result.dataset.teams.filter((team) => team.matchId === result.match.id)],
      participants: [...custom.participants, ...result.dataset.participants.filter((entry) => entry.matchId === result.match.id)],
    }
    localRepository.save(next)
    setCustom(next)
    return result.match
  }, [custom, data, localRepository, maps, mode, operator.status, remote, remoteRepository])

  const resetLocalData = useCallback(() => {
    if (mode !== 'local') return
    localRepository.clear()
    setCustom(emptyStoredData())
  }, [localRepository, mode])

  const source = useMemo<ArenaSourceState>(() => ({
    mode, status: connectionStatus, configured: supabaseEnvironment.configured, projectHost: supabaseEnvironment.projectHost,
    message: connectionMessage, lastSyncedAt,
    counts: mode === 'live' ? remote?.counts ?? {} : { players: data.players.length, maps: maps.length, matches: data.matches.length, match_teams: data.teams.length, match_participants: data.participants.length },
  }), [connectionMessage, connectionStatus, data, lastSyncedAt, maps.length, mode, remote])

  const value = useMemo<ArenaDataState>(() => ({
    data, players: data.players, matches: data.matches, teams: data.teams, participants: data.participants, leaderboard,
    totals: { players: data.players.length, matches: data.matches.length, eliminations: data.participants.reduce((sum, entry) => sum + entry.kills, 0), leader: leaderboard[0] },
    arenaMaps: maps, tierDefinitions: tiers, localMatchCount: mode === 'local' ? custom.matches.length : 0,
    source, operator, signInOperator, signOutOperator, submitMatch, resetLocalData, refreshData,
    getPlayer: (id) => data.players.find((player) => player.id === id),
    getLeaderboardPlayer: (id) => leaderboard.find((player) => player.id === id),
    getMatch: (id) => data.matches.find((match) => match.id === id),
    getTeamsForMatch: (id) => getTeamsForMatch(data, id),
    getParticipantsForTeam: (matchId, teamId) => getParticipantsForTeam(data, matchId, teamId),
    getPlayerMatches: (playerId) => getPlayerMatches(data, playerId),
    getPlayerTrend: (playerId) => mode === 'live' ? getProvisionalTrend(data, playerId) : getPlayerTrend(data, playerId),
    getMapPerformance: (playerId) => mode === 'live' ? remote?.mapPerformanceByPlayer[playerId] ?? [] : getMapPerformance(data, playerId),
  }), [custom.matches.length, data, leaderboard, maps, mode, operator, refreshData, remote, resetLocalData, signInOperator, signOutOperator, source, submitMatch, tiers])

  return <ArenaDataContext.Provider value={value}>{children}</ArenaDataContext.Provider>
}

export function ArenaDataBoundary({ children }: { children: ReactNode }) {
  const { source, refreshData } = useArenaData()
  if (source.mode === 'live' && source.status !== 'ready') return <main className="database-boundary"><span>DB // LIVE READ LINK</span><h1>{source.status === 'loading' ? 'Connecting to PostgreSQL' : 'Database link unavailable'}</h1><p>{source.message}</p>{source.status === 'error' && <button className="primary-action" onClick={() => void refreshData()}>Retry secure connection</button>}<small>No local demo records are displayed while a configured live connection is unavailable.</small></main>
  return children
}

// eslint-disable-next-line react-refresh/only-export-components
export function useArenaData() {
  const context = useContext(ArenaDataContext)
  if (!context) throw new Error('useArenaData must be used inside ArenaDataProvider')
  return context
}
