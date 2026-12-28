'use client'

import { useId, useState } from 'react'

export const card: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 10, background: '#FFFFFF', padding: 'var(--card-pad, 24px)', marginBottom: 'var(--card-gap, 20px)' }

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

/** A heading with a "?" that opens a plain-English explanation underneath (works by tap as well as mouse). */
export function Explained({ title, summary, children }: { title: React.ReactNode; summary?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#111111' }}>{title}</div>
        <button
          type="button" className="bala-help" aria-expanded={open} aria-controls={id} aria-label={`What does ${typeof title === 'string' ? title : 'this'} mean?`}
          onClick={() => setOpen(o => !o)}
          style={{ width: 24, height: 24, flexShrink: 0, borderRadius: '50%', border: '1px solid #D1D5DB', background: open ? '#111111' : '#FFFFFF', color: open ? '#FFFFFF' : '#6B7280', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}
        >?</button>
      </div>
      {summary && <div style={{ fontSize: 13, color: '#6B7280', marginTop: 4, lineHeight: 1.5 }}>{summary}</div>}
      <div id={id} hidden={!open} style={{ background: '#F9FAFB', borderRadius: 8, padding: 12, marginTop: 10, fontSize: 13, color: '#374151', lineHeight: 1.55 }}>
        {children}
      </div>
    </div>
  )
}
