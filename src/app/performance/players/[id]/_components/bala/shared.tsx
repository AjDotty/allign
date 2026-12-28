export const card: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 10, background: '#FFFFFF', padding: 'clamp(16px, 4vw, 24px)', marginBottom: 20 }

export const mutedLabel: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }

export const pill = (on: boolean): React.CSSProperties => ({
  padding: '6px 14px', borderRadius: 9999, fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit',
  border: `1px solid ${on ? '#111111' : '#E5E7EB'}`, background: on ? '#111111' : '#FFFFFF', color: on ? '#FFFFFF' : '#111111',
})

export const blackButton: React.CSSProperties = {
  background: '#111111', color: '#FFFFFF', border: 'none', borderRadius: 8, padding: '10px 18px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
}

export const fmtClock = (s: number | null) =>
  s === null ? '–' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export const fmtDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const ACTION_LABELS: Record<string, string> = { pass: 'Pass', shot: 'Shot', carry: 'Carry', dribble: 'Dribble', defensive_action: 'Defending' }
