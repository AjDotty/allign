'use client'

import { useState } from 'react'
import Pitch, { sx, sy, type PitchDims } from './Pitch'
import { GRADES, fmtTime, type SquadPlayer, type TagEvent } from '@/lib/tagger/types'
import { groupsFor, labelsIn, splitLabel, toggleLabel, type LabelGroup, type Template } from '@/lib/tagger/template'
import { VEI_EVENT_TYPES } from '@/lib/vei/mapping'

type Props = {
  event: TagEvent
  color: string
  dims: PitchDims
  hasEnd: boolean
  teams: string[]
  /** free-text names already used (opposition players, old events) */
  players: string[]
  squad: SquadPlayer[]
  template: Template
  /** false for taggers: grades are set in review */
  canGrade?: boolean
  mirror: boolean
  onMirror: (m: boolean) => void
  onChange: (patch: Partial<TagEvent>) => void
  onDelete: () => void
  onReplay: () => void
}

const label: React.CSSProperties = { fontSize: '10px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '4px' }
const input: React.CSSProperties = { width: '100%', border: '1px solid #E5E7EB', borderRadius: '6px', padding: '6px 8px', fontSize: '13px', fontFamily: 'inherit', color: '#111', background: '#fff' }

function pill(active: boolean, color = '#111111'): React.CSSProperties {
  return {
    flex: 1, padding: '6px 0', borderRadius: '9999px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
    border: active ? `1px solid ${color}` : '1px solid #E5E7EB', background: active ? color : '#fff', color: active ? '#fff' : '#6B7280',
  }
}

const GRADE_COLORS: Record<number, string> = { [-1]: '#EF4444', 0: '#6B7280', 1: '#22C55E', 2: '#3B82F6' }
const GRADE_KEYS: Record<number, string> = { [-1]: '−', 0: '0', 1: '1', 2: '2' }
const VEI_ACTIONS = new Set(Object.keys(VEI_EVENT_TYPES).map(a => a.toLowerCase()))

/** Blur text inputs on Enter/Escape so hotkeys work again straight away. */
const blurOnDone = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur()
}

