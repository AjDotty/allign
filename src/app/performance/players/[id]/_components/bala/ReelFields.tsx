'use client'

import { useEffect, useRef } from 'react'
import { REEL_ACTIONS, REEL_FORMATS, REEL_QUALITY, type ReelFilters } from '@/lib/vei/highlights'
import { blackButton, mutedLabel, pill } from './shared'

// The pop-up and its filters, shared by "make my reel" and "ask the team to make it".

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

/** A button that closes the pop-up it's in. */
export const CloseButton = ({ children }: { children: React.ReactNode }) => (
  <form method="dialog" style={{ display: 'inline' }}><button type="submit" style={blackButton}>{children}</button></form>
)

export const actionsIn = (events: { eventType: string }[]) => REEL_ACTIONS.filter(a => events.some(e => e.eventType === a.id))

export function ReelDialog({ title, subtitle, locked = false, onClose, children }: {
  title: string; subtitle: string
  /** while a video is being made, a stray tap outside shouldn't throw it away */
  locked?: boolean
  onClose: () => void; children: React.ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Native modal: keeps keyboard focus inside and closes with Esc.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const close = () => dialog.current?.close()
  return (
    <dialog
      ref={dialog} aria-labelledby="reel-title" onClose={onClose}
      onCancel={e => { if (locked) e.preventDefault() }}
      onClick={e => { if (!locked && e.target === dialog.current) close() }}
      style={{ margin: 'auto', padding: 0, border: 'none', borderRadius: 10, width: 'min(560px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', color: '#111111', background: '#FFFFFF' }}
    >
      <div style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 id="reel-title" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{title}</h2>
            <div style={{ fontSize: 13, color: '#6B7280', marginTop: 4 }}>{subtitle}</div>
          </div>
          {!locked && <button type="button" aria-label="Close" onClick={close} style={{ border: 'none', background: 'none', fontSize: 18, color: '#6B7280', cursor: 'pointer', alignSelf: 'flex-start' }}>✕</button>}
        </div>
        {children}
      </div>
    </dialog>
  )
}

export default function ReelFields({ events, filters, onFilters, formats, onFormats }: {
  events: { eventType: string }[]
  filters: ReelFilters; onFilters: (f: ReelFilters) => void
  formats: string[]; onFormats: (f: string[]) => void
}) {
  return (
    <>
      <Group title="What to include">
        {actionsIn(events).map(a => {
          const on = filters.actions.includes(a.id)
          return <button key={a.id} type="button" aria-pressed={on} onClick={() => onFilters({ ...filters, actions: toggle(filters.actions, a.id) })} style={pill(on)}>{a.label}</button>
        })}
      </Group>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 12, cursor: 'pointer' }}>
        <input type="checkbox" checked={filters.keyMoments} onChange={e => onFilters({ ...filters, keyMoments: e.target.checked })} style={{ accentColor: '#111111', width: 16, height: 16 }} />
        Always include goals and big chances
      </label>

      <Group title="Which moments">
        {REEL_QUALITY.map(q => <button key={q.id} type="button" aria-pressed={filters.quality === q.id} onClick={() => onFilters({ ...filters, quality: q.id })} style={pill(filters.quality === q.id)}>{q.label}</button>)}
      </Group>

      <Group title="Video shape (pick one or both)">
        {REEL_FORMATS.map(f => {
          const on = formats.includes(f.id)
          return (
            <button key={f.id} type="button" aria-pressed={on} onClick={() => onFormats(toggle(formats, f.id))}
              style={{ flex: '1 1 200px', display: 'flex', alignItems: 'center', gap: 14, padding: 14, borderRadius: 10, border: `2px solid ${on ? '#111111' : '#E5E7EB'}`, background: '#FFFFFF', color: '#111111', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
              <span aria-hidden style={{ width: 40, height: 40, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: f.id === '16:9' ? 40 : 22, height: f.id === '16:9' ? 22 : 40, borderRadius: 4, background: on ? '#111111' : '#D1D5DB' }} />
              </span>
              <span>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{on ? '✓ ' : ''}{f.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: '#6B7280', marginTop: 2 }}>{f.help}</span>
              </span>
            </button>
          )
        })}
      </Group>
    </>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} style={{ marginTop: 20 }}>
      <div style={{ ...mutedLabel, marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>
    </div>
  )
}
