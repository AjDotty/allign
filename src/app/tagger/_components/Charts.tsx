'use client'

import { useState } from 'react'
import Pitch, { sx, sy, type PitchDims } from './Pitch'
import type { TagEvent } from '@/lib/tagger/types'

export type ChartKind = 'pass' | 'shot' | 'heat'

const OK = '#22C55E'
const FAIL = '#EF4444'
const UNMARKED = '#E5E7EB'
const successColor = (s: boolean | null) => (s === true ? OK : s === false ? FAIL : UNMARKED)

export default function Charts({ events, dims, onSelect }: { events: TagEvent[]; dims: PitchDims; onSelect?: (id: string) => void }) {
  const [kind, setKind] = useState<ChartKind>('pass')

  const passes = events.filter(e => /^(pass|cross)$/i.test(e.action) && e.x !== null && e.y !== null)
  const shots = events.filter(e => /^(shot|header)$/i.test(e.action) && e.x !== null && e.y !== null)
  const located = events.filter(e => e.x !== null && e.y !== null)

  const tabs: { k: ChartKind; label: string; n: number }[] = [
    { k: 'pass', label: 'Pass map', n: passes.length },
    { k: 'shot', label: 'Shot map', n: shots.length },
    { k: 'heat', label: 'Heat map', n: located.length },
  ]

  const unplaced = events.length - located.length

  return (
    <div>
      <div style={{ display: 'flex', gap: '16px', borderBottom: '1px solid #E5E7EB', marginBottom: '12px' }}>
        {tabs.map(t => (
          <button
            key={t.k}
            type="button"
            onClick={() => setKind(t.k)}
            style={{
              background: 'none', border: 'none', borderBottom: kind === t.k ? '2px solid #111111' : '2px solid transparent',
              padding: '6px 0', fontSize: '13px', fontWeight: kind === t.k ? 600 : 500,
              color: kind === t.k ? '#111111' : '#6B7280', cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            {t.label} <span style={{ color: '#9CA3AF' }}>{t.n}</span>
          </button>
        ))}
      </div>

      <Pitch dims={dims}>
        {kind === 'pass' && passes.map(e => {
          const c = successColor(e.success)
          const x1 = sx(e.x!, dims), y1 = sy(e.y!, dims)
          return e.end_x !== null && e.end_y !== null ? (
            <line
              key={e.id}
              x1={x1} y1={y1} x2={sx(e.end_x, dims)} y2={sy(e.end_y, dims)}
              stroke={c} strokeWidth={0.35} markerEnd="url(#arrow-head)"
              onClick={ev => { ev.stopPropagation(); onSelect?.(e.id) }}
              style={{ cursor: onSelect ? 'pointer' : 'default' }}
            >
              <title>{label(e)}</title>
            </line>
          ) : (
            <circle key={e.id} cx={x1} cy={y1} r={0.6} fill={c} onClick={ev => { ev.stopPropagation(); onSelect?.(e.id) }}>
              <title>{label(e)} (no end point)</title>
            </circle>
          )
        })}

        {kind === 'shot' && shots.map(e => {
          const c = successColor(e.success)
          const r = 0.8 + Math.max(0, (e.grade ?? 0)) * 0.35
          return (
            <g key={e.id} onClick={ev => { ev.stopPropagation(); onSelect?.(e.id) }} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
              {e.end_x !== null && e.end_y !== null && (
                <line x1={sx(e.x!, dims)} y1={sy(e.y!, dims)} x2={sx(e.end_x, dims)} y2={sy(e.end_y, dims)} stroke={c} strokeWidth={0.2} strokeDasharray="0.6 0.4" opacity={0.8} />
              )}
              <circle cx={sx(e.x!, dims)} cy={sy(e.y!, dims)} r={r} fill={c} fillOpacity={0.85} stroke="#111" strokeWidth={0.12} />
              <title>{label(e)}</title>
            </g>
          )
        })}

        {kind === 'heat' && <Heat events={located} dims={dims} />}
      </Pitch>

      <div style={{ display: 'flex', gap: '14px', marginTop: '8px', fontSize: '12px', color: '#6B7280', flexWrap: 'wrap' }}>
        {kind !== 'heat' ? (
          <>
            <Legend color={OK} text="Successful" />
            <Legend color={FAIL} text="Unsuccessful" />
            <Legend color={UNMARKED} text="Not marked" />
            {kind === 'shot' && <span>Bigger = higher grade</span>}
          </>
        ) : <span>All located events in the current filter</span>}
        {unplaced > 0 && <span style={{ marginLeft: 'auto' }}>{unplaced} event{unplaced === 1 ? '' : 's'} without a position</span>}
      </div>
    </div>
  )
}

function Heat({ events, dims }: { events: TagEvent[]; dims: PitchDims }) {
  const COLS = 12, ROWS = 8
  const grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(0) as number[])
  for (const e of events) {
    const c = Math.min(COLS - 1, Math.floor((e.x! / 100) * COLS))
    const r = Math.min(ROWS - 1, Math.floor((e.y! / 100) * ROWS))
    grid[r][c]++
  }
  const max = Math.max(1, ...grid.flat())
  const cw = dims.length / COLS, rh = dims.width / ROWS
  return (
    <g pointerEvents="none">
      {grid.map((row, r) => row.map((n, c) => n > 0 && (
        <rect
          key={`${r}-${c}`}
          x={c * cw} y={dims.width - (r + 1) * rh} width={cw} height={rh}
          fill="#F97316" fillOpacity={0.12 + 0.68 * (n / max)}
        >
          <title>{n}</title>
        </rect>
      )))}
    </g>
  )
}

function label(e: TagEvent) {
  const s = e.success === true ? '✓' : e.success === false ? '✗' : ''
  return `${e.action} ${s} ${e.player ?? ''} ${e.team ? `(${e.team})` : ''} @ ${e.t.toFixed(2)}s`.replace(/\s+/g, ' ').trim()
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
      <span style={{ width: 10, height: 10, borderRadius: 9999, background: color, border: '1px solid #D1D5DB' }} />
      {text}
    </span>
  )
}
