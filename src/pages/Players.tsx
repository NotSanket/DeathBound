import { ArrowDownUp, ArrowLeft, Award, Crosshair, Search, Swords, Target, Users } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { MiniTierMark, RankEmblem } from '../components/Brand'
import { EmptyState, MatchArchiveRow, OperationsHeader } from '../components/Phase2Primitives'
import { useArenaData } from '../context/ArenaDataContext'
import type { LeaderboardEntry, SkillTier } from '../data/models'

type PlayerSort = 'rating' | 'matches' | 'kills' | 'kd' | 'winRate'

export function PlayersPage() {
  const { leaderboard, tierDefinitions, getMapPerformance } = useArenaData()
  const [query, setQuery] = useState('')
  const [tier, setTier] = useState<'all' | SkillTier>('all')
  const [sort, setSort] = useState<PlayerSort>('rating')
  const [leftId, setLeftId] = useState(leaderboard[0].id)
  const [rightId, setRightId] = useState(leaderboard[1].id)
  const filtered = useMemo(() => leaderboard.filter((player) => (!query.trim() || `${player.username} ${player.callsign}`.toLowerCase().includes(query.toLowerCase())) && (tier === 'all' || player.tier === tier)).sort((a, b) => b[sort] - a[sort] || a.username.localeCompare(b.username)), [leaderboard, query, sort, tier])
  const left = leaderboard.find((player) => player.id === leftId)!
  const right = leaderboard.find((player) => player.id === rightId)!
  const comparison = [
    { metric: 'K/D', left: left.kd, right: right.kd }, { metric: 'KDA', left: left.kda, right: right.kda },
    { metric: 'Win %', left: left.winRate, right: right.winRate }, { metric: 'Avg K', left: left.averageKills, right: right.averageKills },
  ]
  const mapComparison = Array.from(new Set([...getMapPerformance(left.id), ...getMapPerformance(right.id)].map((entry) => entry.map))).map((map) => ({ map: map.split(' ')[0], left: getMapPerformance(left.id).find((entry) => entry.map === map)?.kd ?? 0, right: getMapPerformance(right.id).find((entry) => entry.map === map)?.kd ?? 0 }))

  return (
    <div className="phase2-page players-page">
      <OperationsHeader code="PLR" eyebrow="Competitor intelligence // Derived careers" title="Player" accent="registry" description="Inspect every operator through completed-match telemetry and compare competitive profiles." />
      <section className="player-directory"><header><div><span>01 // Active registry</span><h2>{filtered.length} operators</h2></div><div className="directory-controls"><label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search callsign or identity" aria-label="Search players" /></label><label><select value={tier} onChange={(event) => setTier(event.target.value as 'all' | SkillTier)} aria-label="Filter players by tier"><option value="all">All tiers</option>{tierDefinitions.map((entry) => <option key={entry.id}>{entry.id}</option>)}</select></label><label><ArrowDownUp size={13} /><select value={sort} onChange={(event) => setSort(event.target.value as PlayerSort)} aria-label="Sort players"><option value="rating">Rating</option><option value="matches">Matches</option><option value="kills">Kills</option><option value="kd">K/D</option><option value="winRate">Win rate</option></select></label></div></header><div className="player-grid-head"><span>Operator</span><span>Tier</span><span>Record</span><span>K / D / A</span><span>K/D</span><span>Win</span><span>SR</span></div><div className="player-directory-list">{filtered.length ? filtered.map((player) => <PlayerDirectoryRow key={player.id} player={player} />) : <EmptyState title="No operators located" copy="Adjust the identity or clearance filters." />}</div></section>

      <section className="comparison-console" aria-label="Player comparison"><header><div><span>02 // Head-to-head analysis</span><h2>Operator comparison</h2></div><Users size={19} /></header><div className="comparison-selectors"><PlayerSelector label="Alpha profile" value={leftId} onChange={setLeftId} players={leaderboard} blocked={rightId} /><div className="comparison-versus">VS</div><PlayerSelector label="Bravo profile" value={rightId} onChange={setRightId} players={leaderboard} blocked={leftId} /></div><div className="comparison-body"><div className="comparison-identities"><ComparisonIdentity player={left} /><div className="comparison-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={comparison}><CartesianGrid stroke="var(--db-border)" vertical={false} /><XAxis dataKey="metric" tick={{ fill: 'var(--db-text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis hide /><Tooltip contentStyle={{ background: 'var(--db-surface-elevated)', border: '1px solid var(--db-border-strong)' }} /><Legend /><Bar dataKey="left" name={left.username} fill="var(--db-accent-primary)" radius={[2, 2, 0, 0]} /><Bar dataKey="right" name={right.username} fill="var(--db-accent-positive)" radius={[2, 2, 0, 0]} /></BarChart></ResponsiveContainer></div><ComparisonIdentity player={right} /></div><div className="map-duel"><span>Map K/D comparison</span>{mapComparison.map((entry) => <div key={entry.map}><strong>{entry.left.toFixed(2)}</strong><i><b style={{ width: `${Math.min(100, entry.left * 45)}%` }} /><em style={{ width: `${Math.min(100, entry.right * 45)}%` }} /></i><span>{entry.map}</span><strong>{entry.right.toFixed(2)}</strong></div>)}</div></div></section>
    </div>
  )
}

