'use client'

import { useState } from 'react'
import { inWindow, type TimelineWindow } from '@/lib/vei/timeline'
import type { BalaEvent } from './BalaDashboard'
import { ACTION_LABELS, fmtClock, mutedLabel, pill } from './shared'

const GRADES: Record<string, { label: string; color: string }> = {
  '2': { label: 'Outstanding', color: '#2563EB' },
  '1': { label: 'Above expected', color: '#16A34A' },
  '0': { label: 'As expected', color: '#9CA3AF' },
  '-1': { label: 'Below expected', color: '#DC2626' },
}

const labelOf = (e: BalaEvent) => e.subCategory || ACTION_LABELS[e.eventType] || e.eventType

export default function EventsAndClips({ events, window, onClearWindow }: { events: BalaEvent[]; window: TimelineWindow | null; onClearWindow: () => void }) {
  const [type, setType] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)

  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const types = Object.keys(ACTION_LABELS).filter(t => events.some(e => e.eventType === t))
  const inSpell = window ? events.filter(e => inWindow(e.timestampSeconds, window)) : events
  const shown = type ? inSpell.filter(e => e.eventType === type) : inSpell

  const clips = shown.filter(e => e.clipUrl)
  // Until something is picked, open on the best clip in the list.
  const active = shown.find(e => e.id === activeId) ?? [...clips].sort((a, b) => b.grade - a.grade)[0] ?? null
  const clipIndex = active ? clips.findIndex(c => c.id === active.id) : -1

  const stats = types.map(t => {
    const list = events.filter(e => e.eventType === t)
    return { type: t, total: list.length, good: list.filter(e => e.completed).length }
  })
  const extras = [
    { label: 'Goals', value: events.filter(e => e.isGoal).length },
    { label: 'Big chances', value: events.filter(e => e.isBigChance).length },
    { label: 'Key defensive', value: events.filter(e => e.isHvDef).length },
  ]

  return (
    <>
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 14px' }}>Match stats and clips</h2>

      <div className="bala-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 12, background: '#111111', color: '#FFFFFF', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        {stats.map(s => (
          <div key={s.type}>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>{s.total}</div>
            <div style={{ fontSize: 12, marginTop: 6 }}>{ACTION_LABELS[s.type]}</div>
            <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 2 }}>{s.good} successful</div>
          </div>
        ))}
        {extras.map(x => (
          <div key={x.label}>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>{x.value}</div>
            <div style={{ fontSize: 12, marginTop: 6 }}>{x.label}</div>
          </div>
        ))}
      </div>

      <div className="bala-pills" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <button type="button" aria-pressed={type === null} onClick={() => setType(null)} style={pill(type === null)}>All</button>
        {types.map(t => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} style={pill(type === t)}>{ACTION_LABELS[t]}</button>)}
        {window && (
          <button type="button" onClick={onClearWindow} style={{ ...pill(false), background: '#F3F4F6' }}>
            {Math.round(window.start / 60)}–{Math.round(window.end / 60)} min ✕
          </button>
        )}
      </div>

      <div className="bala-events">
        {/* Events */}
        <div className="bala-list" style={{ border: '1px solid #E5E7EB', borderRadius: 10, maxHeight: 480, overflowY: 'auto' }}>
          {shown.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', fontSize: 13, color: '#6B7280' }}>No actions here.</div>
          ) : shown.map(e => {
            const g = GRADES[String(e.grade)] ?? GRADES['0']
            const on = active?.id === e.id
            return (
              <button
                key={e.id} type="button" aria-pressed={on} onClick={() => setActiveId(e.id)}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '10px 14px', border: 'none', borderBottom: '1px solid #F3F4F6', borderLeft: `3px solid ${on ? '#111111' : 'transparent'}`, background: on ? '#F9FAFB' : '#FFFFFF', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}
              >
                <span style={{ width: 42, flexShrink: 0, fontSize: 12, color: '#6B7280', fontVariantNumeric: 'tabular-nums' }}>{fmtClock(e.timestampSeconds)}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#111111' }}>
                    {labelOf(e)}{e.isGoal ? ' ⚽' : ''}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6B7280', marginTop: 2 }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: g.color, flexShrink: 0 }} />
                    {g.label}{e.completed === false ? ' · unsuccessful' : ''}
                  </span>
                </span>
                {e.clipUrl && <span style={{ fontSize: 12, fontWeight: 600, color: '#111111', flexShrink: 0 }}>▶ Clip</span>}
              </button>
            )
          })}
        </div>

        {/* Clip */}
        <div className={active?.clipUrl ? 'bala-clip has-clip' : 'bala-clip'}>
          {active?.clipUrl ? (
            <div style={{ border: '1px solid #E5E7EB', borderRadius: 10, overflow: 'hidden' }}>
              <video key={active.id} src={active.clipUrl} onError={() => setFailedUrl(active.clipUrl)} controls playsInline preload="metadata" style={{ width: '100%', aspectRatio: '16/9', background: '#000000', display: 'block' }} />
              {failedUrl === active.clipUrl && (
                <div role="alert" style={{ fontSize: 13, color: '#92400E', background: '#FFFBEB', padding: '10px 14px' }}>This clip didn’t load. Refresh the page and try again.</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{labelOf(active)}</div>
                  <div style={{ fontSize: 12, color: '#6B7280' }}>{fmtClock(active.timestampSeconds)} · clip {clipIndex + 1} of {clips.length}</div>
                </div>
                <button type="button" aria-label="Previous clip" disabled={clipIndex <= 0} onClick={() => setActiveId(clips[clipIndex - 1].id)} style={{ ...pill(false), opacity: clipIndex <= 0 ? 0.4 : 1 }}>‹</button>
                <button type="button" aria-label="Next clip" disabled={clipIndex >= clips.length - 1} onClick={() => setActiveId(clips[clipIndex + 1].id)} style={{ ...pill(false), opacity: clipIndex >= clips.length - 1 ? 0.4 : 1 }}>›</button>
              </div>
            </div>
          ) : (
            <div style={{ border: '1px dashed #D1D5DB', borderRadius: 10, padding: '56px 24px', textAlign: 'center' }}>
              <div style={mutedLabel}>{active ? labelOf(active) : 'Clips'}</div>
              <div style={{ fontSize: 13, color: '#6B7280', marginTop: 8 }}>
                {active ? 'There’s no clip for this action yet.' : 'No clips have been added here yet.'}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
