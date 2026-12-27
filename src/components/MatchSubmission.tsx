import { ArrowLeft, ArrowRight, Check, Database, LogIn, LogOut, RotateCcw, ShieldCheck, Sparkles, UserPlus } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useArenaData } from '../context/ArenaDataContext'
import type { MatchSubmission, ParticipantSubmission } from '../data/models'
import { mvpValue, validateSubmission } from '../data/repository'

interface SlotState extends ParticipantSubmission { mode: 'existing' | 'new' }
interface DraftState extends Omit<MatchSubmission, 'teamA' | 'teamB'> { teamA: SlotState[]; teamB: SlotState[] }

const emptySlot = (): SlotState => ({ mode: 'existing', playerId: '', newUsername: '', kills: 0, deaths: 0, assists: 0 })

export function MatchSubmissionPanel() {
  const { source, operator } = useArenaData()
  if (source.mode === 'live' && operator.status !== 'authorized') return <LiveOperatorGate />
  return <MatchSubmissionForm live={source.mode === 'live'} />
}

function LiveOperatorGate() {
  const { operator, signInOperator, signOutOperator } = useArenaData()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const submitting = operator.status === 'checking'

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      await signInOperator(email, password)
      setPassword('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to authenticate this operator account.')
    }
  }

  const signOut = async () => {
    setError('')
    try { await signOutOperator() } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to close the operator session.') }
  }

  return <section className="submission-console operator-console" aria-label="Database operator authentication"><header className="submission-console__header"><div><span>02 // Secured PostgreSQL transaction</span><h2>Operator clearance</h2></div><div className={`operator-state operator-state--${operator.status}`}>{operator.status.replace('_', ' ')}</div></header><div className="operator-access"><ShieldCheck size={24} /><div><strong>{operator.status === 'signed_out' ? 'Faculty-demo sign in' : 'Operator authorization required'}</strong><p>{operator.message}</p></div>{operator.status === 'signed_out' || operator.status === 'checking' && !operator.userId ? <form onSubmit={(event) => void signIn(event)}><label><span>Operator email</span><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label><span>Password</span><input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label><button className="primary-action" type="submit" disabled={submitting}><LogIn size={15} /> {submitting ? 'Authenticating…' : 'Sign in'}</button></form> : <div className="operator-session"><span>{operator.email}</span><button type="button" onClick={() => void signOut()}><LogOut size={14} /> Sign out</button></div>}{error && <div className="validation-block" role="alert"><strong>Authentication failed</strong><p>{error}</p></div>}</div></section>
}

