'use client'

import { ratingColor } from '@/lib/vei/rating'
import { useState } from 'react'
import Link from 'next/link'
import PlayerRadarChart, { type RadarDimension } from './RadarChart'
import VEITrendChart, { type ChartPoint } from './VEITrendChart'
import CompareModal, { type ComparePlayer } from './CompareModal'
import KPICards from './KPICards'
import AttributeStats from './AttributeStats'
import { type Clip } from './ClipsTab'
import PitchMap from './PitchMap'
import EventsTable from './EventsTable'
import { type ViewType } from './ViewSelector'
import YoungPlayerView from './YoungPlayerView'

// ─── Types ────────────────────────────────────────────────────────────────────

export type MatchEventRow = {
  id: string
  matchId: string
  eventType: string
  eventSubCategory: string | null
  grade: number
  completed: boolean | null
  isGoal: boolean | null
  isBigChance: boolean | null
  isHvDef: boolean | null
  attackingThird: boolean | null
  isDefensiveThird: boolean | null
  timestampSeconds: number | null
  clipUrl: string | null
}

export type VeiMatchRow = {
  matchId: string
  opponent: string
  date: string
  ageGroup: string | null
  veiIndex: number | null
  volumeScore: number | null
  efficiencyScore: number | null
  impactScore: number | null
  isValid: boolean | null
  // Attacking rates
  shotvolRate: number | null
  att3Rate: number | null
  dribbleRate: number | null
  goalRate: number | null
  bigchanceRate: number | null
  // Defensive / quality grades
  hvdefRate: number | null
  hvdefGrade: number | null
  passGrade: number | null
  carryGrade: number | null
}

export type EventStat = {
  eventType: string
  attempts: number
  meanGrade: number
  completionRate: number
  goals: number
}

export type PlayerProfile = {
  finisher: number
  creator: number
  progressor: number
  disruptor: number
  security: number
  matchesIncluded: number
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmt1(n: number | null): string {
  if (n === null || n === undefined) return '—'
  return n.toFixed(1)
}

function formatDate(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

function formatDateShort(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short',
  })
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0
  const m = arr.reduce((a, b) => a + b, 0) / arr.length
  return Math.sqrt(arr.reduce((sum, v) => sum + (v - m) ** 2, 0) / arr.length)
}

function metricColor(value: number | null, avg: number | null): string {
  if (value === null || avg === null) return '#6B7280'
  if (value > avg) return '#16a34a'
  if (value < avg) return '#dc2626'
  return '#6B7280'
}

// Radar dimensions that map to the Attacking stats tab
const ATTACKING_DIMS = new Set(['Finisher', 'Creator', 'Progressor'])

const ALL_RADAR_DIMS = ['Finisher', 'Creator', 'Progressor', 'Disruptor', 'Security']

// One-sentence context for the attribute drill-down in player view
function radarSentence(dim: string, profile: PlayerProfile | null, orgAvg: PlayerProfile | null): string {
  if (!profile || !orgAvg) return ''
  const keyMap: Record<string, keyof PlayerProfile> = {
    Finisher: 'finisher', Creator: 'creator', Progressor: 'progressor',
    Disruptor: 'disruptor', Security: 'security',
  }
  const key = keyMap[dim]
  if (!key) return ''
  const diff = (profile[key] as number) - (orgAvg[key] as number)
  if (diff > 10)  return 'One of your strongest attributes — well above the position average.'
  if (diff > 0)   return 'Slightly above the position average — solid ground to build on.'
  if (diff > -10) return 'Close to the position average — focus on the stats below to edge ahead.'
  return 'A development area — below the position average. The stats below show where to concentrate.'
}

// 1-2 dimensions furthest below position average (empty if nothing below avg)
function computeFocusAreas(profile: PlayerProfile | null, orgAvg: PlayerProfile | null): string[] {
  if (!profile || !orgAvg) return []
  const diffs = ALL_RADAR_DIMS.map(name => {
    const key = name.toLowerCase() as keyof PlayerProfile
    return { name, diff: (profile[key] as number) - (orgAvg[key] as number) }
  })
  return diffs.filter(d => d.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 2).map(d => d.name)
}