export default function EventEditor({ event: e, color, dims, hasEnd, teams, players, squad, template, canGrade = true, mirror, onMirror, onChange, onDelete, onReplay }: Props) {
  const [labelDraft, setLabelDraft] = useState('')
  const [showAllPlayers, setShowAllPlayers] = useState(false)

  const groups = groupsFor(template, e.action)
  const veiGroups = groups.filter(g => g.name.startsWith('VEI'))
  const otherGroups = groups.filter(g => !g.name.startsWith('VEI'))
  const knownGroups = new Set(template.groups.map(g => g.name))
  const freeLabels = e.labels.filter(l => { const s = splitLabel(l); return !s.group || !knownGroups.has(s.group) })

  const lineup = squad.filter(p => p.inLineup)
  // Both teams in the lineup (e.g. a neutral fixture): show the side this event is for.
  const byTeam = lineup.some(p => p.team) && e.team ? lineup.filter(p => !p.team || p.team === e.team) : lineup
  const shownSquad = lineup.length && !showAllPlayers ? byTeam : squad
  const isVei = VEI_ACTIONS.has(e.action.toLowerCase())
  const veiMissing = [!e.player_id && 'a squad player', e.grade === null && 'a grade'].filter(Boolean)
  const picked = squad.find(p => p.id === e.player_id)

  // First click = position; second click = end point (passes, shots, crosses); a click after that starts again.
  function handlePoint(x: number, y: number) {
    if (mirror) { x = Math.round((100 - x) * 100) / 100; y = Math.round((100 - y) * 100) / 100 }
    if (e.x === null || !hasEnd || e.end_x !== null) onChange({ x, y, end_x: null, end_y: null })
    else onChange({ end_x: x, end_y: y })
  }

  const step = e.x === null ? 'Click the pitch for the position'
    : hasEnd && e.end_x === null ? 'Click again for the end point'
    : 'Click to re-place · right-click clears'

  const view = (x: number, y: number) => (mirror ? { x: 100 - x, y: 100 - y } : { x, y })

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        <span style={{ width: 10, height: 10, borderRadius: 9999, background: color }} />
        <strong style={{ fontSize: '15px', color: '#111' }}>{e.action}</strong>
        <span style={{ fontSize: '13px', color: '#6B7280', fontVariantNumeric: 'tabular-nums' }}>{fmtTime(e.t)}</span>
        {e.error_linked && <span title="A LiveTag Error tag was linked to this action" style={{ fontSize: '11px', background: '#FEF3C7', color: '#92400E', borderRadius: 9999, padding: '1px 8px' }}>error linked</span>}
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onReplay} title="Replay clip (Enter)" style={{ ...pill(false), flex: 'none', padding: '4px 10px', fontSize: '12px' }}>▶ Clip</button>
        <button type="button" onClick={onDelete} title="Delete event" style={{ ...pill(false), flex: 'none', padding: '4px 10px', fontSize: '12px', color: '#EF4444' }}>Delete</button>
      </div>

      {isVei && canGrade && (
        <div style={{ fontSize: '12px', marginBottom: '10px', color: veiMissing.length ? '#92400E' : '#166534', background: veiMissing.length ? '#FFFBEB' : '#F0FDF4', borderRadius: 6, padding: '4px 8px' }}>
          {veiMissing.length ? `Counts towards VEI once it has ${veiMissing.join(' and ')}.` : 'Counts towards VEI.'}
          {picked && !picked.inLineup && lineup.length > 0 ? ' This player isn’t in the match lineup, so VEI won’t count it.' : ''}
        </div>
      )}

      <div style={{ marginBottom: '10px' }}>
        <div style={label}>Team <span style={{ color: e.team ? '#9CA3AF' : '#EF4444' }}>{e.team ? '(` toggles)' : '· required'}</span></div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {teams.map(t => <button key={t} type="button" style={pill(e.team === t)} onClick={() => onChange({ team: t })}>{t}</button>)}
        </div>
      </div>

      <div style={{ marginBottom: '10px' }}>
        <div style={{ ...label, display: 'flex' }}>
          <span>Player</span>
          {lineup.length > 0 && (showAllPlayers || shownSquad.length < squad.length) && (
            <button type="button" onClick={() => setShowAllPlayers(v => !v)} style={{ marginLeft: 'auto', background: 'none', border: 'none', fontSize: '10px', color: '#6B7280', cursor: 'pointer', textTransform: 'none', letterSpacing: 0, padding: 0 }}>
              {showAllPlayers ? (byTeam.length < lineup.length ? `${e.team} only` : 'lineup only') : `whole squad (${squad.length})`}
            </button>
          )}
        </div>
        {squad.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
            {shownSquad.map(p => {
              const on = e.player_id === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  // Picking a player from the other side also switches the event to their team.
                  onClick={() => onChange(on ? { player_id: null, player: null } : { player_id: p.id, player: p.name, ...(p.team && p.team !== e.team ? { team: p.team } : {}) })}
                  style={chip(on, p.inLineup || !lineup.length)}
                >
                  {p.shirt_number != null && <span style={{ opacity: 0.6, marginRight: 4 }}>{p.shirt_number}</span>}{p.name}
                </button>
              )
            })}
          </div>
        )}
        <input
          style={input}
          list="tagger-players"
          placeholder={squad.length ? 'Opposition or other player…' : 'Player name'}
          value={e.player_id ? '' : (e.player ?? '')}
          onChange={ev => onChange({ player: ev.target.value || null, player_id: null })}
          onKeyDown={blurOnDone}
        />
        <datalist id="tagger-players">{players.map(p => <option key={p} value={p} />)}</datalist>
      </div>

      <div style={{ marginBottom: '10px' }}>
        <div style={label}>Result ({template.successKey.toUpperCase()} / {template.failKey.toUpperCase()})</div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button type="button" style={pill(e.success === true, '#22C55E')} onClick={() => onChange({ success: e.success === true ? null : true })}>Success</button>
          <button type="button" style={pill(e.success === false, '#EF4444')} onClick={() => onChange({ success: e.success === false ? null : false })}>Fail</button>
        </div>
      </div>

      {canGrade && <div style={{ marginBottom: '10px' }}>
        <div style={label}>Grade (− 0 1 2)</div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {GRADES.map(g => (
            <button key={g} type="button" style={pill(e.grade === g, GRADE_COLORS[g])} onClick={() => onChange({ grade: e.grade === g ? null : g })}>
              {g > 0 ? `+${g}` : g === -1 ? '−1' : '0'} <span style={{ opacity: 0.6, fontWeight: 500, fontSize: '11px' }}>{GRADE_KEYS[g]}</span>
            </button>
          ))}
        </div>
      </div>}

      {veiGroups.map(g => <GroupChips key={g.name} group={g} labels={e.labels} onChange={labels => onChange({ labels })} />)}

      <details style={{ marginBottom: '10px' }} open={otherGroups.some(g => labelsIn(e.labels, g.name).length > 0) || freeLabels.length > 0}>
        <summary style={{ ...label, cursor: 'pointer', marginBottom: 6 }}>More labels</summary>
        {otherGroups.map(g => <GroupChips key={g.name} group={g} labels={e.labels} onChange={labels => onChange({ labels })} />)}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: freeLabels.length ? '6px' : 0 }}>
          {freeLabels.map(l => (
            <span key={l} style={{ background: '#111', color: '#fff', borderRadius: 9999, padding: '2px 8px', fontSize: '12px' }}>
              {l}{' '}
              <button type="button" aria-label={`Remove ${l}`} onClick={() => onChange({ labels: e.labels.filter(x => x !== l) })} style={{ background: 'none', border: 'none', color: '#9CA3AF', cursor: 'pointer', padding: 0 }}>×</button>
            </span>
          ))}
        </div>
        <input
          style={input}
          placeholder="Add your own label and press Enter"
          value={labelDraft}
          onChange={ev => setLabelDraft(ev.target.value)}
          onKeyDown={ev => {
            if (ev.key === 'Enter' && labelDraft.trim()) {
              if (!e.labels.includes(labelDraft.trim())) onChange({ labels: [...e.labels, labelDraft.trim()] })
              setLabelDraft('')
            } else if (ev.key === 'Escape') (ev.target as HTMLInputElement).blur()
          }}
        />
      </details>

      <div style={{ marginBottom: '12px' }}>
        <div style={label}>Comment</div>
        <textarea
          style={{ ...input, minHeight: '48px', resize: 'vertical' }}
          value={e.comment ?? ''}
          onChange={ev => onChange({ comment: ev.target.value || null })}
          onKeyDown={ev => { if (ev.key === 'Escape') (ev.target as HTMLTextAreaElement).blur() }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
        <div style={{ ...label, marginBottom: 0 }}>Position</div>
        <span style={{ fontSize: '12px', color: '#6B7280', marginLeft: '8px' }}>{step}</span>
        <label style={{ marginLeft: 'auto', fontSize: '12px', color: '#6B7280', display: 'inline-flex', gap: 4, alignItems: 'center' }} title="Turn on when this team is attacking right-to-left on the video, so clicks are stored own goal → opponent goal">
          <input type="checkbox" checked={mirror} onChange={ev => onMirror(ev.target.checked)} /> attacking ←
        </label>
      </div>
      <Pitch
        dims={dims}
        onPoint={handlePoint}
        onContextMenu={() => onChange({ x: null, y: null, end_x: null, end_y: null })}
        showDirection={false}
      >
        <text x={mirror ? 1 : dims.length - 1} y={dims.width + 1.4} fontSize={1.4} fill="#D1FAE5" textAnchor={mirror ? 'start' : 'end'}>
          {mirror ? '← attacking' : 'attacking →'}
        </text>
        {e.x !== null && e.y !== null && (() => {
          const a = view(e.x, e.y)
          const b = e.end_x !== null && e.end_y !== null ? view(e.end_x, e.end_y) : null
          return (
            <g pointerEvents="none">
              {b && <line x1={sx(a.x, dims)} y1={sy(a.y, dims)} x2={sx(b.x, dims)} y2={sy(b.y, dims)} stroke="#FDE047" strokeWidth={0.4} markerEnd="url(#arrow-head)" />}
              <circle cx={sx(a.x, dims)} cy={sy(a.y, dims)} r={1} fill="#FDE047" stroke="#111" strokeWidth={0.15} />
            </g>
          )
        })()}
      </Pitch>
      <div style={{ fontSize: '11px', color: '#9CA3AF', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
        {e.x !== null ? `x ${e.x}, y ${e.y}` : 'no position'}{e.end_x !== null ? ` → x ${e.end_x}, y ${e.end_y}` : ''}
        {' · '}{dims.length} × {dims.width} m
      </div>
    </div>
  )
}

function chip(on: boolean, strong = true): React.CSSProperties {
  return {
    border: on ? '1px solid #111' : '1px solid #E5E7EB', background: on ? '#111' : '#fff', color: on ? '#fff' : strong ? '#111' : '#9CA3AF',
    borderRadius: 9999, padding: '3px 9px', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit',
  }
}

function GroupChips({ group, labels, onChange }: { group: LabelGroup; labels: string[]; onChange: (labels: string[]) => void }) {
  const on = new Set(labelsIn(labels, group.name))
  const keyFor = Object.fromEntries(Object.entries(group.keys).map(([k, l]) => [l, k]))
  return (
    <div style={{ marginBottom: '10px' }}>
      <div style={label}>{group.name}{group.multi ? '' : ' · pick one'}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {group.labels.map(l => (
          <button key={l} type="button" onClick={() => onChange(toggleLabel(labels, group, l))} style={chip(on.has(l))}>
            {l}{keyFor[l] && <span style={{ opacity: 0.6, marginLeft: 4 }}>{keyFor[l].toUpperCase()}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
