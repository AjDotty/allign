'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { RATING_MAX, RATING_MIN, RATING_NEUTRAL, ratingColor } from '@/lib/vei/rating'
import type { TimelineWindow } from '@/lib/vei/timeline'

// Rows sharing one clock: the running VEI rating, then what happened in each 5-minute spell.
// Position above / below the line carries good / bad, so colour is never the only cue.
// Phones show one of the three spell rows at a time; wider screens show them all.

const UP = '#2563EB'
const DOWN = '#DC2626'
const INK = '#111111'
const RATING_H = 170
const LANE_H = 84
const GAP = 34 // room for each row's title

const LANES = [
  { id: 'volume', label: 'Volume', help: 'How much you did. Harder actions make a taller bar.' },
  { id: 'efficiency', label: 'Efficiency', help: 'How well you did it. Above the line is better than expected.' },
  { id: 'impact', label: 'Impact', help: 'Goals, big chances and key defensive actions.' },
] as const
type LaneId = (typeof LANES)[number]['id']

const min = (s: number) => Math.round(s / 60)
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export default function MatchTimeline({ windows, secondHalfStart, selectedStart, onSelect, onSeeActions }: {
  windows: TimelineWindow[]; secondHalfStart: number | null
  selectedStart: number | null; onSelect: (start: number | null) => void
  onSeeActions: () => void
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const [lane, setLane] = useState<LaneId>('volume')

  const heading = (
    <>
      <h2 id="h-timeline">Match timeline</h2>
      <p className="bala-sub">How your rating moved, in 5-minute spells. Slide across the chart to explore.</p>
    </>
  )
  if (!windows.length) return <>{heading}<p className="bala-sub" style={{ padding: '32px 0', textAlign: 'center' }}>There’s no timing information for this match yet.</p></>

  const n = windows.length
  const maxVolume = Math.max(...windows.map(w => w.volume), 1)
  const maxImpact = Math.max(...windows.map(w => w.impact), 1)
  const index = windows.findIndex(w => w.start === selectedStart)
  const selected = windows[index] ?? null
  const active = windows.find(w => w.start === hovered) ?? selected
  const moments = windows.filter(w => w.goals || w.bigChances)
  const ratingY = (r: number) => ((RATING_MAX - r) / (RATING_MAX - RATING_MIN)) * 100

  // Starts at 6.0, then one point at the end of each spell.
  const points = [{ x: 0, y: ratingY(RATING_NEUTRAL) }, ...windows.map((w, i) => ({ x: ((i + 1) / n) * 100, y: ratingY(w.rating) }))]
  const line = points.map(p => `${p.x},${p.y}`).join(' ')
  const half = secondHalfStart !== null ? (secondHalfStart / (n * (windows[0].end - windows[0].start))) * 100 : null
  const labelEvery = Math.max(1, Math.ceil(n / 6))

  const rowTitle = (t: string) => <div style={{ height: GAP, display: 'flex', alignItems: 'flex-end', paddingBottom: 6, fontSize: 13, fontWeight: 600, color: '#374151' }}>{t}</div>
  const describe = (w: TimelineWindow) =>
    `${min(w.start)} to ${min(w.end)} minutes: rating ${w.rating.toFixed(1)}, ${count(w.actions, 'action')}` +
    `${w.efficiency !== null ? `, average grade ${w.efficiency.toFixed(1)}` : ''}, ${count(w.goals, 'goal')}, ${count(w.bigChances, 'big chance')}, ${count(w.hvDef, 'key defensive action')}`

  // Finger or mouse: which spell is under it
  const spellAt = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    return windows[Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)))].start
  }

  return (
    <>
      {heading}

      <div
        className="bala-chart"
        onPointerMove={e => { if (e.pointerType === 'mouse') setHovered(spellAt(e)); else onSelect(spellAt(e)) }}
        onPointerLeave={() => setHovered(null)}
      >
        <div className="bala-lanes" data-lane={lane}>
          {rowTitle('VEI rating')}
          <div style={{ position: 'relative', height: RATING_H }}>
            {[9, RATING_NEUTRAL, 3].map(r => (
              <div key={r} style={{ position: 'absolute', left: 0, right: 0, top: `${ratingY(r)}%`, borderTop: `1px solid ${r === RATING_NEUTRAL ? '#9CA3AF' : '#F3F4F6'}` }}>
                <span style={{ position: 'absolute', left: 0, bottom: 1, fontSize: 12, color: '#6B7280' }}>{r}</span>
              </div>
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
              <polyline points={line} fill="none" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {windows.map((w, i) => (w.goals > 0 || i === n - 1 || w === active) && (
              <span key={w.start} aria-hidden style={{ position: 'absolute', left: `${((i + 1) / n) * 100}%`, top: `${ratingY(w.rating)}%`, width: 12, height: 12, margin: '-6px 0 0 -6px', borderRadius: '50%', background: ratingColor(w.rating), boxShadow: '0 0 0 2px #FFFFFF' }}>
                {w.goals > 0 && <span style={{ position: 'absolute', bottom: 14, left: -2, fontSize: 14 }}>⚽</span>}
              </span>
            ))}
          </div>

          <div className="lane volume">
            {rowTitle('Volume')}
            <Lane windows={windows} bar={w => ({ top: 100 - (w.volume / maxVolume) * 100, height: (w.volume / maxVolume) * 100, color: '#6B7280' })} />
          </div>
          <div className="lane efficiency">
            {rowTitle('Efficiency')}
            <Lane
              windows={windows} baseline={(2 / 3) * 100}
              // Grades run −1…+2, so the "as expected" line sits two thirds of the way down.
              bar={w => {
                if (w.efficiency === null) return null
                const h = (Math.abs(w.efficiency) / 3) * 100
                const base = (2 / 3) * 100
                return w.efficiency >= 0 ? { top: base - h, height: h, color: UP } : { top: base, height: h, color: DOWN, down: true }
              }}
            />
          </div>
          <div className="lane impact">
            {rowTitle('Impact')}
            <Lane windows={windows} bar={w => ({ top: 100 - (w.impact / maxImpact) * 100, height: (w.impact / maxImpact) * 100, color: INK })} />
          </div>
        </div>

        {half !== null && half < 100 && (
          <div aria-hidden style={{ position: 'absolute', top: 14, bottom: 0, left: `${half}%`, borderLeft: '1px dashed #9CA3AF' }}>
            <span style={{ position: 'absolute', top: -2, left: 5, fontSize: 12, color: '#6B7280', whiteSpace: 'nowrap' }}>2nd half</span>
          </div>
        )}

        {/* One full-height button per spell, so it also works from the keyboard */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
          {windows.map(w => {
            const on = w.start === selectedStart
            return (
              <button
                key={w.start} type="button" aria-pressed={on} aria-label={describe(w)} onClick={() => onSelect(w.start)}
                style={{ flex: 1, minWidth: 0, padding: 0, border: 'none', borderRadius: 4, cursor: 'pointer', touchAction: 'pan-y', background: on ? 'rgba(17,17,17,0.1)' : w.start === hovered ? 'rgba(17,17,17,0.04)' : 'transparent' }}
              />
            )
          })}
        </div>
      </div>

      <div aria-hidden style={{ display: 'flex', borderTop: '1px solid #E5E7EB', marginTop: 4, paddingTop: 4 }}>
        {windows.map((w, i) => (
          <div key={w.start} style={{ flex: 1, minWidth: 0, fontSize: 12, color: '#6B7280', whiteSpace: 'nowrap' }}>{i % labelEvery === 0 ? `${min(w.start)}′` : ''}</div>
        ))}
      </div>

      <div className="bala-lane-pick" style={{ marginTop: 12 }}>
        <div className="bala-seg" role="group" aria-label="What the bars show">
          {LANES.map(l => <button key={l.id} type="button" aria-pressed={lane === l.id} onClick={() => setLane(l.id)}>{l.label}</button>)}
        </div>
        <p className="bala-sub" style={{ marginTop: 8 }}>{LANES.find(l => l.id === lane)?.help}</p>
      </div>

      <div className="bala-readout" aria-live="polite">
        {active ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{min(active.start)}–{min(active.end)} min</div>
                <div style={{ fontSize: 14, color: '#374151' }}>Rating so far <strong>{active.rating.toFixed(1)}</strong></div>
              </div>
              {selected && (
                <>
                  <button type="button" className="bala-round" aria-label="Earlier spell" disabled={index === 0} onClick={() => onSelect(windows[index - 1].start)}><ChevronLeft size={20} /></button>
                  <button type="button" className="bala-round" aria-label="Later spell" disabled={index === n - 1} onClick={() => onSelect(windows[index + 1].start)}><ChevronRight size={20} /></button>
                  <button type="button" className="bala-round" aria-label="Show the whole match" onClick={() => onSelect(null)}><X size={18} /></button>
                </>
              )}
            </div>
            <div style={{ fontSize: 14, color: '#374151', marginTop: 8, lineHeight: 1.5 }}>
              {[
                active.goals > 0 && `⚽ ${count(active.goals, 'goal')}`,
                active.bigChances > 0 && count(active.bigChances, 'big chance'),
                active.hvDef > 0 && count(active.hvDef, 'key defensive action'),
                active.efficiency === null ? 'No actions in this spell'
                  : active.efficiency > 0 ? 'Better than expected overall' : active.efficiency < 0 ? 'Below expected overall' : 'As expected overall',
              ].filter(Boolean).join(' · ')}
            </div>
            {selected && active === selected && selected.actions > 0 && (
              <button type="button" className="bala-btn light" style={{ width: '100%', marginTop: 12 }} onClick={onSeeActions}>See {selected.actions === 1 ? 'this action' : `these ${selected.actions} actions`}</button>
            )}
          </>
        ) : moments.length ? (
          <>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Your big moments</div>
            <div className="bala-chips">
              {moments.map(w => (
                <button key={w.start} type="button" onClick={() => onSelect(w.start)}>
                  {w.goals ? `⚽ ${w.goals === 1 ? 'Goal' : `${w.goals} goals`}` : w.bigChances === 1 ? 'Big chance' : `${w.bigChances} big chances`} · {min(w.start)}–{min(w.end)}′
                </button>
              ))}
            </div>
          </>
        ) : <p className="bala-sub" style={{ margin: 0 }}>Tap or slide across the chart to see what you did in each spell.</p>}
      </div>
    </>
  )
}

type Bar = { top: number; height: number; color: string; down?: boolean } | null

function Lane({ windows, bar, baseline = 100 }: { windows: TimelineWindow[]; bar: (w: TimelineWindow) => Bar; baseline?: number }) {
  return (
    <div aria-hidden style={{ position: 'relative', height: LANE_H, display: 'flex' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: `${baseline}%`, borderTop: '1px solid #D1D5DB' }} />
      {windows.map(w => {
        const b = bar(w)
        return (
          <div key={w.start} style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            {b && b.height > 0 && (
              <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', width: 'min(24px, calc(100% - 2px))', top: `${b.top}%`, height: `${b.height}%`, background: b.color, borderRadius: b.down ? '0 0 4px 4px' : '4px 4px 0 0' }} />
            )}
          </div>
        )
      })}
    </div>
  )
}
