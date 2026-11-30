'use client'

import { useState } from 'react'
import type { MatchEventRow } from './PlayerTabs'

// ─── Constants ────────────────────────────────────────────────────────────────

// Landscape pitch: 105 × 68 (standard metres → SVG units)
// Left = defensive end, Right = attacking end
const PW = 105
const PH = 68

// Zone x-ranges (with 2-unit inset from lines)
const ZONE: Record<string, { xMin: number; xMax: number }> = {
  defensive: { xMin: 2,  xMax: 33 },
  middle:    { xMin: 37, xMax: 68 },
  attacking: { xMin: 72, xMax: 103 },
}

// y-range for all dots (2-unit inset from side lines)
const Y_MIN = 3
const Y_MAX = 65

const EVENT_TYPE_META: Record<string, { label: string; color: string }> = {
  pass:              { label: 'Pass',        color: '#3B82F6' },
  shot:              { label: 'Shot',        color: '#EF4444' },
  carry:             { label: 'Carry',       color: '#F59E0B' },
  dribble:           { label: 'Dribble',     color: '#8B5CF6' },
  defensive_action:  { label: 'Def. Action', color: '#6B7280' },
}
const FALLBACK_COLOR = '#111111'

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Deterministic float 0–1 seeded by string + integer salt */
function seeded(id: string, salt: number): number {
  let h = salt * 2654435769
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 2654435769)
  }
  return ((h >>> 0) / 0xffffffff)
}

function dotPosition(ev: MatchEventRow): { x: number; y: number } {
  const zone = ev.attackingThird
    ? ZONE.attacking
    : ev.isDefensiveThird
      ? ZONE.defensive
      : ZONE.middle

  const x = zone.xMin + seeded(ev.id, 1) * (zone.xMax - zone.xMin)
  const y = Y_MIN     + seeded(ev.id, 2) * (Y_MAX - Y_MIN)
  return { x, y }
}

