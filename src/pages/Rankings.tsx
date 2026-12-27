import { ArrowDownUp, Crown, Search, ShieldAlert } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MiniTierMark, RankEmblem } from '../components/Brand'
import { EmptyState, OperationsHeader } from '../components/Phase2Primitives'
import { useArenaData } from '../context/ArenaDataContext'
import type { LeaderboardEntry, SkillTier } from '../data/models'

type RankingSort = 'rating' | 'winRate' | 'kd' | 'kills' | 'matches'

export function RankingsPage() {
  const { leaderboard, tierDefinitions } = useArenaData()
  const [query, setQuery] = useState('')
  const [tier, setTier] = useState<'all' | SkillTier>('all')
  const [sort, setSort] = useState<RankingSort>('rating')
  const ranked = useMemo(() => leaderboard.filter((player) => (!query.trim() || player.username.toLowerCase().includes(query.toLowerCase())) && (tier === 'all' || player.tier === tier)).sort((a, b) => b[sort] - a[sort] || b.rating - a.rating || a.username.localeCompare(b.username)), [leaderboard, query, sort, tier])
  return <div className="phase2-page rankings-page"><OperationsHeader code="RNK" eyebrow="Ranked dominion // Provisional clearance" title="Competitive" accent="order" description="A deterministic ranking surface combining provisional skill rating with career telemetry." actions={<span className="provisional-badge"><ShieldAlert size={14} /> Ratings provisional until Phase 5</span>} /><section className="podium-showcase" aria-label="Top three players"><header><span>01 // Dominion leaders</span><h2>Command echelon</h2></header><div className="podium-field">{[leaderboard[1], leaderboard[0], leaderboard[2]].map((player) => <PodiumPlayer key={player.id} player={player} />)}</div></section><section className="full-rankings"><header><div><span>02 // Full classification</span><h2>{ranked.length} ranked operators</h2></div><div className="ranking-controls"><label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search ranked operator" aria-label="Search rankings" /></label><label><select value={tier} onChange={(event) => setTier(event.target.value as 'all' | SkillTier)} aria-label="Filter ranking tier"><option value="all">All tiers</option>{tierDefinitions.map((entry) => <option key={entry.id}>{entry.id}</option>)}</select></label><label><ArrowDownUp size={13} /><select value={sort} onChange={(event) => setSort(event.target.value as RankingSort)} aria-label="Sort rankings"><option value="rating">Rating</option><option value="winRate">Win rate</option><option value="kd">K/D</option><option value="kills">Kills</option><option value="matches">Matches</option></select></label></div></header><div className="ranking-grid-head"><span>Position</span><span>Operator</span><span>Clearance</span><span>Rating</span><span>Matches</span><span>Win</span><span>K/D</span><span>Kills</span></div><div className="ranking-list">{ranked.length ? ranked.map((player) => <RankingRow key={player.id} player={player} />) : <EmptyState title="No ranked operators" copy="Adjust search or clearance filters." />}</div></section></div>
}

function PodiumPlayer({ player }: { player: LeaderboardEntry }) {
  return <motion.div className={`podium-player podium-player--${player.rank}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: player.rank * .08 }}><div className="podium-emblem">{player.rank === 1 && <Crown size={19} />}<RankEmblem tier={player.tier} size={player.rank === 1 ? 'large' : 'medium'} /></div><span>Seed {String(player.rank).padStart(2, '0')} // {player.tier}</span><Link to={`/players/${player.id}`}>{player.username}</Link><strong>{player.rating}<small>SR</small></strong><div><span>{player.winRate}% WIN</span><i /><span>{player.kd.toFixed(2)} K/D</span></div></motion.div>
}

function RankingRow({ player }: { player: LeaderboardEntry }) {
  return <motion.div layout className={`ranking-row ranking-row--${player.rank}`}><Link to={`/players/${player.id}`}><strong className="ranking-position">{String(player.rank).padStart(2, '0')}</strong><span className="ranking-identity"><i>{player.username.slice(0, 2)}</i><span><strong>{player.username}</strong><small>{player.callsign}</small></span></span><span className="ranking-tier"><MiniTierMark tier={player.tier} /><strong>{player.tier}</strong></span><strong className="rating-value">{player.rating}</strong><span>{player.matches}</span><span>{player.winRate}%</span><span>{player.kd.toFixed(2)}</span><span>{player.kills}</span></Link></motion.div>
}
