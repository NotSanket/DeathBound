import { Braces, ChevronLeft, ChevronRight, CircleCheck, Database, KeyRound, Link2, LockKeyhole, LogIn, LogOut, Play, RefreshCw, Server, ShieldCheck, Table2 } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { OperationsHeader } from '../components/Phase2Primitives'
import { useArenaData } from '../context/ArenaDataContext'
import type { DatabasePage, DatabaseTableName, MatchEvidence, ShowcaseId } from '../data/supabaseRepository'

const tableNames: DatabaseTableName[] = ['players', 'maps', 'matches', 'match_teams', 'match_participants']

const schemaTables = [
  { name: 'players', key: 'player_id', fields: ['player_id PK', 'username UK', 'joined_at'], detail: 'Competitor identity' },
  { name: 'maps', key: 'map_id', fields: ['map_id PK', 'map_code UK', 'map_name UK'], detail: 'Arena catalogue' },
  { name: 'matches', key: 'match_id', fields: ['match_id PK', 'map_id FK', 'match_code UK', 'status'], detail: 'Encounter header' },
  { name: 'match_teams', key: 'team_id', fields: ['team_id PK', 'match_id FK', 'side', 'score'], detail: 'Two sides per match' },
  { name: 'match_participants', key: 'participant_id', fields: ['participant_id PK', 'match_id FK', 'team_id FK', 'player_id FK', 'K / D / A'], detail: 'Six player facts' },
]

const relationships = [
  ['maps.map_id', 'matches.map_id', '1 : many'],
  ['matches.match_id', 'match_teams.match_id', '1 : 2 completed'],
  ['matches.match_id', 'match_participants.match_id', '1 : 6 completed'],
  ['match_teams.(match_id, team_id)', 'match_participants.(match_id, team_id)', '1 : 3 completed'],
  ['players.player_id', 'match_participants.player_id', '1 : many'],
]

const showcases: { id: ShowcaseId; label: string; summary: string; sql: string }[] = [
  { id: 'player_match_join', label: 'Player-match JOIN', summary: 'Five normalized relations produce one readable combat row per participant.', sql: `SELECT m.match_code, mp.map_name, t.side, t.team_name, t.score,
       pl.username, p.kills, p.deaths, p.assists
FROM matches m
JOIN maps mp ON mp.map_id = m.map_id
JOIN match_teams t ON t.match_id = m.match_id
JOIN match_participants p ON p.match_id = m.match_id AND p.team_id = t.team_id
JOIN players pl ON pl.player_id = p.player_id
WHERE m.status = 'completed';` },
  { id: 'career_stats', label: 'Career statistics', summary: 'A security-invoker view aggregates career output from completed matches.', sql: `SELECT username, matches_played, wins, losses, kills, deaths,
       assists, kd_ratio, kda, win_rate_pct
FROM player_career_stats
ORDER BY kills DESC;` },
  { id: 'match_history', label: 'Match history', summary: 'The match_results view resolves map and both team records.', sql: `SELECT match_code, played_at, map_name, team_a, score_a,
       team_b, score_b, winning_team
FROM match_results
ORDER BY played_at DESC;` },
  { id: 'leaderboard', label: 'Leaderboard', summary: 'Window ranking and the documented provisional score stay in PostgreSQL.', sql: `SELECT position, username, tier, provisional_score,
       wins, kd_ratio, win_rate_pct
FROM competitive_leaderboard
ORDER BY position;` },
  { id: 'map_analytics', label: 'Map-wise analytics', summary: 'GROUP BY derives each player’s completed-match map performance.', sql: `SELECT username, map_name, matches_played, wins, kills, kd_ratio
FROM player_map_performance
ORDER BY matches_played DESC, kills DESC;` },
]

const emptyPage: DatabasePage = { rows: [], count: 0, page: 1, pageSize: 10 }

