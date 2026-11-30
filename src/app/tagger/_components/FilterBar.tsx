'use client'

import { EMPTY_FILTERS, isFiltered, type Filters } from '@/lib/tagger/filters'

type Props = {
  filters: Filters
  onChange: (f: Filters) => void
  actions: string[]
  teams: string[]
  players: string[]
  hasSecondHalf: boolean
  count: number
  total: number
}

const sel: React.CSSProperties = {
  border: '1px solid #E5E7EB', borderRadius: '6px', padding: '4px 6px', fontSize: '12px',
  background: '#fff', color: '#111', fontFamily: 'inherit', maxWidth: '100%',
}

export default function FilterBar({ filters: f, onChange, actions, teams, players, hasSecondHalf, count, total }: Props) {
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => onChange({ ...f, [k]: v })
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '8px' }}>
      <select aria-label="Action" style={sel} value={f.action} onChange={e => set('action', e.target.value)}>
        <option value="">All actions</option>
        {actions.map(a => <option key={a}>{a}</option>)}
      </select>
      <select aria-label="Half" style={sel} value={f.half} onChange={e => set('half', e.target.value as Filters['half'])} disabled={!hasSecondHalf} title={hasSecondHalf ? '' : 'Set the 2nd-half start to filter by half'}>
        <option value="">Both halves</option>
        <option value="1">1st half</option>
        <option value="2">2nd half</option>
      </select>
      <select aria-label="Team" style={sel} value={f.team} onChange={e => set('team', e.target.value)}>
        <option value="">All teams</option>
        {teams.map(t => <option key={t}>{t}</option>)}
        <option value="(none)">(no team)</option>
      </select>
      <select aria-label="Player" style={sel} value={f.player} onChange={e => set('player', e.target.value)}>
        <option value="">All players</option>
        {players.map(p => <option key={p}>{p}</option>)}
        <option value="(none)">(no player)</option>
      </select>
      <select aria-label="Success" style={sel} value={f.success} onChange={e => set('success', e.target.value as Filters['success'])}>
        <option value="">Any result</option>
        <option value="yes">Successful</option>
        <option value="no">Unsuccessful</option>
        <option value="unmarked">Not marked</option>
      </select>
      <select aria-label="Grade" style={sel} value={f.grade} onChange={e => set('grade', e.target.value as Filters['grade'])}>
        <option value="">Any grade</option>
        <option value="-1">−1</option>
        <option value="0">0</option>
        <option value="1">+1</option>
        <option value="2">+2</option>
        <option value="none">Ungraded</option>
      </select>
      <label style={{ fontSize: '12px', color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        <input type="checkbox" checked={f.ungradedOnly} onChange={e => set('ungradedOnly', e.target.checked)} />
        Ungraded only
      </label>
      <span style={{ fontSize: '12px', color: '#9CA3AF', marginLeft: 'auto' }}>
        {count === total ? `${total} events` : `${count} of ${total}`}
        {isFiltered(f) && (
          <button type="button" onClick={() => onChange(EMPTY_FILTERS)} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#111', textDecoration: 'underline', cursor: 'pointer', fontSize: '12px', fontFamily: 'inherit' }}>
            clear
          </button>
        )}
      </span>
    </div>
  )
}
