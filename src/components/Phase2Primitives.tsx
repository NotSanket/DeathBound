import { ArrowRight, CalendarDays, Clock3, MapPinned, SearchX } from 'lucide-react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useArenaData } from '../context/ArenaDataContext'
import type { Match } from '../data/models'

export function OperationsHeader({ code, eyebrow, title, accent, description, actions }: { code: string; eyebrow: string; title: string; accent: string; description: string; actions?: ReactNode }) {
  return (
    <header className="ops-header">
      <div className="ops-code"><span>{code}</span><i /></div>
      <div className="ops-copy"><span>{eyebrow}</span><h1>{title} <em>{accent}</em></h1><p>{description}</p></div>
      {actions && <div className="ops-actions">{actions}</div>}
    </header>
  )
}

export function MatchArchiveRow({ match, compact = false }: { match: Match; compact?: boolean }) {
  const { getTeamsForMatch, getPlayer } = useArenaData()
  const teams = getTeamsForMatch(match.id)
  const winner = teams.find((team) => team.result === 'victory')!
  return (
    <motion.div layout className={`match-record-row ${compact ? 'is-compact' : ''}`}>
      <Link to={`/matches/${match.id}`} aria-label={`View match ${match.id}`}>
        <span className="match-record-id"><small>REC</small><strong>{match.id}</strong></span>
        <span className="match-record-map"><MapPinned size={14} /><span><strong>{match.map}</strong><small>{winner.name} secured</small></span></span>
        <span className="match-record-teams"><strong>{teams[0].name}</strong><i>{teams[0].score}<b>:</b>{teams[1].score}</i><strong>{teams[1].name}</strong></span>
        <span className="match-record-meta"><small><CalendarDays size={12} />{new Date(match.playedAt).toLocaleDateString()}</small><small><Clock3 size={12} />{Math.floor(match.durationSeconds / 60)}:{String(match.durationSeconds % 60).padStart(2, '0')}</small></span>
        <span className="match-record-mvp"><small>MVP</small><strong>{getPlayer(match.mvpPlayerId)?.username}</strong></span>
        <ArrowRight size={17} />
      </Link>
    </motion.div>
  )
}

export function EmptyState({ title, copy }: { title: string; copy: string }) {
  return <div className="phase2-empty"><SearchX size={28} /><strong>{title}</strong><p>{copy}</p></div>
}

export function LocalDataBadge({ count }: { count: number }) {
  const { source } = useArenaData()
  if (source.mode === 'live') return <span className="local-data-badge is-live"><i /> Live PostgreSQL // {source.counts.matches ?? 0} completed matches</span>
  return <span className="local-data-badge"><i /> Local repository // {count} submitted match{count === 1 ? '' : 'es'}</span>
}
