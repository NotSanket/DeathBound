import { Filter, Plus, RotateCcw, Search, ShieldAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArenaScoreboard } from '../components/OverviewSections'
import { MapIntelligence } from '../components/BlacksiteSystems'
import { MatchSubmissionPanel } from '../components/MatchSubmission'
import { EmptyState, LocalDataBadge, MatchArchiveRow, OperationsHeader } from '../components/Phase2Primitives'
import { useArenaData } from '../context/ArenaDataContext'
import { useBlacksite } from '../context/BlacksiteContext'
import { filterMatches } from '../data/repository'

export function MatchesPage() {
  const { data, players, arenaMaps, localMatchCount, resetLocalData, source, operator } = useArenaData()
  const [mode, setMode] = useState<'archive' | 'submit'>('archive')
  const [query, setQuery] = useState('')
  const [map, setMap] = useState('all')
  const [player, setPlayer] = useState('all')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const filtered = useMemo(() => filterMatches(data, { query, map, playerId: player, sort }), [data, map, player, query, sort])

  const reset = () => {
    if (localMatchCount && window.confirm(`Remove ${localMatchCount} locally submitted match${localMatchCount === 1 ? '' : 'es'} and restore seeded demo data?`)) resetLocalData()
  }

  return (
    <div className="phase2-page matches-page">
      <OperationsHeader code="MAT" eyebrow="Arena operations // Completed encounters" title="Match" accent="operations" description="Search the verified archive or configure a complete six-operator encounter report." actions={<><LocalDataBadge count={localMatchCount} />{source.mode === 'local' && localMatchCount > 0 && <button className="ghost-action" onClick={reset}><RotateCcw size={14} /> Reset local data</button>}</>} />
      <div className="mode-switch" role="tablist" aria-label="Match operations mode"><button role="tab" aria-selected={mode === 'archive'} className={mode === 'archive' ? 'is-selected' : ''} onClick={() => setMode('archive')}>01 Match archive</button><button role="tab" aria-selected={mode === 'submit'} className={mode === 'submit' ? 'is-selected' : ''} onClick={() => setMode('submit')}><Plus size={14} /> 02 New submission</button></div>
      {mode === 'archive' ? <section className="match-archive-console"><header><div><span>01 // Indexed records</span><h2>{filtered.length} encounters located</h2></div><div className="archive-filters"><label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search match ID or map" aria-label="Search match archive" /></label><label><Filter size={13} /><select value={map} onChange={(event) => setMap(event.target.value)} aria-label="Filter matches by map"><option value="all">All maps</option>{arenaMaps.map((entry) => <option key={entry.name}>{entry.name}</option>)}</select></label><label><select value={player} onChange={(event) => setPlayer(event.target.value)} aria-label="Filter matches by player"><option value="all">All players</option>{players.map((entry) => <option key={entry.id} value={entry.id}>{entry.username}</option>)}</select></label><label><select value={sort} onChange={(event) => setSort(event.target.value as 'newest' | 'oldest')} aria-label="Sort matches"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div></header><div className="match-record-list">{filtered.length ? filtered.map((match) => <MatchArchiveRow key={match.id} match={match} />) : <EmptyState title="No encounters located" copy="Adjust the archive search or filter parameters." />}</div></section> : <MatchSubmissionPanel />}
      <aside className="local-notice"><ShieldAlert size={16} /><span><strong>{source.mode === 'live' ? 'Live PostgreSQL authority' : 'Local demo repository'}</strong> {source.mode === 'live' ? `Reads come from Supabase. ${operator.status === 'authorized' ? 'An authorized operator session may submit atomic match reports.' : 'Sign in with an allowlisted operator account to submit matches.'}` : 'Submitted records persist only in this browser and are never merged into Supabase. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local to enable live reads.'}</span></aside>
    </div>
  )
}

export function MatchDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { matches, getMatch } = useArenaData()
  const { inspectPlayer, selectMatch } = useBlacksite()
  const match = id ? getMatch(id) : undefined
  useEffect(() => {
    if (match) selectMatch(match.id)
  }, [match, selectMatch])
  if (!match) return <div className="phase2-page"><OperationsHeader code="404" eyebrow="Archive exception" title="Match" accent="not found" description="The requested encounter does not exist in the shared repository." /><EmptyState title="Unknown match record" copy="Return to the archive and select an available encounter." /><Link className="primary-action inline-action" to="/matches">Return to match archive</Link></div>
  const index = matches.findIndex((entry) => entry.id === match.id)
  const cycle = (direction: number) => {
    const next = matches[(index + direction + matches.length) % matches.length]
    selectMatch(next.id)
    navigate(`/matches/${next.id}`)
  }
  return <div className="phase2-page match-detail-page"><OperationsHeader code="REC" eyebrow="Verified match result" title={match.id} accent={match.map} description="A complete relational view of teams, participants, outcome, and tactical context." actions={<Link className="ghost-action" to="/matches">Return to archive</Link>} /><div className="arena-layout"><ArenaScoreboard match={match} onPrevious={() => cycle(-1)} onNext={() => cycle(1)} onInspectPlayer={inspectPlayer} /><MapIntelligence match={match} /></div></div>
}