function formatTime(s: number | null): string {
  if (s === null) return '—'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function formatType(t: string): string {
  return t.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function gradeColor(g: number): string {
  if (g >= 2) return '#3B82F6'
  if (g === 1) return '#22C55E'
  if (g === 0) return '#9CA3AF'
  return '#EF4444'
}

function gradeLabel(g: number): string {
  return g > 0 ? `+${g}` : `${g}`
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function PitchSVG({
  events,
  selectedId,
  onSelect,
}: {
  events: MatchEventRow[]
  selectedId: string | null
  onSelect: (ev: MatchEventRow) => void
}) {
  return (
    <svg
      viewBox={`0 0 ${PW} ${PH}`}
      width="100%"
      style={{ display: 'block', borderRadius: '8px' }}
      aria-label="Football pitch map"
    >
      {/* Background */}
      <rect x="0" y="0" width={PW} height={PH} fill="#166534" rx="4" />
      {/* Subtle pitch stripes */}
      {Array.from({ length: 10 }).map((_, i) => (
        <rect
          key={i}
          x={i * 10.5}
          y="0"
          width="10.5"
          height={PH}
          fill={i % 2 === 0 ? '#15803d' : '#166534'}
        />
      ))}

      {/* Pitch lines */}
      <g stroke="rgba(255,255,255,0.55)" strokeWidth="0.4" fill="none">
        {/* Boundary */}
        <rect x="0.5" y="0.5" width="104" height="67" />
        {/* Centre line */}
        <line x1="52.5" y1="0.5" x2="52.5" y2="67.5" />
        {/* Centre circle */}
        <circle cx="52.5" cy="34" r="9.15" />
        {/* Left penalty area */}
        <rect x="0.5" y="13.84" width="16.5" height="40.32" />
        {/* Right penalty area */}
        <rect x="88" y="13.84" width="16.5" height="40.32" />
        {/* Left 6-yard box */}
        <rect x="0.5" y="24.84" width="5.5" height="18.32" />
        {/* Right 6-yard box */}
        <rect x="99" y="24.84" width="5.5" height="18.32" />
        {/* Left goal */}
        <rect x="-1" y="29.5" width="1.5" height="9" />
        {/* Right goal */}
        <rect x="104.5" y="29.5" width="1.5" height="9" />
        {/* Corner arcs */}
        <path d="M0.5,3 A2.5,2.5 0 0,0 3,0.5" />
        <path d="M102,0.5 A2.5,2.5 0 0,0 104.5,3" />
        <path d="M104.5,65 A2.5,2.5 0 0,0 102,67.5" />
        <path d="M3,67.5 A2.5,2.5 0 0,0 0.5,65" />
      </g>
      {/* Centre + penalty spots */}
      <circle cx="52.5" cy="34"  r="0.6" fill="rgba(255,255,255,0.55)" />
      <circle cx="11"   cy="34"  r="0.5" fill="rgba(255,255,255,0.55)" />
      <circle cx="94"   cy="34"  r="0.5" fill="rgba(255,255,255,0.55)" />

      {/* Zone dividers */}
      <line x1="35" y1="0.5" x2="35" y2="67.5" stroke="rgba(255,255,255,0.2)" strokeWidth="0.3" strokeDasharray="2,2" />
      <line x1="70" y1="0.5" x2="70" y2="67.5" stroke="rgba(255,255,255,0.2)" strokeWidth="0.3" strokeDasharray="2,2" />

      {/* Zone labels */}
      <text x="17.5" y="66.2" textAnchor="middle" fontSize="2.8" fill="rgba(255,255,255,0.35)" fontFamily="Inter, sans-serif" letterSpacing="0.1">DEF</text>
      <text x="52.5" y="66.2" textAnchor="middle" fontSize="2.8" fill="rgba(255,255,255,0.35)" fontFamily="Inter, sans-serif" letterSpacing="0.1">MID</text>
      <text x="87.5" y="66.2" textAnchor="middle" fontSize="2.8" fill="rgba(255,255,255,0.35)" fontFamily="Inter, sans-serif" letterSpacing="0.1">ATT</text>

      {/* Event dots */}
      {events.map(ev => {
        const { x, y } = dotPosition(ev)
        const color = EVENT_TYPE_META[ev.eventType]?.color ?? FALLBACK_COLOR
        const isSelected = selectedId === ev.id
        const hasClip = !!ev.clipUrl

        return (
          <g
            key={ev.id}
            onClick={() => onSelect(ev)}
            style={{ cursor: 'pointer' }}
          >
            {/* Selection ring */}
            {isSelected && (
              <circle cx={x} cy={y} r="4" fill="none" stroke="#FFFFFF" strokeWidth="0.7" />
            )}
            {/* Main dot */}
            <circle
              cx={x}
              cy={y}
              r={isSelected ? 2.8 : 2.2}
              fill={color}
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="0.3"
              opacity={isSelected ? 1 : 0.85}
            />
            {/* Clip indicator dot */}
            {hasClip && (
              <circle cx={x + 2} cy={y - 2} r="0.9" fill="#FFFFFF" opacity="0.9" />
            )}
          </g>
        )
      })}
    </svg>
  )
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PitchMap({ events }: { events: MatchEventRow[] }) {
  const [activeTypes, setActiveTypes] = useState<Set<string>>(
    () => new Set(Object.keys(EVENT_TYPE_META))
  )
  const [selectedEvent, setSelectedEvent] = useState<MatchEventRow | null>(null)

  // Unique event types present in this data
  const presentTypes = [...new Set(events.map(e => e.eventType))].sort()

  function toggleType(type: string) {
    setActiveTypes(prev => {
      const next = new Set(prev)
      if (next.has(type)) next.delete(type)
      else next.add(type)
      return next
    })
  }

  function handleSelect(ev: MatchEventRow) {
    setSelectedEvent(prev => prev?.id === ev.id ? null : ev)
  }

  const filtered = events.filter(e => activeTypes.has(e.eventType))

  // Counts per type
  const countByType = Object.fromEntries(
    presentTypes.map(t => [t, events.filter(e => e.eventType === t).length])
  )

  return (
    <div>
      {/* Filter pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
        {presentTypes.map(type => {
          const meta = EVENT_TYPE_META[type]
          const active = activeTypes.has(type)
          const color = meta?.color ?? FALLBACK_COLOR
          return (
            <button
              key={type}
              type="button"
              onClick={() => toggleType(type)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '5px 11px', borderRadius: '9999px',
                border: `1.5px solid ${active ? color : '#E5E7EB'}`,
                background: active ? color : '#FFFFFF',
                color: active ? '#FFFFFF' : '#6B7280',
                fontSize: '12px', fontWeight: 500,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.1s',
              }}
            >
              {meta?.label ?? formatType(type)}
              <span style={{ opacity: 0.7, fontWeight: 400 }}>
                {countByType[type]}
              </span>
            </button>
          )
        })}

        {presentTypes.length === 0 && (
          <span style={{ fontSize: '12px', color: '#9CA3AF' }}>No events</span>
        )}
      </div>

      {/* Pitch */}
      {filtered.length === 0 && events.length > 0 ? (
        <div style={{
          background: '#166534', borderRadius: '8px', padding: '60px 0',
          textAlign: 'center', color: 'rgba(255,255,255,0.5)', fontSize: '13px',
        }}>
          All event types hidden — toggle a filter above
        </div>
      ) : (
        <PitchSVG events={filtered} selectedId={selectedEvent?.id ?? null} onSelect={handleSelect} />
      )}

      {/* Selected event info / clip */}
      {selectedEvent && (
        <div style={{
          marginTop: '12px', border: '1px solid #E5E7EB', borderRadius: '8px',
          background: '#FFFFFF', overflow: 'hidden',
        }}>
          {/* Event header */}
          <div style={{
            padding: '12px 16px', display: 'flex', alignItems: 'center',
            gap: '10px', borderBottom: selectedEvent.clipUrl ? '1px solid #E5E7EB' : 'none',
          }}>
            {/* Type badge */}
            <span style={{
              padding: '3px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 600,
              background: EVENT_TYPE_META[selectedEvent.eventType]?.color ?? FALLBACK_COLOR,
              color: '#FFFFFF',
            }}>
              {EVENT_TYPE_META[selectedEvent.eventType]?.label ?? formatType(selectedEvent.eventType)}
            </span>
            {selectedEvent.eventSubCategory && (
              <span style={{ fontSize: '12px', color: '#6B7280' }}>{selectedEvent.eventSubCategory}</span>
            )}
            {/* Grade */}
            <span style={{
              marginLeft: 'auto', width: '26px', height: '26px', borderRadius: '50%',
              background: gradeColor(selectedEvent.grade),
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '11px', fontWeight: 700, color: '#FFFFFF', flexShrink: 0,
            }}>
              {gradeLabel(selectedEvent.grade)}
            </span>
            {/* Zone + time */}
            <span style={{ fontSize: '11px', color: '#9CA3AF', flexShrink: 0 }}>
              {selectedEvent.attackingThird ? 'Att. third' : selectedEvent.isDefensiveThird ? 'Def. third' : 'Mid third'}
              {selectedEvent.timestampSeconds !== null && ` · ${formatTime(selectedEvent.timestampSeconds)}`}
            </span>
            {/* Flags */}
            <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
              {selectedEvent.isGoal && <span style={{ fontSize: '10px', fontWeight: 600, padding: '2px 5px', borderRadius: '4px', background: '#D1FAE5', color: '#065F46' }}>Goal</span>}
              {selectedEvent.isBigChance && <span style={{ fontSize: '10px', fontWeight: 600, padding: '2px 5px', borderRadius: '4px', background: '#FEF3C7', color: '#92400E' }}>BCH</span>}
              {selectedEvent.isHvDef && <span style={{ fontSize: '10px', fontWeight: 600, padding: '2px 5px', borderRadius: '4px', background: '#F3F4F6', color: '#374151' }}>HV</span>}
            </div>
            {/* Dismiss */}
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px', color: '#9CA3AF', lineHeight: 1, padding: '2px 4px', fontFamily: 'inherit', flexShrink: 0 }}
            >
              ✕
            </button>
          </div>

          {/* Clip */}
          {selectedEvent.clipUrl ? (
            <video
              key={selectedEvent.id}
              src={selectedEvent.clipUrl}
              controls
              style={{ width: '100%', display: 'block', maxHeight: '220px', background: '#000' }}
            />
          ) : (
            <div style={{ padding: '10px 16px' }}>
              <span style={{ fontSize: '12px', color: '#9CA3AF' }}>No clip available for this event</span>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {events.length === 0 && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: '#9CA3AF', fontSize: '13px' }}>
          No events recorded for this selection
        </div>
      )}

      {/* Zone key */}
      <div style={{ display: 'flex', gap: '16px', marginTop: '10px', justifyContent: 'flex-end' }}>
        <span style={{ fontSize: '11px', color: '#9CA3AF' }}>
          Dot positions are approximate — zone data only, no exact coordinates yet
        </span>
      </div>
    </div>
  )
}
