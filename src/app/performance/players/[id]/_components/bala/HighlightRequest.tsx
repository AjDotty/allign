'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { reelEvents, type ReelFilters } from '@/lib/vei/highlights'
import type { BalaEvent, BalaMatch, ReelRequest } from './BalaDashboard'
import ReelFields, { CloseButton, ReelDialog, actionsIn } from './ReelFields'
import { blackButton, fmtDate, mutedLabel } from './shared'

/** Ask the team to make a reel: used when the match has no clips, or the device can't make videos. */
export default function HighlightRequest({ playerId, match, events, previous, reason, onClose }: {
  playerId: string; match: BalaMatch; events: BalaEvent[]; previous: ReelRequest[]
  /** why the player can't make it themselves, if they tried */
  reason?: string | null
  onClose: () => void
}) {
  const router = useRouter()
  const [filters, setFilters] = useState<ReelFilters>({ actions: actionsIn(events).map(a => a.id), quality: 'best', keyMoments: true })
  const [formats, setFormats] = useState<string[]>(['16:9'])
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  const count = reelEvents(events, filters).length
  const canSend = count > 0 && formats.length > 0 && state === 'idle'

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
    <ReelDialog title="Request a highlight reel" subtitle={`${match.label} · ${fmtDate(match.date)}`} onClose={onClose}>
      {state === 'sent' ? (
        <div role="status" style={{ padding: '32px 0 8px', textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Request sent</div>
          <p style={{ fontSize: 14, color: '#6B7280', margin: '8px 0 20px' }}>The team has been told what you’d like in your reel.</p>
          <CloseButton>Done</CloseButton>
        </div>
      ) : (
        <>
          {reason && <p style={{ fontSize: 13, color: '#92400E', background: '#FFFBEB', borderRadius: 8, padding: 12, margin: '16px 0 0', lineHeight: 1.5 }}>{reason}</p>}
          <ReelFields events={events} filters={filters} onFilters={setFilters} formats={formats} onFormats={setFormats} />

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
    </ReelDialog>
  )
}
