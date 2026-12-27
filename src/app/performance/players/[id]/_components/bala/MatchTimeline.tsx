'use client'

import { useState } from 'react'
import { RATING_MAX, RATING_MIN, RATING_NEUTRAL, ratingColor } from '@/lib/vei/rating'
import type { TimelineWindow } from '@/lib/vei/timeline'
import { Explained } from './shared'

// Four rows sharing one clock: the running VEI rating, then what happened in each 5-minute
// spell (volume, efficiency, impact). Position above / below the line carries good / bad, so
// colour is never the only cue.

const UP = '#2563EB'
const DOWN = '#DC2626'
const INK = '#111111'
const RATING_H = 130
const LANE_H = 64
const GAP = 34 // room for each row's title

export default function MatchTimeline({ windows, secondHalfStart, selectedStart, onSelect }: {
  windows: TimelineWindow[]; secondHalfStart: number | null
  selectedStart: number | null; onSelect: (start: number | null) => void
}) {
  const [hovered, setHovered] = useState<number | null>(null)

  const heading = (
    <Explained title="Match timeline" summary="How your VEI built up during the game. Tap a spell to see just those actions below.">
      The game is split into 5-minute spells, timed from the start of the match video.
      <ul style={{ margin: '8px 0 0', paddingLeft: 18, listStyle: 'disc' }}>
        <li><strong>VEI rating</strong> – your rating so far. It starts at 6.0 and ends on your final match rating.</li>
        <li><strong>Volume</strong> – how much you did in that spell. Harder actions make a taller bar.</li>
        <li><strong>Efficiency</strong> – how well you did it. Above the line is better than expected, below is worse.</li>
        <li><strong>Impact</strong> – goals, big chances and key defensive actions.</li>
      </ul>
      <br />These bars show your own actions, so they won’t match the 0–100 scores above, which compare you with others.
    </Explained>
  )

  if (!windows.length) {
    return <>{heading}<div style={{ padding: '36px 0', textAlign: 'center', color: '#6B7280', fontSize: 13 }}>There’s no timing information for this match yet.</div></>
  }

  const n = windows.length
  const maxVolume = Math.max(...windows.map(w => w.volume), 1)
  const maxImpact = Math.max(...windows.map(w => w.impact), 1)
  const active = windows.find(w => w.start === (hovered ?? selectedStart)) ?? null
  const min = (s: number) => Math.round(s / 60)
  const ratingY = (r: number) => ((RATING_MAX - r) / (RATING_MAX - RATING_MIN)) * 100

  // Starts at 6.0, then one point at the end of each spell.
  const points = [{ x: 0, y: ratingY(RATING_NEUTRAL) }, ...windows.map((w, i) => ({ x: ((i + 1) / n) * 100, y: ratingY(w.rating) }))]
  const line = points.map(p => `${p.x},${p.y}`).join(' ')
  const half = secondHalfStart !== null ? (secondHalfStart / (n * (windows[0].end - windows[0].start))) * 100 : null
  const labelEvery = Math.max(1, Math.ceil(n / 8))

  const rowTitle = (t: string) => <div style={{ height: GAP, display: 'flex', alignItems: 'flex-end', paddingBottom: 6, fontSize: 12, fontWeight: 600, color: '#374151' }}>{t}</div>
  const describe = (w: TimelineWindow) =>
    `${min(w.start)} to ${min(w.end)} minutes: rating ${w.rating.toFixed(1)}, ${w.actions} action${w.actions === 1 ? '' : 's'}` +
    `${w.efficiency !== null ? `, average grade ${w.efficiency.toFixed(1)}` : ''}, ${w.goals} goals, ${w.bigChances} big chances, ${w.hvDef} key defensive actions`

  return (
    <>
      {heading}

      {/* Readout: a fixed line rather than a floating box, so it works by touch too */}
      <div aria-live="polite" style={{ minHeight: 44, marginTop: 14, padding: '10px 14px', background: '#F9FAFB', borderRadius: 8, fontSize: 13, color: '#374151', display: 'flex', flexWrap: 'wrap', gap: '4px 18px', alignItems: 'center' }}>
        {active ? (
          <>
            <strong>{min(active.start)}–{min(active.end)} min</strong>
            <span>Rating so far <strong>{active.rating.toFixed(1)}</strong></span>
            <span>{active.actions} action{active.actions === 1 ? '' : 's'}</span>
            {active.efficiency !== null && <span>Average grade {active.efficiency > 0 ? '+' : ''}{active.efficiency.toFixed(1)}</span>}
            {active.goals > 0 && <span>⚽ {active.goals} goal{active.goals === 1 ? '' : 's'}</span>}
            {active.bigChances > 0 && <span>{active.bigChances} big chance{active.bigChances === 1 ? '' : 's'}</span>}
            {active.hvDef > 0 && <span>{active.hvDef} key defensive</span>}
          </>
        ) : <span style={{ color: '#6B7280' }}>Move over or tap a spell to see the details.</span>}
      </div>

      <div style={{ position: 'relative', marginTop: 4 }} onMouseLeave={() => setHovered(null)}>
        {rowTitle('VEI rating')}
        <div style={{ position: 'relative', height: RATING_H }}>
          {[9, RATING_NEUTRAL, 3].map(r => (
            <div key={r} style={{ position: 'absolute', left: 0, right: 0, top: `${ratingY(r)}%`, borderTop: `1px solid ${r === RATING_NEUTRAL ? '#9CA3AF' : '#F3F4F6'}` }}>
              <span style={{ position: 'absolute', right: 0, bottom: 1, fontSize: 11, color: '#6B7280' }}>{r}</span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <polyline points={line} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {windows.map((w, i) => (w.goals > 0 || i === n - 1 || w === active) && (
            <span key={w.start} aria-hidden style={{ position: 'absolute', left: `${((i + 1) / n) * 100}%`, top: `${ratingY(w.rating)}%`, width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: '50%', background: ratingColor(w.rating), boxShadow: '0 0 0 2px #FFFFFF' }}>
              {w.goals > 0 && <span style={{ position: 'absolute', bottom: 12, left: -3, fontSize: 13 }}>⚽</span>}
            </span>
          ))}
        </div>

        {rowTitle('Volume')}
        <Lane windows={windows} height={LANE_H} bar={w => ({ top: 100 - (w.volume / maxVolume) * 100, height: (w.volume / maxVolume) * 100, color: '#6B7280' })} />

        {rowTitle('Efficiency')}
        <Lane
          windows={windows} height={LANE_H} baseline={(2 / 3) * 100}
          // Grades run −1…+2, so the "as expected" line sits two thirds of the way down.
          bar={w => {
            if (w.efficiency === null) return null
            const h = (Math.abs(w.efficiency) / 3) * 100
            const base = (2 / 3) * 100
            return w.efficiency >= 0 ? { top: base - h, height: h, color: UP } : { top: base, height: h, color: DOWN, down: true }
          }}
        />

        {rowTitle('Impact')}
        <Lane windows={windows} height={LANE_H} bar={w => ({ top: 100 - (w.impact / maxImpact) * 100, height: (w.impact / maxImpact) * 100, color: INK })} />

        {half !== null && half < 100 && (
          <div aria-hidden style={{ position: 'absolute', top: 14, bottom: 0, left: `${half}%`, borderLeft: '1px dashed #9CA3AF' }}>
            <span style={{ position: 'absolute', top: -2, left: 5, fontSize: 11, color: '#6B7280', whiteSpace: 'nowrap' }}>2nd half</span>
          </div>
        )}

        {/* One full-height button per spell: big targets, and usable from the keyboard */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
          {windows.map(w => {
            const on = w.start === selectedStart
            return (
              <button
                key={w.start} type="button" aria-pressed={on} aria-label={describe(w)}
                onMouseEnter={() => setHovered(w.start)} onFocus={() => setHovered(w.start)} onBlur={() => setHovered(null)}
                onClick={() => onSelect(on ? null : w.start)}
                style={{ flex: 1, minWidth: 0, padding: 0, border: 'none', cursor: 'pointer', background: on ? 'rgba(17,17,17,0.09)' : w.start === hovered ? 'rgba(17,17,17,0.04)' : 'transparent' }}
              />
            )
          })}
        </div>
      </div>

      <div aria-hidden style={{ display: 'flex', borderTop: '1px solid #E5E7EB', marginTop: 4, paddingTop: 4 }}>
        {windows.map((w, i) => (
          <div key={w.start} style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#6B7280', whiteSpace: 'nowrap' }}>{i % labelEvery === 0 ? `${min(w.start)}′` : ''}</div>
        ))}
      </div>
    </>
  )
}

type Bar = { top: number; height: number; color: string; down?: boolean } | null

function Lane({ windows, height, bar, baseline = 100 }: { windows: TimelineWindow[]; height: number; bar: (w: TimelineWindow) => Bar; baseline?: number }) {
  return (
    <div aria-hidden style={{ position: 'relative', height, display: 'flex' }}>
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
