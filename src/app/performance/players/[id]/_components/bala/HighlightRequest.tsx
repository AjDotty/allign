'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { REEL_ACTIONS, REEL_FORMATS, REEL_QUALITY, reelEvents, type ReelFilters } from '@/lib/vei/highlights'
import type { BalaEvent, BalaMatch } from './BalaDashboard'

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])
const QUALITY_SHORT: Record<string, string> = { best: 'Best only', solid: 'Best + solid', all: 'Everything' }

/** The player picks what they want; staff make it on the Highlight requests page. */
export default function HighlightRequest({ playerId, match, events, onClose }: {
  playerId: string; match: BalaMatch; events: BalaEvent[]; onClose: () => void
}) {
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const available = REEL_ACTIONS.filter(a => events.some(e => e.eventType === a.id))
  const [filters, setFilters] = useState<ReelFilters>({ actions: available.map(a => a.id), quality: 'best', keyMoments: true })
  const [formats, setFormats] = useState<string[]>(['16:9'])
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  // Native modal: keeps keyboard focus inside and closes with Esc.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const close = () => dialog.current?.close()

  const count = reelEvents(events, filters).length
  const problem = count === 0 ? 'No moments match. Add some more.' : formats.length === 0 ? 'Pick a video shape.' : null

  async function send() {
    setState('sending')
    setError(null)
    const { error: err } = await createClient().rpc('request_highlight_reel', {
      p_match_id: match.id, p_player_id: playerId, p_formats: formats, p_actions: filters.actions,
      p_quality: filters.quality, p_key_moments: filters.keyMoments, p_note: note,
    })
    if (err) {
      setState('idle')
      // PGRST202 = the function isn't in the database (migration not applied yet).
      setError(
        err.code === 'PGRST202' ? 'Highlight requests aren’t switched on yet. Please tell your coach.'
        : err.code ? err.message
        : 'Couldn’t send your request. Check your connection and try again.', // no code = never reached the server
      )
      return
    }
    setState('sent')
    router.refresh()
  }

  return (
    <dialog ref={dialog} className="bala-dialog" aria-labelledby="reel-title" onClose={onClose} onClick={e => { if (e.target === dialog.current) close() }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 8px 8px var(--pad)' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="reel-title">{state === 'sent' ? 'Request sent' : 'Request your reel'}</h2>
          <div style={{ fontSize: 14, color: '#6B7280', marginTop: 2 }}>{match.label}</div>
        </div>
        <button type="button" aria-label="Close" onClick={close} className="bala-round" style={{ border: 'none' }}><X size={20} /></button>
      </div>

      {state === 'sent' ? (
        <div className="bala-dialog-body" role="status" style={{ textAlign: 'center', padding: '24px var(--pad) 28px' }}>
          <span aria-hidden style={{ width: 56, height: 56, borderRadius: '50%', background: '#111111', color: '#FFFFFF', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Check size={28} /></span>
          <p style={{ fontSize: 15, color: '#374151', lineHeight: 1.5, margin: '16px 0 20px' }}>The team has been told. Your reel will appear on this page when it’s ready.</p>
          <button type="button" className="bala-btn" style={{ width: '100%' }} onClick={close}>Done</button>
        </div>
      ) : (
        <>
          <div className="bala-dialog-body">
            <Group title="Which moments?">
              {REEL_QUALITY.map(q => <button key={q.id} type="button" className="bala-pick" aria-pressed={filters.quality === q.id} onClick={() => setFilters({ ...filters, quality: q.id })}>{QUALITY_SHORT[q.id] ?? q.label}</button>)}
            </Group>
            <Group title="Which actions?">
              {available.map(a => {
                const on = filters.actions.includes(a.id)
                return <button key={a.id} type="button" className="bala-pick" style={{ flex: '1 1 30%' }} aria-pressed={on} onClick={() => setFilters({ ...filters, actions: toggle(filters.actions, a.id) })}>{a.label}</button>
              })}
            </Group>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 15, minHeight: 44, marginTop: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={filters.keyMoments} onChange={e => setFilters({ ...filters, keyMoments: e.target.checked })} style={{ accentColor: '#111111', width: 20, height: 20 }} />
              Always include goals and big chances
            </label>
            <Group title="What shape? Pick one or both">
              {REEL_FORMATS.map(f => {
                const on = formats.includes(f.id)
                return (
                  <button key={f.id} type="button" className="bala-pick" aria-pressed={on} onClick={() => setFormats(toggle(formats, f.id))} style={{ padding: 14 }}>
                    <span aria-hidden style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ width: f.id === '16:9' ? 52 : 25, height: f.id === '16:9' ? 29 : 44, borderRadius: 4, border: '2px solid currentColor' }} />
                    </span>
                    <span style={{ display: 'block', marginTop: 8 }}>{f.label}</span>
                    <span style={{ display: 'block', fontSize: 12, fontWeight: 400, opacity: 0.75, marginTop: 2 }}>{f.id === '16:9' ? 'TV, laptop, YouTube' : 'TikTok, Reels, Stories'}</span>
                  </button>
                )
              })}
            </Group>
            <label style={{ display: 'block', marginTop: 20, fontSize: 15, fontWeight: 600 }}>
              Anything else? <span style={{ fontWeight: 400, color: '#6B7280' }}>(optional)</span>
              <textarea value={note} maxLength={300} rows={2} onChange={e => setNote(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 8, border: '1px solid #D1D5DB', borderRadius: 8, padding: 12, fontFamily: 'inherit', color: '#111111', background: '#FFFFFF', resize: 'vertical' }} />
            </label>
          </div>
          <div className="bala-dialog-foot">
            {error && <p role="alert" style={{ fontSize: 14, color: '#DC2626', margin: '0 0 10px' }}>{error}</p>}
            <button type="button" className="bala-btn" style={{ width: '100%' }} disabled={!!problem || state === 'sending'} onClick={() => void send()}>
              {state === 'sending' ? 'Sending…' : problem ?? `Request reel · ${count} moment${count === 1 ? '' : 's'}`}
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} style={{ marginTop: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>
    </div>
  )
}