function MatchSubmissionForm({ live }: { live: boolean }) {
  const navigate = useNavigate()
  const { players, matches, arenaMaps, submitMatch, getPlayer, operator, signOutOperator } = useArenaData()
  const [stage, setStage] = useState<'edit' | 'preview' | 'success'>('edit')
  const [errors, setErrors] = useState<string[]>([])
  const [createdMatchId, setCreatedMatchId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [suggestedId] = useState(() => live ? `DB-LIVE-${Date.now().toString(36).toUpperCase()}` : `DB-U${String(matches.filter((match) => match.id.startsWith('DB-U')).length + 1).padStart(3, '0')}`)
  const [draft, setDraft] = useState<DraftState>(() => ({
    id: suggestedId,
    playedAt: new Date().toISOString().slice(0, 16),
    map: arenaMaps[0].name,
    durationSeconds: 2100,
    teamAName: 'ROSEWARD',
    teamBName: 'VOID CHOIR',
    teamAScore: 13,
    teamBScore: 9,
    teamA: [emptySlot(), emptySlot(), emptySlot()],
    teamB: [emptySlot(), emptySlot(), emptySlot()],
  }))

  const normalized = useMemo<MatchSubmission>(() => ({
    ...draft,
    teamA: draft.teamA.map((slot) => ({ playerId: slot.playerId, newUsername: slot.newUsername, kills: slot.kills, deaths: slot.deaths, assists: slot.assists })),
    teamB: draft.teamB.map((slot) => ({ playerId: slot.playerId, newUsername: slot.newUsername, kills: slot.kills, deaths: slot.deaths, assists: slot.assists })),
  }), [draft])
  const selectedIds = new Set([...draft.teamA, ...draft.teamB].map((slot) => slot.playerId).filter(Boolean))

  const updateField = <K extends keyof Omit<DraftState, 'teamA' | 'teamB'>>(key: K, value: DraftState[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const updateSlot = (team: 'teamA' | 'teamB', index: number, patch: Partial<SlotState>) => setDraft((current) => ({ ...current, [team]: current[team].map((slot, slotIndex) => slotIndex === index ? { ...slot, ...patch } : slot) }))

  const preview = () => {
    const nextErrors = validateSubmission(normalized, { players, matches, teams: [], participants: [] }, arenaMaps.map((map) => map.name))
    setErrors(nextErrors)
    if (!nextErrors.length) setStage('preview')
  }

  const confirm = async () => {
    setSubmitting(true)
    try {
      const match = await submitMatch(normalized)
      setCreatedMatchId(match.id)
      setErrors([])
      setStage('success')
    } catch (error) {
      setErrors(error instanceof Error ? error.message.split('\n') : ['Unable to submit this match.'])
      setStage('edit')
    } finally {
      setSubmitting(false)
    }
  }

  const resolveName = (slot: SlotState) => slot.mode === 'new' ? slot.newUsername?.trim().toUpperCase() || 'NEW OPERATOR' : getPlayer(slot.playerId ?? '')?.username ?? 'UNASSIGNED'
  const resolveIdentity = (slot: SlotState) => slot.playerId ? `id:${slot.playerId}` : `new:${slot.newUsername?.trim().toLowerCase()}`
  const previewRows = [...draft.teamA.map((slot) => ({ ...slot, team: draft.teamAName })), ...draft.teamB.map((slot) => ({ ...slot, team: draft.teamBName }))]
  const mvp = [...previewRows].sort((a, b) => mvpValue(b) - mvpValue(a) || resolveName(a).localeCompare(resolveName(b)))[0]
  const mvpIdentity = resolveIdentity(mvp)
  const winner = draft.teamAScore > draft.teamBScore ? draft.teamAName : draft.teamBName
  const startNewReport = () => {
    setStage('edit')
    setDraft((current) => ({ ...current, id: live ? `DB-LIVE-${Date.now().toString(36).toUpperCase()}` : `DB-U${String(matches.filter((match) => match.id.startsWith('DB-U')).length + 1).padStart(3, '0')}` }))
  }

  return (
    <section className="submission-console" aria-label="New match submission">
      <header className="submission-console__header"><div><span>02 // {live ? 'Secured PostgreSQL transaction' : 'Local transaction'}</span><h2>New match report</h2></div><div className="submission-steps"><span className={stage === 'edit' ? 'is-current' : ''}>01 Configure</span><span className={stage === 'preview' ? 'is-current' : ''}>02 Verify</span><span className={stage === 'success' ? 'is-current' : ''}>03 Committed</span></div>{live && <button className="operator-signout" type="button" onClick={() => void signOutOperator().catch((failure) => setErrors([failure instanceof Error ? failure.message : 'Unable to close the operator session.']))} title={operator.email ?? undefined}><LogOut size={14} /> {operator.displayName ?? 'Sign out'}</button>}</header>
      <AnimatePresence mode="wait">
        {stage === 'edit' && (
          <motion.div key="edit" className="submission-editor" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="submission-basics">
              <label><span>Match identifier</span><input value={draft.id} onChange={(event) => updateField('id', event.target.value.toUpperCase())} /></label>
              <label><span>Played at</span><input type="datetime-local" value={draft.playedAt} onChange={(event) => updateField('playedAt', event.target.value)} /></label>
              <label><span>Arena map</span><select value={draft.map} onChange={(event) => updateField('map', event.target.value)}>{arenaMaps.map((map) => <option key={map.name}>{map.name}</option>)}</select></label>
              <label><span>Duration // seconds</span><input type="number" min="1" value={draft.durationSeconds} onChange={(event) => updateField('durationSeconds', Number(event.target.value))} /></label>
            </div>
            <div className="submission-teams">
              {(['teamA', 'teamB'] as const).map((teamKey, teamIndex) => {
                const nameKey = teamIndex === 0 ? 'teamAName' : 'teamBName'
                const scoreKey = teamIndex === 0 ? 'teamAScore' : 'teamBScore'
                return <div className="submission-team" key={teamKey}><header><span>{teamIndex === 0 ? 'ATK' : 'DEF'}</span><label><span>Team designation</span><input value={draft[nameKey]} onChange={(event) => updateField(nameKey, event.target.value)} /></label><label className="score-input"><span>Final</span><input type="number" min="0" value={draft[scoreKey]} onChange={(event) => updateField(scoreKey, Number(event.target.value))} /></label></header>{draft[teamKey].map((slot, index) => <div className="submission-slot" key={`${teamKey}-${index}`}><div className="slot-number">0{index + 1}</div><div className="slot-identity"><label><span>Operator identity</span><select value={slot.mode === 'new' ? '__new__' : slot.playerId} onChange={(event) => event.target.value === '__new__' ? updateSlot(teamKey, index, { mode: 'new', playerId: '', newUsername: '' }) : updateSlot(teamKey, index, { mode: 'existing', playerId: event.target.value, newUsername: '' })}><option value="">Select competitor</option><option value="__new__">+ Create new operator</option>{players.map((player) => <option key={player.id} value={player.id} disabled={selectedIds.has(player.id) && slot.playerId !== player.id}>{player.username} // {player.callsign}</option>)}</select></label>{slot.mode === 'new' && <label className="new-player-field"><UserPlus size={13} /><input value={slot.newUsername} onChange={(event) => updateSlot(teamKey, index, { newUsername: event.target.value })} placeholder="Unique username" aria-label={`New ${teamKey} player ${index + 1} username`} /></label>}</div>{(['kills', 'deaths', 'assists'] as const).map((stat) => <label className="stat-input" key={stat}><span>{stat[0].toUpperCase()}</span><input type="number" min="0" value={slot[stat]} onChange={(event) => updateSlot(teamKey, index, { [stat]: Number(event.target.value) })} aria-label={`${teamKey} player ${index + 1} ${stat}`} /></label>)}</div>)}</div>
              })}
            </div>
            {!!errors.length && <div className="validation-block" role="alert"><strong>Report rejected</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
            <footer className="submission-actions"><span><Database size={14} /> {live ? 'Committed atomically to PostgreSQL after confirmation.' : 'Stored locally after confirmation. No database connection is active.'}</span><button className="primary-action" onClick={preview}>Validate & preview <ArrowRight size={15} /></button></footer>
          </motion.div>
        )}
        {stage === 'preview' && (
          <motion.div key="preview" className="submission-preview" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}>
            <div className="preview-hero"><span>Verified encounter</span><div><strong>{draft.teamAName}</strong><b>{draft.teamAScore}<i>:</i>{draft.teamBScore}</b><strong>{draft.teamBName}</strong></div><p>{draft.map} // {Math.floor(draft.durationSeconds / 60)}:{String(draft.durationSeconds % 60).padStart(2, '0')} // {winner} victory</p></div>
            <div className="preview-rosters">{(['teamA', 'teamB'] as const).map((teamKey) => <div key={teamKey}><header>{teamKey === 'teamA' ? draft.teamAName : draft.teamBName}</header>{draft[teamKey].map((slot, index) => { const isMvp = resolveIdentity(slot) === mvpIdentity; return <div key={index} className={isMvp ? 'is-mvp' : ''}><span><strong>{resolveName(slot)}</strong>{isMvp && <small><Sparkles size={11} /> Calculated MVP</small>}</span><b>{slot.kills}</b><b>{slot.deaths}</b><b>{slot.assists}</b></div> })}</div>)}</div>
            <div className="preview-rule"><ShieldCheck size={18} /><span><strong>Atomic {live ? 'PostgreSQL' : 'local'} commit ready</strong><small>Players and match records will be written together only after final confirmation.</small></span></div>
            <footer className="submission-actions"><button onClick={() => setStage('edit')}><ArrowLeft size={15} /> Return to edit</button><button className="primary-action" onClick={() => void confirm()} disabled={submitting}>{submitting ? 'Committing…' : 'Confirm match report'} <Check size={15} /></button></footer>
          </motion.div>
        )}
        {stage === 'success' && (
          <motion.div key="success" className="submission-success" initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }}>
            <span className="success-sigil"><Check size={28} /></span><small>{live ? 'PostgreSQL' : 'Local'} commit complete</small><h2>{createdMatchId}</h2><p>The encounter, teams, six participant records, and any new operators were committed as one validated atomic update.</p><div><button onClick={startNewReport}><RotateCcw size={15} /> New report</button><button className="primary-action" onClick={() => navigate(`/matches/${createdMatchId}`)}>View match <ArrowRight size={15} /></button></div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