export function DatabaseLabPage() {
  const { source, auth, matches, refreshData, signIn, signOut, getDatabasePage, runDatabaseShowcase, getMatchEvidence } = useArenaData()
  const [table, setTable] = useState<DatabaseTableName>('players')
  const [page, setPage] = useState(1)
  const [tableData, setTableData] = useState<DatabasePage>(emptyPage)
  const [showcase, setShowcase] = useState<ShowcaseId>('player_match_join')
  const [showcaseRows, setShowcaseRows] = useState<Record<string, unknown>[]>([])
  const [selectedSchema, setSelectedSchema] = useState('matches')
  const [evidenceCode, setEvidenceCode] = useState(matches[0]?.id ?? '')
  const [evidence, setEvidence] = useState<MatchEvidence | null>(null)
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const selectedShowcase = showcases.find((entry) => entry.id === showcase)!
  const totalPages = Math.max(1, Math.ceil(tableData.count / tableData.pageSize))
  const liveReady = source.mode === 'live' && source.status === 'ready'

  useEffect(() => {
    if (!liveReady) {
      void Promise.resolve().then(() => setTableData(emptyPage))
      return
    }
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      setLoading('table')
      setError('')
      try {
        const result = await getDatabasePage(table, page, 10)
        if (active) setTableData(result)
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load table records.')
      } finally {
        if (active) setLoading('')
      }
    })
    return () => { active = false }
  }, [getDatabasePage, liveReady, page, table])

  const runShowcase = async () => {
    setLoading('showcase'); setError('')
    try { setShowcaseRows(await runDatabaseShowcase(showcase)) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to run the predefined query.') }
    finally { setLoading('') }
  }

  const traceMatch = async () => {
    setLoading('evidence'); setError('')
    try { setEvidence(await getMatchEvidence(evidenceCode)) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to trace that match.') }
    finally { setLoading('') }
  }

  const authenticate = async (event: FormEvent) => {
    event.preventDefault(); setLoading('auth'); setError('')
    try { await signIn(email, password); setPassword('') }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to sign in.') }
    finally { setLoading('') }
  }

  const selectedEntity = useMemo(() => schemaTables.find((entry) => entry.name === selectedSchema)!, [selectedSchema])

  return <div className="phase2-page database-lab">
    <OperationsHeader code="DBL" eyebrow="Faculty review // PostgreSQL systems" title="Database" accent="lab" description="Inspect the normalized Supabase model, RLS-aware views, relational evidence, and controlled transaction path." actions={<button className="ghost-action" onClick={() => void refreshData()} disabled={!liveReady}><RefreshCw size={14} /> Refresh live records</button>} />

    {error && <div className="database-error" role="alert"><LockKeyhole size={15} /><span>{error}</span><button onClick={() => setError('')}>Dismiss</button></div>}

    <section className="database-status" aria-label="Database status">
      <div><Server size={17} /><span>Connection</span><strong className={liveReady ? 'is-positive' : ''}>{liveReady ? 'Connected' : source.mode === 'local' ? 'Not configured' : source.status}</strong><small>{source.projectHost ?? 'Local demo adapter'}</small></div>
      <div><Database size={17} /><span>Authority</span><strong>{source.mode === 'live' ? 'Supabase PostgreSQL' : 'Local demo mode'}</strong><small>{source.mode === 'live' ? 'Remote records only' : 'No mock-as-live fallback'}</small></div>
      <div><ShieldCheck size={17} /><span>RLS posture</span><strong>{source.mode === 'live' ? 'Invoker enforced' : 'Migration pending'}</strong><small>Public read // operator RPC write</small></div>
      <div><KeyRound size={17} /><span>Operator</span><strong>{auth.isOperator ? 'Authorized' : auth.signedIn ? 'Not allowlisted' : 'Public reader'}</strong><small>{auth.email ?? 'No active Supabase session'}</small></div>
    </section>

    <section className="database-mode-panel">
      <div><span>DATA SOURCE CONTRACT</span><h2>{source.mode === 'live' ? 'Live database mode' : 'Local demo mode'}</h2><p>{source.message}</p>{!source.configured && <code>VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY</code>}</div>
      <div className="database-counts">{tableNames.map((name) => <span key={name}><small>{name.replace('_', ' ')}</small><strong>{source.mode === 'live' ? source.counts[name] ?? '—' : 'LOCAL'}</strong></span>)}</div>
      {source.configured && <div className="operator-auth">{auth.signedIn ? <><span><CircleCheck size={14} /> {auth.email}</span><button className="ghost-action" onClick={() => void signOut()}><LogOut size={14} /> Sign out</button></> : <form onSubmit={authenticate}><label><span>Operator email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><button className="primary-action" disabled={loading === 'auth'}><LogIn size={14} /> Sign in</button></form>}</div>}
    </section>

    <section className="database-module table-explorer">
      <header><div><span>01 // Authorized relations</span><h2>Table explorer</h2></div><Table2 size={18} /></header>
      <div className="database-tabs" role="tablist" aria-label="Database tables">{tableNames.map((name) => <button key={name} role="tab" aria-selected={table === name} className={table === name ? 'is-selected' : ''} onClick={() => { setTable(name); setPage(1) }}>{name}</button>)}</div>
      <RecordGrid rows={tableData.rows} empty={liveReady ? loading === 'table' ? 'Reading PostgreSQL rows…' : 'No authorized rows returned.' : 'Configure Supabase and apply migration 09 to inspect real PostgreSQL rows.'} />
      <footer><span>{tableData.count ? `${tableData.count} authorized rows // page ${page} of ${totalPages}` : 'Live counts appear after connection.'}</span><div><button disabled={page <= 1 || !liveReady} onClick={() => setPage((value) => value - 1)} aria-label="Previous table page"><ChevronLeft size={14} /></button><button disabled={page >= totalPages || !liveReady} onClick={() => setPage((value) => value + 1)} aria-label="Next table page"><ChevronRight size={14} /></button></div></footer>
    </section>

    <section className="database-module relationship-lab">
      <header><div><span>02 // Schema topology</span><h2>Relationship visualizer</h2></div><Link2 size={18} /></header>
      <div className="relationship-layout"><div className="entity-map">{schemaTables.map((entity) => <button key={entity.name} className={selectedSchema === entity.name ? 'is-selected' : ''} onClick={() => setSelectedSchema(entity.name)}><span>{entity.name}</span><strong>{entity.key}</strong><small>{entity.detail}</small></button>)}</div><div className="entity-inspector"><span>Selected relation</span><h3>{selectedEntity.name}</h3>{selectedEntity.fields.map((field) => <code key={field}>{field}</code>)}<p>Defined by <strong>database/sql/01_schema.sql</strong>.</p></div><div className="relationship-list">{relationships.map(([from, to, cardinality]) => <div key={`${from}-${to}`}><code>{from}</code><i><span>{cardinality}</span></i><code>{to}</code></div>)}</div></div>
    </section>

    <section className="database-module sql-showcase">
      <header><div><span>03 // Curated read operations</span><h2>SQL operations showcase</h2></div><Braces size={18} /></header>
      <div className="showcase-layout"><nav aria-label="SQL demonstrations">{showcases.map((entry, index) => <button key={entry.id} className={showcase === entry.id ? 'is-selected' : ''} onClick={() => { setShowcase(entry.id); setShowcaseRows([]) }}><small>0{index + 1}</small><span><strong>{entry.label}</strong><em>{entry.summary}</em></span></button>)}</nav><div className="sql-stage"><div className="sql-code-head"><span>READ ONLY // PREDEFINED</span><button className="primary-action" disabled={!liveReady || loading === 'showcase'} onClick={() => void runShowcase()}><Play size={13} /> Run demonstration</button></div><pre><code>{selectedShowcase.sql}</code></pre><RecordGrid rows={showcaseRows} empty={liveReady ? 'Run this predefined operation to display real view results.' : 'Query results require a live RLS-authorized connection.'} /></div></div>
    </section>

    <section className="database-module insertion-evidence">
      <header><div><span>04 // Normalized write evidence</span><h2>Match insertion trace</h2></div><ShieldCheck size={18} /></header>
      <div className="evidence-controls"><label><span>Recorded match</span><select value={evidenceCode} onChange={(event) => { setEvidenceCode(event.target.value); setEvidence(null) }}>{matches.map((match) => <option key={match.id}>{match.id}</option>)}</select></label><button className="primary-action" disabled={!liveReady || !evidenceCode || loading === 'evidence'} onClick={() => void traceMatch()}><Link2 size={14} /> Trace relational rows</button><p>One submitted match resolves to <strong>1 match</strong>, <strong>2 teams</strong>, and <strong>6 participants</strong>.</p></div>
      <div className="evidence-grid"><EvidenceTable label="matches" rows={evidence?.match ?? []} /><EvidenceTable label="match_teams" rows={evidence?.teams ?? []} /><EvidenceTable label="match_participants" rows={evidence?.participants ?? []} /></div>
    </section>
  </div>
}

function RecordGrid({ rows, empty }: { rows: Record<string, unknown>[]; empty: string }) {
  if (!rows.length) return <div className="record-grid-empty">{empty}</div>
  const columns = Object.keys(rows[0])
  return <div className="database-grid-wrap"><table><thead><tr>{columns.map((column) => <th key={column}>{column.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{columns.map((column) => <td key={column}>{formatValue(row[column])}</td>)}</tr>)}</tbody></table></div>
}

function EvidenceTable({ label, rows }: { label: string; rows: Record<string, unknown>[] }) {
  return <article><header><span>{label}</span><strong>{rows.length || '—'}</strong></header><RecordGrid rows={rows} empty="Trace a live completed match to inspect these rows." /></article>
}

function formatValue(value: unknown) {
  if (value == null) return 'NULL'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleString()
  return String(value)
}