// Shared card style
const card: React.CSSProperties = {
  border: '1px solid #E5E7EB',
  borderRadius: '10px',
  background: '#FFFFFF',
  marginBottom: '20px',
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PlayerTabs({
  matchRows,
  profile,
  orgAvgProfile,
  avgVei,
  peakVei,
  positionGroupRank,
  positionGroupTotal,
  peers,
  currentPlayer,
  squadAvg,
  matchEvents,
  viewType = 'coach',
  // kept in interface so page.tsx doesn't need changing
  eventStats: _eventStats,
  totalMatches: _totalMatches,
  clips: _clips,
}: {
  matchRows: VeiMatchRow[]
  matchEvents: MatchEventRow[]
  eventStats: EventStat[]
  profile: PlayerProfile | null
  orgAvgProfile: PlayerProfile | null
  totalMatches: number
  avgVei: number | null
  peakVei: number | null
  positionGroupRank: number | null
  positionGroupTotal: number
  peers: ComparePlayer[]
  currentPlayer: ComparePlayer
  clips: Clip[]
  squadAvg: { vei: number | null; volume: number | null; efficiency: number | null; impact: number | null }
  viewType?: ViewType
}) {
  const [showCompare, setShowCompare] = useState(false)
  const [showIncomplete, setShowIncomplete] = useState(false)
  const [selectedRadarDim, setSelectedRadarDim] = useState<string | null>(null)
  const [eventsOpen, setEventsOpen] = useState(false)
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null)
  const [focusOverride, setFocusOverride] = useState<string[] | null>(null)
  const [editingFocus, setEditingFocus] = useState(false)

  function handleRadarClick(dim: string) {
    setSelectedRadarDim(prev => prev === dim ? null : dim)
  }

  // Incomplete filtering (for match table only)
  const visibleMatchRows = showIncomplete ? matchRows : matchRows.filter(r => r.isValid)

  // Radar
  const radarData: RadarDimension[] = [
    { dimension: 'Finisher',   value: profile?.finisher ?? 0,   avg: orgAvgProfile?.finisher ?? 50 },
    { dimension: 'Creator',    value: profile?.creator ?? 0,    avg: orgAvgProfile?.creator ?? 50 },
    { dimension: 'Progressor', value: profile?.progressor ?? 0, avg: orgAvgProfile?.progressor ?? 50 },
    { dimension: 'Disruptor',  value: profile?.disruptor ?? 0,  avg: orgAvgProfile?.disruptor ?? 50 },
    { dimension: 'Security',   value: profile?.security ?? 0,   avg: orgAvgProfile?.security ?? 50 },
  ]

  // Chart data (valid rows only, oldest → newest)
  const validRows = matchRows.filter(r => r.isValid && r.veiIndex !== null)
  const chartData: ChartPoint[] = validRows
    .slice()
    .reverse()
    .map(r => ({
      label: r.opponent,
      vei: r.veiIndex as number,
      opponent: r.opponent,
      date: formatDate(r.date),
    }))

  // Past-matches derived values
  const validVeis = validRows.map(r => r.veiIndex as number)
  const last3Valid = validRows.slice(0, 3)
  const last3Avg = last3Valid.length > 0
    ? last3Valid.reduce((s, r) => s + (r.veiIndex ?? 0), 0) / last3Valid.length
    : null
  const bestMatchRow = validRows.length > 0
    ? validRows.reduce((b, r) => ((r.veiIndex ?? 0) > (b.veiIndex ?? 0) ? r : b), validRows[0])
    : null
  const consistency = validVeis.length >= 2 ? Math.max(0, 10 - stdDev(validVeis)) : null

  let seasonArrow: { sym: string; color: string } | null = null
  if (avgVei !== null && last3Avg !== null && last3Valid.length >= 3) {
    if (last3Avg > avgVei) seasonArrow = { sym: '↑', color: '#16a34a' }
    else if (last3Avg < avgVei) seasonArrow = { sym: '↓', color: '#dc2626' }
  }

  const avgVolume = (() => {
    const vals = validRows.map(r => r.volumeScore).filter((v): v is number => v !== null)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()
  const avgEfficiency = (() => {
    const vals = validRows.map(r => r.efficiencyScore).filter((v): v is number => v !== null)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()
  const avgImpact = (() => {
    const vals = validRows.map(r => r.impactScore).filter((v): v is number => v !== null)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()

  // Match selector options for pitch map (complete matches, newest first)
  const completeMatches = matchRows.filter(r => r.isValid)

  // Events filtered to selected match
  const pitchEvents = matchEvents.filter(e => !selectedMatchId || e.matchId === selectedMatchId)

  // Focus areas for player view
  const computedFocus = computeFocusAreas(profile, orgAvgProfile)
  const activeFocus = focusOverride ?? computedFocus

  // ── Young player view ────────────────────────────────────────────────────
  if (viewType === 'young') {
    return (
      <div style={card}>
        <div style={{ padding: 'var(--card-pad, 24px)' }}>
          <YoungPlayerView
            playerName={currentPlayer.playerName}
            profile={profile}
            matchEvents={matchEvents}
          />
        </div>
      </div>
    )
  }

  return (
    <>
      <style>{`
        .stat-card { transition: box-shadow 0.15s; }
        .stat-card:hover { box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .section-fade { animation: sectionFade 0.18s ease; }
        @keyframes sectionFade {
          from { opacity: 0; transform: translateY(5px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* ── (1) Summary ──────────────────────────────────────────────────────── */}
      <div style={card}>
        <div style={{ padding: 'var(--card-pad, 24px)' }}>
          <div className="m-stack" style={{ display: 'flex', gap: '32px', alignItems: 'flex-start' }}>

            {/* Left: VEI + sub-score sparklines */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <KPICards matchRows={matchRows} columns={2} />
            </div>

            {/* Divider */}
            <div className="m-hide" style={{ width: '1px', background: '#E5E7EB', alignSelf: 'stretch', flexShrink: 0 }} />

            {/* Right: Radar chart */}
            <div style={{ flex: 1, minWidth: 0 }}>
              {profile ? (
                <>
                  <PlayerRadarChart
                    data={radarData}
                    size={260}
                    selectedDimension={selectedRadarDim}
                    onDimensionClick={handleRadarClick}
                  />
                  {/* Legend */}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '20px', marginTop: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <div style={{ width: '16px', height: '2px', background: '#111111', borderRadius: '2px' }} />
                      <span style={{ fontSize: '11px', color: '#6B7280' }}>Player</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <div style={{ width: '16px', height: '2px', background: '#D1D5DB', borderRadius: '2px', borderTop: '2px dashed #D1D5DB' }} />
                      <span style={{ fontSize: '11px', color: '#6B7280' }}>Position avg</span>
                    </div>
                  </div>
                  {!selectedRadarDim && viewType !== 'player' && (
                    <div style={{ textAlign: 'center', fontSize: '11px', color: '#9CA3AF', marginTop: '8px' }}>
                      Click a label to drill into stats
                    </div>
                  )}
                  {viewType === 'player' && (
                    <div style={{ marginTop: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Focus areas
                        </span>
                        {editingFocus ? (
                          <>
                            {ALL_RADAR_DIMS.map(dim => {
                              const active = (focusOverride ?? computedFocus).includes(dim)
                              return (
                                <button
                                  key={dim}
                                  type="button"
                                  onClick={() => {
                                    const cur = focusOverride ?? computedFocus
                                    if (active) setFocusOverride(cur.filter(d => d !== dim))
                                    else if (cur.length < 2) setFocusOverride([...cur, dim])
                                  }}
                                  style={{
                                    padding: '3px 10px', borderRadius: '9999px',
                                    border: `1.5px solid ${active ? '#111111' : '#E5E7EB'}`,
                                    background: active ? '#111111' : '#FFFFFF',
                                    color: active ? '#FFFFFF' : '#6B7280',
                                    fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit',
                                  }}
                                >
                                  {dim}
                                </button>
                              )
                            })}
                            <button type="button" onClick={() => setEditingFocus(false)} style={{ fontSize: '11px', color: '#6B7280', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>Done</button>
                          </>
                        ) : activeFocus.length > 0 ? (
                          <>
                            {activeFocus.map(dim => (
                              <span key={dim} style={{ padding: '3px 10px', borderRadius: '9999px', background: '#111111', color: '#FFFFFF', fontSize: '12px', fontWeight: 500 }}>
                                {dim}
                              </span>
                            ))}
                            <button type="button" onClick={() => setEditingFocus(true)} style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>Edit</button>
                          </>
                        ) : (
                          <>
                            <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 500 }}>Above average in every area — great shape.</span>
                            <button type="button" onClick={() => setEditingFocus(true)} style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>Set focus</button>
                          </>
                        )}
                      </div>
                      <div style={{ textAlign: 'center', fontSize: '11px', color: '#9CA3AF', marginTop: '8px' }}>
                        Tap a label to see your stats
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '260px', color: '#9CA3AF', fontSize: '13px' }}>
                  No profile data yet — compute VEI to generate
                </div>
              )}
            </div>
          </div>

          {/* Attribute stats panel — expands below the 2-col row */}
          {selectedRadarDim && (
            <div className="section-fade" style={{ borderTop: '1px solid #E5E7EB', paddingTop: '20px', marginTop: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: viewType === 'player' ? '8px' : '16px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#111111' }}>{selectedRadarDim}</span>
                <button
                  type="button"
                  onClick={() => setSelectedRadarDim(null)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px', color: '#9CA3AF', lineHeight: 1, padding: '2px 6px', fontFamily: 'inherit' }}
                >
                  ✕
                </button>
              </div>
              {viewType === 'player' && (
                <p style={{ fontSize: '13px', color: '#6B7280', marginBottom: '16px', marginTop: 0, lineHeight: 1.5 }}>
                  {radarSentence(selectedRadarDim, profile, orgAvgProfile)}
                </p>
              )}
              <AttributeStats
                matchRows={matchRows}
                defaultTab={ATTACKING_DIMS.has(selectedRadarDim) ? 'attacking' : 'defensive'}
              />
            </div>
          )}
        </div>
      </div>

      {/* ── (2) Pitch map ─────────────────────────────────────────────────────── */}
      <div style={card}>
        {/* Section header */}
        <div style={{
          padding: '18px 24px', borderBottom: '1px solid #E5E7EB',
          display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#111111' }}>Pitch Map</div>
            <div style={{ fontSize: '12px', color: '#9CA3AF', marginTop: '2px' }}>Event locations by match</div>
          </div>
          <select
            value={selectedMatchId ?? ''}
            onChange={e => setSelectedMatchId(e.target.value || null)}
            style={{
              fontSize: '12px', color: '#111111', fontFamily: 'inherit',
              border: '1px solid #E5E7EB', borderRadius: '8px',
              padding: '6px 10px', background: '#FFFFFF', cursor: 'pointer',
              outline: 'none',
            }}
          >
            <option value="">All matches</option>
            {completeMatches.map(r => (
              <option key={r.matchId} value={r.matchId}>
                vs {r.opponent} · {formatDateShort(r.date)}
              </option>
            ))}
          </select>
        </div>

        {/* Pitch map */}
        <div style={{ padding: 'var(--card-pad, 24px)' }}>
          <PitchMap events={pitchEvents} />
        </div>
      </div>

      {/* ── (3) View all events ───────────────────────────────────────────────── */}
      {viewType === 'coach' && <div style={card}>
        <button
          type="button"
          onClick={() => setEventsOpen(o => !o)}
          style={{
            width: '100%', padding: '18px 24px',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            background: 'transparent', border: 'none', cursor: 'pointer',
            textAlign: 'left', fontFamily: 'inherit',
            borderBottom: eventsOpen ? '1px solid #E5E7EB' : 'none',
          }}
        >
          <span style={{ fontSize: '14px', fontWeight: 700, color: '#111111' }}>View all events</span>
          <span style={{
            fontSize: '20px', color: '#9CA3AF', lineHeight: 1, display: 'inline-block',
            transform: eventsOpen ? 'rotate(45deg)' : 'none',
            transition: 'transform 0.18s ease',
          }}>+</span>
        </button>

        {eventsOpen && (
          <div className="section-fade" style={{ padding: '0 24px 24px' }}>
            <EventsTable events={pitchEvents} />
          </div>
        )}
      </div>}

      {/* ── (4) Past matches ──────────────────────────────────────────────────── */}
      <div style={{ ...card, marginBottom: 0 }}>
        {/* Section header */}
        <div style={{
          padding: '18px 24px', borderBottom: '1px solid #E5E7EB',
          display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div style={{ fontSize: '14px', fontWeight: 700, color: '#111111' }}>Past Matches</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <label style={{
              display: 'flex', alignItems: 'center', gap: '5px',
              cursor: 'pointer', fontSize: '12px', color: '#6B7280',
              fontFamily: 'inherit', userSelect: 'none',
            }}>
              <input
                type="checkbox"
                checked={showIncomplete}
                onChange={e => setShowIncomplete(e.target.checked)}
                style={{ cursor: 'pointer', accentColor: '#111111' }}
              />
              Show incomplete
            </label>
            {peers.length > 0 && viewType === 'coach' && (
              <button
                type="button"
                onClick={() => setShowCompare(true)}
                style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #E5E7EB', background: '#FFFFFF', color: '#111111', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Compare
              </button>
            )}
          </div>
        </div>

        <div style={{ padding: 'var(--card-pad, 24px)' }}>

          {/* Stat cards */}
          <div className="two-col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
            {/* Season VEI */}
            <div className="stat-card" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '4px', marginBottom: '4px' }}>
                <span style={{ fontSize: '24px', fontWeight: 700, color: '#111111', lineHeight: 1 }}>
                  {avgVei !== null ? avgVei.toFixed(1) : '—'}
                </span>
                {seasonArrow && (
                  <span style={{ fontSize: '15px', fontWeight: 700, color: seasonArrow.color, lineHeight: 1 }}>
                    {seasonArrow.sym}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Season VEI</div>
            </div>

            {/* Best Match */}
            <div className="stat-card" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: '#111111', lineHeight: 1, marginBottom: '2px' }}>
                {bestMatchRow ? (bestMatchRow.veiIndex ?? 0).toFixed(1) : '—'}
              </div>
              {bestMatchRow && (
                <div style={{ fontSize: '11px', color: '#6B7280', marginBottom: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {bestMatchRow.opponent}
                </div>
              )}
              <div style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Best Match</div>
            </div>

            {/* Consistency */}
            <div className="stat-card" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: '#111111', lineHeight: 1, marginBottom: '2px' }}>
                {consistency !== null ? consistency.toFixed(1) : '—'}
              </div>
              <div style={{ fontSize: '11px', color: '#6B7280', marginBottom: '2px' }}>out of 10</div>
              <div style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Consistency</div>
            </div>

            {/* Position Rank */}
            <div className="stat-card" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 700, color: '#111111', lineHeight: 1, marginBottom: '2px' }}>
                {positionGroupRank !== null ? ordinal(positionGroupRank) : '—'}
              </div>
              {positionGroupTotal > 0 && (
                <div style={{ fontSize: '11px', color: '#6B7280', marginBottom: '2px' }}>of {positionGroupTotal}</div>
              )}
              <div style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Position Rank</div>
            </div>
          </div>

          {/* VEI trend chart */}
          <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px 24px', marginBottom: '20px' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#111111', marginBottom: '4px' }}>VEI by Match</div>
            <div style={{ fontSize: '12px', color: '#9CA3AF', marginBottom: '16px' }}>Complete matches only · opponent on x-axis</div>
            <VEITrendChart data={chartData} avgVei={avgVei ?? 0} />
          </div>

          {/* Match table */}
          {visibleMatchRows.length > 0 ? (
            <div className="m-scroll" style={{ border: '1px solid #E5E7EB', borderRadius: '10px', overflow: 'hidden' }}>
              {/* Header row */}
              <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr 75px 55px 65px 75px 60px 95px', background: '#F9FAFB', borderBottom: '1px solid #E5E7EB' }}>
                {['Date', 'Opponent', 'Age Grp', 'VEI', 'Volume', 'Efficiency', 'Impact', 'Status'].map(h => (
                  <div key={h} style={{ padding: '9px 12px', fontSize: '11px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</div>
                ))}
              </div>
              {/* Data rows */}
              {visibleMatchRows.map((row, i) => (
                <Link
                  key={row.matchId}
                  href={`/performance/matches/${row.matchId}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '100px 1fr 75px 55px 65px 75px 60px 95px',
                    textDecoration: 'none',
                    borderBottom: i < visibleMatchRows.length - 1 ? '1px solid #F3F4F6' : 'none',
                    opacity: row.isValid ? 1 : 0.5,
                  }}
                >
                  <div style={{ padding: '11px 12px', fontSize: '12px', color: '#6B7280' }}>{formatDate(row.date)}</div>
                  <div style={{ padding: '11px 12px', fontSize: '13px', fontWeight: 500, color: '#111111', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.opponent}</div>
                  <div style={{ padding: '11px 12px', fontSize: '12px', color: '#6B7280' }}>{row.ageGroup ?? '—'}</div>
                  <div style={{ padding: '11px 12px', fontSize: '14px', fontWeight: 700, color: row.veiIndex !== null ? ratingColor(row.veiIndex) : '#111111' }}>{fmt1(row.veiIndex)}</div>
                  <div style={{ padding: '11px 12px', fontSize: '13px', fontWeight: 600, color: metricColor(row.volumeScore, avgVolume) }}>{fmt1(row.volumeScore)}</div>
                  <div style={{ padding: '11px 12px', fontSize: '13px', fontWeight: 600, color: metricColor(row.efficiencyScore, avgEfficiency) }}>{fmt1(row.efficiencyScore)}</div>
                  <div style={{ padding: '11px 12px', fontSize: '13px', fontWeight: 600, color: metricColor(row.impactScore, avgImpact) }}>{fmt1(row.impactScore)}</div>
                  <div style={{ padding: '11px 12px', fontSize: '12px', fontWeight: 600, color: row.isValid ? '#16a34a' : '#d97706' }}>
                    <span title="Complete = enough event data to calculate a reliable VEI score">
                      {row.isValid ? 'Complete' : 'Incomplete'}
                    </span>
                  </div>
                </Link>
              ))}
              {/* Squad Avg row */}
              <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr 75px 55px 65px 75px 60px 95px', background: '#F9FAFB', borderTop: '1px solid #E5E7EB' }}>
                <div style={{ padding: '10px 12px' }} />
                <div style={{ padding: '10px 12px', fontSize: '12px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Squad Avg</div>
                <div style={{ padding: '10px 12px' }} />
                <div style={{ padding: '10px 12px', fontSize: '13px', fontWeight: 600, color: '#6B7280' }}>{fmt1(squadAvg.vei)}</div>
                <div style={{ padding: '10px 12px', fontSize: '13px', fontWeight: 600, color: '#6B7280' }}>{fmt1(squadAvg.volume)}</div>
                <div style={{ padding: '10px 12px', fontSize: '13px', fontWeight: 600, color: '#6B7280' }}>{fmt1(squadAvg.efficiency)}</div>
                <div style={{ padding: '10px 12px', fontSize: '13px', fontWeight: 600, color: '#6B7280' }}>{fmt1(squadAvg.impact)}</div>
                <div style={{ padding: '10px 12px' }} />
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '32px 0', color: '#9CA3AF', fontSize: '13px' }}>
              No complete matches yet
            </div>
          )}
        </div>
      </div>

      {/* Compare modal */}
      {showCompare && peers.length > 0 && (
        <CompareModal
          currentPlayer={currentPlayer}
          peers={peers}
          onClose={() => setShowCompare(false)}
        />
      )}
    </>
  )
}
