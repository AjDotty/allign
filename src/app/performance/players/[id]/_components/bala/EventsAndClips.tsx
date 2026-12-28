'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, Play } from 'lucide-react'
import { inWindow, type TimelineWindow } from '@/lib/vei/timeline'
import type { BalaEvent } from './BalaDashboard'
import { ACTION_LABELS, fmtClock } from './shared'

const GRADES: Record<string, { label: string; color: string }> = {
  '2': { label: 'Outstanding', color: '#2563EB' },
  '1': { label: 'Above expected', color: '#16A34A' },
  '0': { label: 'As expected', color: '#9CA3AF' },
  '-1': { label: 'Below expected', color: '#DC2626' },
}
const PLURAL: Record<string, string> = { pass: 'Passes', shot: 'Shots', carry: 'Carries', dribble: 'Dribbles', defensive_action: 'Defending' }
const FIRST = 10 // rows before "Show all"

const labelOf = (e: BalaEvent) => e.subCategory || ACTION_LABELS[e.eventType] || e.eventType
const isKey = (e: BalaEvent) => !!(e.isGoal || e.isBigChance || e.isHvDef)

/** Every action in the match. The totals at the top are also the filters. */
export default function EventsAndClips({ events, window, onClearWindow }: { events: BalaEvent[]; window: TimelineWindow | null; onClearWindow: () => void }) {
  const [type, setType] = useState<string | null>(null) // null = all, 'key' = key moments
  const [activeId, setActiveId] = useState<string | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const hasClips = events.some(e => e.clipUrl)
  const inSpell = window ? events.filter(e => inWindow(e.timestampSeconds, window)) : events
  const matches = (e: BalaEvent) => type === null || (type === 'key' ? isKey(e) : e.eventType === type)
  const shown = inSpell.filter(matches)
  const rows = showAll ? shown : shown.slice(0, FIRST)

  const clips = shown.filter(e => e.clipUrl)
  // Until something is picked, open on the best clip in the list.
  const active = clips.find(e => e.id === activeId) ?? [...clips].sort((a, b) => b.grade - a.grade)[0] ?? null
  const clipIndex = active ? clips.indexOf(active) : -1

  const tiles = [
    { id: null, label: 'All', total: inSpell.length, sub: null as string | null },
    ...Object.keys(ACTION_LABELS).filter(t => events.some(e => e.eventType === t)).map(t => {
      const list = inSpell.filter(e => e.eventType === t)
      return { id: t, label: PLURAL[t], total: list.length, sub: list.length ? `${Math.round((list.filter(e => e.completed).length / list.length) * 100)}% success` : null }
    }),
    ...(events.some(isKey) ? [{ id: 'key', label: 'Key moments', total: inSpell.filter(isKey).length, sub: null }] : []),
  ]

  return (
    <>
      <h2 id="h-actions">Your actions</h2>
      {window ? (
        <div className="bala-chips"><button type="button" onClick={onClearWindow} aria-label="Show the whole match">{Math.round(window.start / 60)}–{Math.round(window.end / 60)} min only ✕</button></div>
      ) : <p className="bala-sub">Tap a number to see just those.</p>}

      <div className="bala-tiles" role="group" aria-label="Filter actions">
        {tiles.map(t => (
          <button key={t.label} type="button" aria-pressed={type === t.id} onClick={() => { setType(t.id); setShowAll(false) }}>
            <b>{t.total}</b><span>{t.label}</span>{t.sub && <small>{t.sub}</small>}
          </button>
        ))}
      </div>

      <div className={hasClips ? 'bala-events has-clips' : 'bala-events'}>
        {active?.clipUrl && (
          <div className="bala-clip">
            <div style={{ border: '1px solid #E5E7EB', borderRadius: 10, overflow: 'hidden' }}>
              <video key={active.id} src={`${active.clipUrl}#t=0.1`} onError={() => setFailedUrl(active.clipUrl)} controls playsInline preload="metadata" style={{ width: '100%', aspectRatio: '16/9', background: '#000000', display: 'block' }} />
              {failedUrl === active.clipUrl && (
                <div role="alert" style={{ fontSize: 14, color: '#92400E', background: '#FFFBEB', padding: '10px 14px' }}>This clip didn’t load. Refresh the page and try again.</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px 8px 14px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{labelOf(active)}</div>
                  <div style={{ fontSize: 13, color: '#6B7280' }}>Clip {clipIndex + 1} of {clips.length}</div>
                </div>
                <button type="button" className="bala-round" aria-label="Previous clip" disabled={clipIndex <= 0} onClick={() => setActiveId(clips[clipIndex - 1].id)}><ChevronLeft size={20} /></button>
                <button type="button" className="bala-round" aria-label="Next clip" disabled={clipIndex >= clips.length - 1} onClick={() => setActiveId(clips[clipIndex + 1].id)}><ChevronRight size={20} /></button>
              </div>
            </div>
          </div>
        )}

        <div>
          {!shown.length && <p className="bala-sub" style={{ padding: '24px 0', textAlign: 'center' }}>Nothing here. Try another number above.</p>}
          {rows.map(e => {
            const g = GRADES[String(e.grade)] ?? GRADES['0']
            const inside = (
              <>
                <span style={{ width: 44, flexShrink: 0, fontSize: 13, color: '#6B7280', fontVariantNumeric: 'tabular-nums' }}>{fmtClock(e.timestampSeconds)}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{labelOf(e)}{e.isGoal ? ' ⚽' : ''}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#6B7280', marginTop: 2 }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: g.color, flexShrink: 0 }} />
                    {g.label}{e.completed === false ? ' · unsuccessful' : ''}
                  </span>
                </span>
              </>
            )
            if (!e.clipUrl) return <div key={e.id} className="bala-row">{inside}</div>
            const on = active?.id === e.id
            return (
              <button key={e.id} type="button" className="bala-row" aria-pressed={on} onClick={() => setActiveId(e.id)}>
                {inside}
                <span aria-label="Watch clip" style={{ width: 36, height: 36, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? '#111111' : '#F3F4F6', color: on ? '#FFFFFF' : '#111111' }}><Play aria-hidden size={14} fill="currentColor" /></span>
              </button>
            )
          })}
          {shown.length > rows.length && (
            <button type="button" className="bala-btn light" style={{ width: '100%', marginTop: 14 }} onClick={() => setShowAll(true)}>Show all {shown.length}</button>
          )}
        </div>
      </div>
    </>
  )
}
