'use client'

import { useState } from 'react'
import { Clapperboard, Download } from 'lucide-react'
import { REEL_FORMATS } from '@/lib/vei/highlights'
import type { BalaEvent, BalaMatch, ReelRequest } from './BalaDashboard'
import HighlightRequest from './HighlightRequest'
import { fmtDate } from './shared'

const formatLabel = (f: string) => REEL_FORMATS.find(x => x.id === f)?.label ?? f

/** One place for the match's highlight reel: ask for it, wait for it, watch it, save it. */
export default function ReelCard({ playerId, match, events, requests }: { playerId: string; match: BalaMatch; events: BalaEvent[]; requests: ReelRequest[] }) {
  const [open, setOpen] = useState(false)
  const [reelId, setReelId] = useState<string | null>(null)
  const [format, setFormat] = useState<string | null>(null)

  const ready = requests.filter(r => r.downloads.length) // newest first
  const waiting = requests.length - ready.length
  const reel = ready.find(r => r.id === reelId) ?? ready[0] ?? null
  const video = reel?.downloads.find(d => d.format === format) ?? reel?.downloads[0] ?? null
  const ask = (label: string, light = false) => events.length > 0 && (
    <button type="button" className={light ? 'bala-btn light' : 'bala-btn'} onClick={() => setOpen(true)}>{label}</button>
  )

  return (
    <>
      <h2 id="h-reel">Your highlight reel</h2>
      {reel && video ? (
        <div className="bala-reel bala-reel-ready">
          <video key={video.url} src={`${video.url}#t=0.1`} controls playsInline preload="metadata" aria-label={`Highlight reel, ${formatLabel(video.format)}`} style={{ aspectRatio: video.format === '9:16' ? '9 / 16' : '16 / 9' }} />
          <div className="bala-reel-body">
            {reel.downloads.length > 1 && (
              <div className="bala-seg" role="group" aria-label="Video shape">
                {reel.downloads.map(d => <button key={d.format} type="button" aria-pressed={d === video} onClick={() => setFormat(d.format)}>{formatLabel(d.format)}</button>)}
              </div>
            )}
            <a className="bala-btn" href={video.url}><Download aria-hidden size={18} /> Download</a>
            {ask('Ask for another reel', true)}
            {waiting > 0 && <div role="status" style={{ fontSize: 14, color: '#374151' }}>{waiting === 1 ? 'Another reel is' : `${waiting} more reels are`} being made.</div>}
            {ready.length > 1 && (
              <label style={{ fontSize: 13, color: '#6B7280' }}>
                Your reels from this match
                <select value={reel.id} onChange={e => { setReelId(e.target.value); setFormat(null) }} style={{ display: 'block', width: '100%', minHeight: 44, marginTop: 6, border: '1px solid #E5E7EB', borderRadius: 8, padding: '0 10px', fontSize: 16, background: '#FFFFFF', color: '#111111' }}>
                  {ready.map((r, i) => <option key={r.id} value={r.id}>Reel {ready.length - i} · {fmtDate(r.createdAt.slice(0, 10))}</option>)}
                </select>
              </label>
            )}
            <div style={{ fontSize: 13, color: '#6B7280', lineHeight: 1.5 }}>Other players may be in your video. Check with a parent or coach before posting it.</div>
          </div>
        </div>
      ) : (
        <div className="bala-reel">
          <div className="bala-reel-body" style={{ padding: 20 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <span aria-hidden style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 10, background: '#111111', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Clapperboard size={22} /></span>
              <div role={waiting ? 'status' : undefined}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{waiting ? 'Your reel is being made' : 'Get your best moments as a video'}</div>
                <div style={{ fontSize: 14, color: '#6B7280', marginTop: 2, lineHeight: 1.45 }}>{waiting ? 'It will appear here to watch and download.' : 'Pick what you want in it and the team will make it for you.'}</div>
              </div>
            </div>
            {waiting ? ask('Ask for another reel', true) : ask('Request my reel')}
          </div>
        </div>
      )}
      {open && <HighlightRequest playerId={playerId} match={match} events={events} onClose={() => setOpen(false)} />}
    </>
  )
}