function PlayerDirectoryRow({ player }: { player: LeaderboardEntry }) {
  return <motion.div layout className="player-directory-row"><Link to={`/players/${player.id}`}><span className="directory-identity"><i>{player.username.slice(0, 2)}</i><span><strong>{player.username}</strong><small>{player.callsign} // {player.countryCode}</small></span></span><span className="directory-tier"><MiniTierMark tier={player.tier} /><strong>{player.tier}</strong></span><span><strong>{player.wins}–{player.losses}</strong><small>{player.matches} matches</small></span><span><strong>{player.kills} / {player.deaths} / {player.assists}</strong><small>career totals</small></span><strong>{player.kd.toFixed(2)}</strong><strong>{player.winRate}%</strong><strong className="rating-value">{player.rating}</strong></Link></motion.div>
}

function PlayerSelector({ label, value, onChange, players, blocked }: { label: string; value: string; onChange: (id: string) => void; players: LeaderboardEntry[]; blocked: string }) {
  return <label><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{players.map((player) => <option key={player.id} value={player.id} disabled={player.id === blocked}>{player.username} // {player.tier}</option>)}</select></label>
}

function ComparisonIdentity({ player }: { player: LeaderboardEntry }) {
  return <div className="comparison-identity"><RankEmblem tier={player.tier} size="medium" /><span>#{String(player.rank).padStart(2, '0')} // {player.tier}</span><h3>{player.username}</h3><p>{player.rating} SR // {player.matches} matches</p><dl><div><dt>Kills</dt><dd>{player.kills}</dd></div><div><dt>Win rate</dt><dd>{player.winRate}%</dd></div><div><dt>Avg kills</dt><dd>{player.averageKills}</dd></div></dl></div>
}

export function PlayerProfilePage() {
  const { id } = useParams()
  const { getLeaderboardPlayer, getPlayerMatches, getPlayerTrend, getMapPerformance, participants, getTeamsForMatch } = useArenaData()
  const player = id ? getLeaderboardPlayer(id) : undefined
  if (!player) return <div className="phase2-page"><OperationsHeader code="404" eyebrow="Registry exception" title="Player" accent="not found" description="The requested operator is not available in the shared registry." /><EmptyState title="Unknown operator" copy="Return to the player directory and select an available competitor." /></div>
  const history = getPlayerMatches(player.id)
  const trend = getPlayerTrend(player.id)
  const mapPerformance = getMapPerformance(player.id)
  const recent = history.slice(0, 10).map((match) => {
    const record = participants.find((entry) => entry.matchId === match.id && entry.playerId === player.id)!
    const team = getTeamsForMatch(match.id).find((entry) => entry.id === record.teamId)!
    return { label: match.id.replace('DB-', ''), kd: Number((record.kills / Math.max(record.deaths, 1)).toFixed(2)), kills: record.kills, result: team.result === 'victory' ? 1 : 0 }
  }).reverse()
  const achievements = [player.rank <= 3 ? 'Podium seed' : player.rank <= 10 ? 'Top-ten seed' : 'Verified competitor', player.averageKills >= 20 ? 'High-impact eliminator' : 'Reliable formation asset', mapPerformance[0] ? `${mapPerformance[0].map} specialist` : 'Arena initiated']

  return <div className="phase2-page profile-page"><OperationsHeader code={`P${String(player.rank).padStart(2, '0')}`} eyebrow="Dedicated competitor profile" title={player.username} accent={player.tier} description={`${player.callsign} // ${player.countryCode} // joined ${new Date(player.joinedAt).toLocaleDateString()}`} actions={<Link className="ghost-action" to="/players"><ArrowLeft size={14} /> Player registry</Link>} /><section className="profile-identity"><div className="profile-monogram">{player.username.slice(0, 2)}</div><div><span>Competitive identity</span><h2>{player.username}</h2><p>{achievements.join(' // ')}</p><div className="profile-rating"><strong>{player.rating}</strong><span>Provisional skill rating</span></div></div><RankEmblem tier={player.tier} size="large" /></section><section className="career-strip">{[['Matches', player.matches], ['Wins', player.wins], ['Losses', player.losses], ['Kills', player.kills], ['Deaths', player.deaths], ['Assists', player.assists], ['K/D', player.kd.toFixed(2)], ['KDA', player.kda.toFixed(2)], ['Win rate', `${player.winRate}%`], ['Avg kills', player.averageKills]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</section><div className="profile-analysis-grid"><section className="profile-chart"><header><span>01 // Performance history</span><h2>Match impact sequence</h2></header><ResponsiveContainer width="100%" height={260}><LineChart data={recent}><CartesianGrid stroke="var(--db-border)" vertical={false} /><XAxis dataKey="label" tick={{ fill: 'var(--db-text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--db-text-muted)', fontSize: 9 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: 'var(--db-surface-elevated)', border: '1px solid var(--db-border-strong)' }} /><Line type="monotone" dataKey="kd" stroke="var(--db-accent-primary)" strokeWidth={2.5} dot={{ fill: 'var(--db-bg)', stroke: 'var(--db-accent-primary)', strokeWidth: 2 }} /><Line type="monotone" dataKey="result" stroke="var(--db-accent-positive)" strokeWidth={1.5} dot={false} /></LineChart></ResponsiveContainer><footer>Rating history contains {trend.length} calculated checkpoints. Match K/D above shows the ten most recent appearances.</footer></section><section className="map-performance"><header><span>02 // Map intelligence</span><h2>Operational affinity</h2></header>{mapPerformance.map((entry, index) => <div key={entry.map} className={index === 0 ? 'is-best' : ''}><span>{String(index + 1).padStart(2, '0')}</span><strong>{entry.map}</strong><small>{entry.matches} matches</small><b>{entry.kd.toFixed(2)} KD</b><b>{entry.winRate}% WIN</b></div>)}</section></div><section className="profile-archive"><header><div><span>03 // Filtered archive</span><h2>{history.length} recorded appearances</h2></div><Swords size={18} /></header>{history.slice(0, 12).map((match) => <MatchArchiveRow key={match.id} match={match} compact />)}</section><footer className="profile-footer"><Award size={14} /> Achievements are derived from current match records. <Crosshair size={14} /> No manually editable career totals. <Target size={14} /> Rating remains provisional until Phase 5.</footer></div>
}
