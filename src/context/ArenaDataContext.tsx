import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import type { ArenaDataset, LeaderboardEntry, Match, MatchSubmission, StoredArenaData } from '../data/models'
import { arenaMaps as seedMaps, seedDataset, tierDefinitions as seedTiers } from '../data/seedData'
import { applySubmission, buildLeaderboard, emptyStoredData, getMapPerformance, getParticipantsForTeam, getPlayerMatches, getPlayerTrend, getProvisionalTrend, getTeamsForMatch, LocalArenaRepository, mergeArenaData } from '../data/repository'
import { SupabaseArenaRepository, type DatabasePage, type DatabaseTableName, type MatchEvidence, type RemoteArenaSnapshot, type ShowcaseId } from '../data/supabaseRepository'
import { supabase, supabaseEnvironment } from '../lib/supabase'

export type ArenaDataMode = 'local' | 'live'
export type ArenaConnectionStatus = 'ready' | 'loading' | 'error'

export interface ArenaSourceState {
  mode: ArenaDataMode
  status: ArenaConnectionStatus
  configured: boolean
  projectHost: string | null
  message: string
  lastSyncedAt: string | null
  counts: Partial<Record<DatabaseTableName, number>>
}

export interface ArenaAuthState {
  loading: boolean
  signedIn: boolean
  email: string | null
  isOperator: boolean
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
  auth: ArenaAuthState
  submitMatch: (input: MatchSubmission) => Promise<Match>
  resetLocalData: () => void
  refreshData: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  getPlayer: (id: string) => ArenaDataset['players'][number] | undefined
  getLeaderboardPlayer: (id: string) => LeaderboardEntry | undefined
  getMatch: (id: string) => Match | undefined
  getTeamsForMatch: (id: string) => ArenaDataset['teams']
  getParticipantsForTeam: (matchId: string, teamId: string) => ArenaDataset['participants']
  getPlayerMatches: (playerId: string) => Match[]
  getPlayerTrend: (playerId: string) => ReturnType<typeof getPlayerTrend>
  getMapPerformance: (playerId: string) => ReturnType<typeof getMapPerformance>
  getDatabasePage: (table: DatabaseTableName, page: number, pageSize: number) => Promise<DatabasePage>
  runDatabaseShowcase: (showcase: ShowcaseId) => Promise<Record<string, unknown>[]>
  getMatchEvidence: (matchCode: string) => Promise<MatchEvidence>
}

const ArenaDataContext = createContext<ArenaDataState | null>(null)
const browserStorage = () => typeof window === 'undefined' ? null : window.localStorage

