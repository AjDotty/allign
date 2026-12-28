'use client'

import { useState } from 'react'
import type { MatchEventRow } from './PlayerTabs'

// ─── Constants ────────────────────────────────────────────────────────────────

const EVENT_TYPE_META: Record<string, { label: string; color: string }> = {
  pass:             { label: 'Pass',        color: '#3B82F6' },
  shot:             { label: 'Shot',        color: '#EF4444' },
  carry:            { label: 'Carry',       color: '#F59E0B' },
  dribble:          { label: 'Dribble',     color: '#8B5CF6' },
  defensive_action: { label: 'Def. Action', color: '#6B7280' },
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

function flagStyle(bg: string, color: string): React.CSSProperties {
  return {
    fontSize: '10px', fontWeight: 600,
    padding: '2px 5px', borderRadius: '4px',
    background: bg, color,
    whiteSpace: 'nowrap',
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

type SortKey = 'time' | 'type' | 'grade'

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventsTable({ events }: { events: MatchEventRow[] }) {
  const [activeTypes, setActiveTypes] = useState<Set<string>>(
    () => new Set(Object.keys(EVENT_TYPE_META))
  )
  const [sortKey, setSortKey] = useState<SortKey>('time')
  const [sortAsc, setSortAsc] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const presentTypes = [...new Set(events.map(e => e.eventType))].sort()

  function toggleType(type: string) {
    setActiveTypes(prev => {
      const next = new Set(prev)
      if (next.has(type)) next.delete(type)
      else next.add(type)
      return next
    })
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortAsc(a => !a)
    else { setSortKey(key); setSortAsc(true) }
  }

  const filtered = events.filter(e => activeTypes.has(e.eventType))

  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0
    if (sortKey === 'time') {
      const ta = a.timestampSeconds ?? Infinity
      const tb = b.timestampSeconds ?? Infinity
      cmp = ta - tb
    } else if (sortKey === 'type') {
      cmp = a.eventType.localeCompare(b.eventType)
    } else {
      cmp = a.grade - b.grade
    }
    return sortAsc ? cmp : -cmp
  })

  if (events.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '32px 0', color: '#9CA3AF', fontSize: '13px' }}>
        No events for this selection
      </div>
    )
  }

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <span style={{ color: '#D1D5DB', marginLeft: '3px' }}>↕</span>
    return <span style={{ color: '#111111', marginLeft: '3px' }}>{sortAsc ? '↑' : '↓'}</span>
  }

  return (
    <div>
      {/* Filter pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {presentTypes.map(type => {
          const meta = EVENT_TYPE_META[type]
          const active = activeTypes.has(type)
          const color = meta?.color ?? '#111111'
          const count = events.filter(e => e.eventType === type).length
          return (
            <button
              key={type}
              type="button"
              onClick={() => toggleType(type)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '5px',
                padding: '4px 10px', borderRadius: '9999px',
                border: `1.5px solid ${active ? color : '#E5E7EB'}`,
                background: active ? color : '#FFFFFF',
                color: active ? '#FFFFFF' : '#6B7280',
                fontSize: '12px', fontWeight: 500,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.1s',
              }}
            >
              {meta?.label ?? formatType(type)}
              <span style={{ opacity: 0.7, fontWeight: 400 }}>{count}</span>
            </button>
          )
        })}
      </div>

      {/* Table */}
      {sorted.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '24px 0', color: '#9CA3AF', fontSize: '13px' }}>
          All event types hidden — toggle a filter above
        </div>
      ) : (
        <div className="m-scroll" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', overflow: 'hidden' }}>
          {/* Header */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '72px 130px 1fr 64px 120px 44px',
            background: '#F9FAFB',
            borderBottom: '1px solid #E5E7EB',
          }}>
            {([
              { label: 'Time',  col: 'time'  as SortKey },
              { label: 'Type',  col: 'type'  as SortKey },
              { label: 'Detail',col: null },
              { label: 'Grade', col: 'grade' as SortKey },
              { label: 'Flags', col: null },
              { label: '',      col: null },
            ] as const).map(({ label, col }, idx) => (
              <div
                key={idx}
                onClick={col ? () => handleSort(col) : undefined}
                style={{
                  padding: '9px 12px',
                  fontSize: '11px', fontWeight: 600, color: '#9CA3AF',
                  textTransform: 'uppercase', letterSpacing: '0.04em',
                  cursor: col ? 'pointer' : 'default',
                  userSelect: 'none',
                  display: 'flex', alignItems: 'center',
                }}
              >
                {label}
                {col && <SortIcon col={col} />}
              </div>
            ))}
          </div>

          {/* Rows */}
          {sorted.map((ev, i) => {
            const meta = EVENT_TYPE_META[ev.eventType]
            const isExpanded = expandedId === ev.id
            const isLast = i === sorted.length - 1

            return (
              <div
                key={ev.id}
                style={{ borderBottom: isLast && !isExpanded ? 'none' : '1px solid #F3F4F6' }}
              >
                {/* Main row */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '72px 130px 1fr 64px 120px 44px',
                  background: isExpanded ? '#F9FAFB' : '#FFFFFF',
                  alignItems: 'center',
                }}>
                  {/* Time */}
                  <div style={{
                    padding: '10px 12px', fontSize: '12px', color: '#6B7280',
                    fontVariantNumeric: 'tabular-nums',
                  }}>
                    {formatTime(ev.timestampSeconds)}
                  </div>

                  {/* Type pill */}
                  <div style={{ padding: '10px 12px' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 9px', borderRadius: '9999px',
                      fontSize: '11px', fontWeight: 600,
                      background: meta?.color ?? '#111111',
                      color: '#FFFFFF',
                    }}>
                      {meta?.label ?? formatType(ev.eventType)}
                    </span>
                  </div>

                  {/* Detail */}
                  <div style={{
                    padding: '10px 12px', fontSize: '12px', color: '#6B7280',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {ev.eventSubCategory ?? '—'}
                  </div>

                  {/* Grade badge */}
                  <div style={{ padding: '10px 12px' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      width: '28px', height: '28px', borderRadius: '50%',
                      background: gradeColor(ev.grade),
                      fontSize: '11px', fontWeight: 700, color: '#FFFFFF',
                    }}>
                      {gradeLabel(ev.grade)}
                    </span>
                  </div>

                  {/* Flags */}
                  <div style={{ padding: '10px 12px', display: 'flex', gap: '3px', flexWrap: 'wrap', alignItems: 'center' }}>
                    {ev.attackingThird     && <span style={flagStyle('#DBEAFE', '#1D4ED8')}>AT</span>}
                    {ev.isDefensiveThird   && <span style={flagStyle('#F3F4F6', '#374151')}>DT</span>}
                    {ev.isGoal             && <span style={flagStyle('#D1FAE5', '#065F46')}>Goal</span>}
                    {ev.isBigChance        && <span style={flagStyle('#FEF3C7', '#92400E')}>BCH</span>}
                    {ev.isHvDef            && <span style={flagStyle('#F3F4F6', '#374151')}>HV</span>}
                  </div>

                  {/* Play button */}
                  <div style={{ padding: '10px 8px', display: 'flex', justifyContent: 'center' }}>
                    {ev.clipUrl ? (
                      <button
                        type="button"
                        onClick={() => setExpandedId(prev => prev === ev.id ? null : ev.id)}
                        title={isExpanded ? 'Close clip' : 'Play clip'}
                        style={{
                          width: '28px', height: '28px', borderRadius: '50%',
                          background: isExpanded ? '#111111' : '#F3F4F6',
                          border: 'none', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: isExpanded ? '#FFFFFF' : '#6B7280',
                          transition: 'all 0.15s', flexShrink: 0,
                        }}
                      >
                        {isExpanded ? (
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
                            <rect x="1" y="1" width="3" height="8" rx="1" />
                            <rect x="6" y="1" width="3" height="8" rx="1" />
                          </svg>
                        ) : (
                          <svg width="9" height="10" viewBox="0 0 9 10" fill="currentColor">
                            <path d="M1 1l7 4-7 4V1z" />
                          </svg>
                        )}
                      </button>
                    ) : (
                      <div style={{ width: '28px' }} />
                    )}
                  </div>
                </div>

                {/* Inline video */}
                {isExpanded && ev.clipUrl && (
                  <div style={{ background: '#000', borderTop: '1px solid #E5E7EB' }}>
                    <video
                      key={ev.id}
                      src={ev.clipUrl}
                      controls
                      autoPlay
                      style={{ width: '100%', display: 'block', maxHeight: '240px' }}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Row count */}
      <div style={{ marginTop: '8px', fontSize: '11px', color: '#9CA3AF', textAlign: 'right' }}>
        {sorted.length} of {events.length} event{events.length !== 1 ? 's' : ''}
      </div>
    </div>
  )
}
