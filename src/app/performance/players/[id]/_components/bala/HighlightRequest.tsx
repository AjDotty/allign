'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { REEL_ACTIONS, REEL_FORMATS, REEL_QUALITY, reelEvents } from '@/lib/vei/highlights'
import type { BalaEvent, BalaMatch, ReelRequest } from './BalaDashboard'
import { blackButton, fmtDate, mutedLabel, pill } from './shared'

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

export default function HighlightRequest({ playerId, match, events, previous, onClose }: {
  playerId: string; match: BalaMatch; events: BalaEvent[]; previous: ReelRequest[]; onClose: () => void
}) {
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const available = REEL_ACTIONS.filter(a => events.some(e => e.eventType === a.id))
  const [actions, setActions] = useState<string[]>(available.map(a => a.id))
  const [quality, setQuality] = useState<string>('best')
  const [keyMoments, setKeyMoments] = useState(true)
  const [formats, setFormats] = useState<string[]>(['16:9'])
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  // Native modal: keeps keyboard focus inside and closes with Esc.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])

  const count = reelEvents(events, { actions, quality, keyMoments }).length
  const canSend = count > 0 && formats.length > 0 && state === 'idle'

  async function send() {
    setState('sending')
    setError(null)
    const { error: err } = await createClient().rpc('request_highlight_reel', {
      p_match_id: match.id, p_player_id: playerId, p_formats: formats, p_actions: actions,
      p_quality: quality, p_key_moments: keyMoments, p_note: note,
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
    <dialog
      ref={dialog} aria-labelledby="reel-title" onClose={onClose}
      onClick={e => { if (e.target === dialog.current) dialog.current?.close() }}
      style={{ margin: 'auto', padding: 0, border: 'none', borderRadius: 10, width: 'min(560px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', color: '#111111', background: '#FFFFFF' }}
    >
      <div style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 id="reel-title" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Request a highlight reel</h2>
            <div style={{ fontSize: 13, color: '#6B7280', marginTop: 4 }}>Your last match: {match.label} · {fmtDate(match.date)}</div>
          </div>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} style={{ border: 'none', background: 'none', fontSize: 18, color: '#6B7280', cursor: 'pointer', alignSelf: 'flex-start' }}>✕</button>
        </div>

        {state === 'sent' ? (
          <div role="status" style={{ padding: '32px 0 8px', textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Request sent</div>
            <p style={{ fontSize: 14, color: '#6B7280', margin: '8px 0 20px' }}>The team has been told what you’d like in your reel.</p>
            <button type="button" onClick={() => dialog.current?.close()} style={blackButton}>Done</button>
          </div>
        ) : (
          <>
            <Group title="What to include">
              {available.map(a => {
                const on = actions.includes(a.id)
                return <button key={a.id} type="button" aria-pressed={on} onClick={() => setActions(toggle(actions, a.id))} style={pill(on)}>{a.label}</button>
              })}
            </Group>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={keyMoments} onChange={e => setKeyMoments(e.target.checked)} style={{ accentColor: '#111111', width: 16, height: 16 }} />
              Always include goals and big chances
            </label>

            <Group title="Which moments">
              {REEL_QUALITY.map(q => <button key={q.id} type="button" aria-pressed={quality === q.id} onClick={() => setQuality(q.id)} style={pill(quality === q.id)}>{q.label}</button>)}
            </Group>

            <Group title="Video shape (pick one or both)">
              {REEL_FORMATS.map(f => {
                const on = formats.includes(f.id)
                return (
                  <button key={f.id} type="button" aria-pressed={on} onClick={() => setFormats(toggle(formats, f.id))}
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

            <label style={{ display: 'block', marginTop: 20 }}>
              <span style={mutedLabel}>Anything else? (optional)</span>
              <textarea value={note} maxLength={300} rows={2} onChange={e => setNote(e.target.value)} style={{ width: '100%', marginTop: 8, border: '1px solid #E5E7EB', borderRadius: 8, padding: 10, fontSize: 14, fontFamily: 'inherit', color: '#111111', background: '#FFFFFF', resize: 'vertical' }} />
            </label>

            {error && <p role="alert" style={{ fontSize: 13, color: '#DC2626', margin: '12px 0 0' }}>{error}</p>}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 20 }}>
              <span aria-live="polite" style={{ fontSize: 13, color: '#6B7280' }}>
                {count === 0 ? 'No moments match. Try adding more.' : formats.length === 0 ? 'Pick a video shape.' : `${count} moment${count === 1 ? '' : 's'} match`}
              </span>
              <button type="button" disabled={!canSend} onClick={() => void send()} style={{ ...blackButton, opacity: canSend ? 1 : 0.4, cursor: canSend ? 'pointer' : 'default' }}>
                {state === 'sending' ? 'Sending…' : 'Send request'}
              </button>
            </div>

            {previous.length > 0 && (
              <div style={{ borderTop: '1px solid #E5E7EB', marginTop: 20, paddingTop: 16 }}>
                <div style={mutedLabel}>Already requested</div>
                {previous.map(r => (
                  <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, marginTop: 8 }}>
                    <span>{fmtDate(r.createdAt.slice(0, 10))} · {r.formats.join(' + ')}</span>
                    {r.reelUrl?.startsWith('https://')
                      ? <a href={r.reelUrl} target="_blank" rel="noreferrer" style={{ color: '#111111', fontWeight: 600 }}>Watch reel</a>
                      : <span style={{ color: '#6B7280' }}>{r.status === 'ready' ? 'Ready' : 'Being made'}</span>}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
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