export function ArenaDataProvider({ children }: { children: ReactNode }) {
  const localRepository = useMemo(() => new LocalArenaRepository(browserStorage()), [])
  const remoteRepository = useMemo(() => supabase ? new SupabaseArenaRepository(supabase) : null, [])
  const mode: ArenaDataMode = remoteRepository ? 'live' : 'local'
  const [custom, setCustom] = useState<StoredArenaData>(() => localRepository.load())
  const [remote, setRemote] = useState<RemoteArenaSnapshot | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<ArenaConnectionStatus>(remoteRepository ? 'loading' : 'ready')
  const [connectionMessage, setConnectionMessage] = useState(remoteRepository ? 'Connecting to Supabase PostgreSQL…' : supabaseEnvironment.issue ?? 'Local demo repository active.')
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [authUser, setAuthUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [isOperator, setIsOperator] = useState(false)

  const refreshData = useCallback(async () => {
    if (!remoteRepository) return
    setConnectionStatus('loading')
    setConnectionMessage('Reading normalized PostgreSQL records…')
    try {
      const snapshot = await remoteRepository.load()
      setRemote(snapshot)
      setLastSyncedAt(new Date().toISOString())
      setConnectionStatus('ready')
      setConnectionMessage('Live Supabase PostgreSQL records are authoritative.')
    } catch (error) {
      setConnectionStatus('error')
      setConnectionMessage(error instanceof Error ? error.message : 'Unable to read the configured Supabase project.')
    }
  }, [remoteRepository])

  useEffect(() => {
    void Promise.resolve().then(refreshData)
  }, [refreshData])

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (active) { setAuthUser(data.session?.user ?? null); setAuthLoading(false) }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(session?.user ?? null)
      setAuthLoading(false)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!authUser || !remoteRepository) {
      void Promise.resolve().then(() => setIsOperator(false))
      return
    }
    let active = true
    void remoteRepository.isOperator().then((allowed) => { if (active) setIsOperator(allowed) })
    return () => { active = false }
  }, [authUser, remoteRepository])

  const localData = useMemo(() => mergeArenaData(seedDataset, custom), [custom])
  const data = mode === 'live' && remote ? remote.data : localData
  const leaderboard = useMemo(() => mode === 'live' && remote ? remote.leaderboard : buildLeaderboard(data), [data, mode, remote])
  const maps = mode === 'live' && remote ? remote.maps : seedMaps
  const tiers = mode === 'live' && remote ? remote.tiers : seedTiers

  const submitMatch = useCallback(async (input: MatchSubmission) => {
    if (mode === 'live') {
      if (!remoteRepository || !remote) throw new Error('Live database connection is not ready.')
      if (!authUser || !isOperator) throw new Error('Sign in as an authorized demo operator before submitting a live match.')
      const matchCode = await remoteRepository.submitMatch(input)
      const snapshot = await remoteRepository.load()
      setRemote(snapshot)
      setConnectionStatus('ready')
      setConnectionMessage('Live Supabase PostgreSQL records are authoritative.')
      setLastSyncedAt(new Date().toISOString())
      const match = snapshot.data.matches.find((entry) => entry.id === matchCode)
      if (!match) throw new Error(`Created match ${matchCode} was not returned by the refreshed database view.`)
      return match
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
  }, [authUser, custom, data, isOperator, localRepository, mode, remote, remoteRepository])

  const resetLocalData = useCallback(() => {
    if (mode !== 'local') return
    localRepository.clear()
    setCustom(emptyStoredData())
  }, [localRepository, mode])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured in this build.')
    const result = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (result.error) throw new Error(result.error.message)
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    const result = await supabase.auth.signOut()
    if (result.error) throw new Error(result.error.message)
  }, [])

  const requireRemote = useCallback(() => {
    if (!remoteRepository || connectionStatus !== 'ready') throw new Error('A ready live Supabase connection is required for Database Lab queries.')
    return remoteRepository
  }, [connectionStatus, remoteRepository])

  const source = useMemo<ArenaSourceState>(() => ({
    mode, status: connectionStatus, configured: supabaseEnvironment.configured, projectHost: supabaseEnvironment.projectHost,
    message: connectionMessage, lastSyncedAt,
    counts: mode === 'live' ? remote?.counts ?? {} : { players: data.players.length, maps: maps.length, matches: data.matches.length, match_teams: data.teams.length, match_participants: data.participants.length },
  }), [connectionMessage, connectionStatus, data, lastSyncedAt, maps.length, mode, remote])

  const value = useMemo<ArenaDataState>(() => ({
    data, players: data.players, matches: data.matches, teams: data.teams, participants: data.participants, leaderboard,
    totals: { players: data.players.length, matches: data.matches.length, eliminations: data.participants.reduce((sum, entry) => sum + entry.kills, 0), leader: leaderboard[0] },
    arenaMaps: maps, tierDefinitions: tiers, localMatchCount: mode === 'local' ? custom.matches.length : 0,
    source, auth: { loading: authLoading, signedIn: Boolean(authUser), email: authUser?.email ?? null, isOperator },
    submitMatch, resetLocalData, refreshData, signIn, signOut,
    getPlayer: (id) => data.players.find((player) => player.id === id),
    getLeaderboardPlayer: (id) => leaderboard.find((player) => player.id === id),
    getMatch: (id) => data.matches.find((match) => match.id === id),
    getTeamsForMatch: (id) => getTeamsForMatch(data, id),
    getParticipantsForTeam: (matchId, teamId) => getParticipantsForTeam(data, matchId, teamId),
    getPlayerMatches: (playerId) => getPlayerMatches(data, playerId),
    getPlayerTrend: (playerId) => mode === 'live' ? getProvisionalTrend(data, playerId) : getPlayerTrend(data, playerId),
    getMapPerformance: (playerId) => mode === 'live' ? remote?.mapPerformanceByPlayer[playerId] ?? [] : getMapPerformance(data, playerId),
    getDatabasePage: (table, page, pageSize) => requireRemote().tablePage(table, page, pageSize),
    runDatabaseShowcase: (showcase) => requireRemote().runShowcase(showcase),
    getMatchEvidence: (matchCode) => requireRemote().matchEvidence(matchCode),
  }), [authLoading, authUser, custom.matches.length, data, isOperator, leaderboard, maps, mode, refreshData, remote, requireRemote, resetLocalData, signIn, signOut, source, submitMatch, tiers])

  return <ArenaDataContext.Provider value={value}>{children}</ArenaDataContext.Provider>
}

export function ArenaDataBoundary({ children }: { children: ReactNode }) {
  const { source, refreshData } = useArenaData()
  if (source.mode === 'live' && source.status !== 'ready') return <main className="database-boundary"><span>DB // LIVE LINK</span><h1>{source.status === 'loading' ? 'Connecting to PostgreSQL' : 'Database link unavailable'}</h1><p>{source.message}</p>{source.status === 'error' && <button className="primary-action" onClick={() => void refreshData()}>Retry secure connection</button>}<small>No local demo records are displayed while a configured live connection is unavailable.</small></main>
  return children
}

// eslint-disable-next-line react-refresh/only-export-components
export function useArenaData() {
  const context = useContext(ArenaDataContext)
  if (!context) throw new Error('useArenaData must be used inside ArenaDataProvider')
  return context
}
