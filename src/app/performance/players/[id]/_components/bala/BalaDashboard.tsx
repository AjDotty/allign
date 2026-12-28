'use client'

import { useMemo, useState } from 'react'
import { ratingColor } from '@/lib/vei/rating'
import { buildTimeline, type TimelineEvent } from '@/lib/vei/timeline'
import PlayerRadarChart from '../RadarChart'
import HighlightRequest, { ReelDownloads } from './HighlightRequest'
import MatchTimeline from './MatchTimeline'
import EventsAndClips from './EventsAndClips'
import { Explained, card, fmtDate, mutedLabel } from './shared'

export type BalaMatch = {
  id: string; date: string; label: string; team: string | null; secondHalfStart: number | null
  rating: number; volume: number | null; efficiency: number | null; impact: number | null
  isValid: boolean; minutes: number | null
}
export type BalaEvent = TimelineEvent & { id: string; matchId: string; subCategory: string | null; completed: boolean | null; clipUrl: string | null }
export type BalaProfile = { finisher: number; creator: number; progressor: number; disruptor: number; security: number }
export type ReelRequest = { id: string; matchId: string; formats: string[]; createdAt: string
  /** finished videos; empty until the team has made them */
  downloads: { format: string; url: string }[] }
type Player = { id: string; name: string; shirtNumber: number | null; position: string | null; ageGroup: string | null }

// Weights below mirror computeVEI (performance/matches/[id]/grade/actions.ts).
const SCORES = [
  {
    key: 'volume', title: 'Volume', summary: 'How much you were involved.',
    parts: ['45% – all your actions, with harder ones counting more', '25% – actions in the attacking third', '15% – shots', '15% – dribbles'],
  },
  {
    key: 'efficiency', title: 'Efficiency', summary: 'How well you did each action.',
    parts: ['35% – passing', '25% – carrying the ball', '25% – dribbling', '15% – shooting'],
  },
  {
    key: 'impact', title: 'Impact', summary: 'How often you did things that change games.',
    parts: ['35% – goals', '25% – big chances', '25% – number of key defensive actions', '15% – how good those defensive actions were'],
  },
] as const

const RADAR = [
  { key: 'finisher', title: 'Finisher', text: 'Scoring threat: goals (40%), big chances (35%) and shot quality (25%).' },
  { key: 'creator', title: 'Creator', text: 'Making things happen: pass quality (40%), actions in the attacking third (30%) and big chances (30%).' },
  { key: 'progressor', title: 'Progressor', text: 'Moving the team forward: carry quality (35%), dribble quality (35%) and how involved you are (30%).' },
  { key: 'disruptor', title: 'Disruptor', text: 'Stopping the opposition: number of key defensive actions (45%), how good they were (35%) and shots taken (20%).' },
  { key: 'security', title: 'Security', text: 'Looking after the ball: pass quality (40%), carry quality (30%) and how often you dribble (30%).' },
] as const

export default function BalaDashboard({ player, orgName, matches, events, profile, positionAverage, requests }: {
  player: Player; orgName: string; matches: BalaMatch[]; events: BalaEvent[]
  profile: BalaProfile | null; positionAverage: BalaProfile | null; requests: ReelRequest[]
}) {
  const [matchId, setMatchId] = useState(matches[0]?.id ?? null)
  const [windowStart, setWindowStart] = useState<number | null>(null)
  const [reelOpen, setReelOpen] = useState(false)

  const match = matches.find(m => m.id === matchId) ?? null
  const matchEvents = useMemo(() => events.filter(e => e.matchId === matchId), [events, matchId])
  const timeline = useMemo(() => buildTimeline(matchEvents), [matchEvents])
  const selected = timeline.find(w => w.start === windowStart) ?? null

  const matchRequests = requests.filter(r => r.matchId === matchId)
  const goals = events.filter(e => e.isGoal).length

  const bio = [
    { label: 'Team', value: match?.team ?? orgName },
    { label: 'Shirt number', value: player.shirtNumber != null ? String(player.shirtNumber) : '–' },
    { label: 'Position', value: player.position ?? '–' },
    { label: 'Age group', value: player.ageGroup ?? '–' },
    { label: 'Matches', value: String(matches.length) },
    { label: 'Goals', value: String(goals) },
  ]

  return (
    <div className="bala">
      <style>{`
        .bala { background: #FFFFFF; min-height: 100vh; font-family: Inter, sans-serif; padding: 32px; color: #111111; }
        .bala-inner { max-width: 1200px; margin: 0 auto; container-type: inline-size; }
        .bala button:focus-visible, .bala select:focus-visible, .bala a:focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }
        .bala-bio { display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px; }
        .bala-overview { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
        .bala-scores { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
        .bala-events { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; align-items: start; }
        .bala-clip { position: sticky; top: 24px; }
        @container (max-width: 860px) {
          .bala-overview, .bala-events { grid-template-columns: minmax(0, 1fr); }
          .bala-bio { grid-template-columns: repeat(3, 1fr); }
          .bala-clip { position: static; order: -1; }
        }
        @container (max-width: 440px) {
          .bala-scores { grid-template-columns: 1fr; }
          .bala-bio { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 860px) { .bala { padding: 16px; } }
        .bala-help { position: relative; }
        .bala-help::after { content: ''; position: absolute; inset: -10px; } /* finger-sized without looking it */
        @media (max-width: 767px) {
          .bala { padding: 12px 12px calc(24px + env(safe-area-inset-bottom)); --card-pad: 16px; --card-gap: 12px; }
          .bala-overview { gap: 0; }
          .bala-request, .bala-match, .bala-match select, .bala-downloads a { width: 100%; }
          .bala-request, .bala-match select, .bala-downloads a { min-height: 44px; }
          .bala-downloads a { display: flex; align-items: center; justify-content: center; }
          .bala select, .bala textarea { font-size: 16px !important; } /* smaller makes iPhones zoom in */
          .bala-pills button, .bala [role=group] button { min-height: 40px; }
          .bala-clip button { width: 44px; height: 44px; padding: 0 !important; }
          .bala-stats { grid-template-columns: repeat(3, 1fr) !important; padding: 16px !important; }
          /* the page itself scrolls, with the playing clip kept in view above the list */
          .bala-list { max-height: none !important; }
          .bala-clip.has-clip { position: sticky; top: calc(var(--topbar) + 8px); z-index: 2; background: #FFFFFF; box-shadow: 0 0 0 8px #FFFFFF; border-radius: 10px; }
        }
        @media (max-width: 767px) and (max-height: 560px) { .bala-clip.has-clip { position: static; } }
      `}</style>
      <div className="bala-inner">

        {/* ── Bio ── */}
        <section style={card} aria-label="Player information">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, lineHeight: 1.15 }}>{player.name}</h1>
            {match && matchEvents.length > 0 && (
              <button type="button" className="bala-request" onClick={() => setReelOpen(true)} style={{ background: '#111111', color: '#FFFFFF', border: 'none', borderRadius: 8, padding: '10px 18px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                Request highlight reel
              </button>
            )}
          </div>
          <ReelStatus requests={matchRequests} />
          <div className="bala-bio">
            {bio.map(b => (
              <div key={b.label}>
                <div style={mutedLabel}>{b.label}</div>
                <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>{b.value}</div>
              </div>
            ))}
          </div>
        </section>

        {!match ? (
          <div style={{ ...card, textAlign: 'center', color: '#6B7280', fontSize: 14, padding: 48 }}>
            Your stats will show here once your first match has been analysed.
          </div>
        ) : (
          <>
            {/* ── Which match ── */}
            <div className="bala-match" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <label htmlFor="bala-match" style={mutedLabel}>Match</label>
              <select
                id="bala-match" value={match.id}
                onChange={e => { setMatchId(e.target.value); setWindowStart(null) }}
                style={{ fontSize: 14, fontFamily: 'inherit', border: '1px solid #E5E7EB', borderRadius: 8, padding: '8px 10px', background: '#FFFFFF', color: '#111111', maxWidth: '100%' }}
              >
                {matches.map((m, i) => <option key={m.id} value={m.id}>{m.label} · {fmtDate(m.date)}{i === 0 ? ' (last match)' : ''}</option>)}
              </select>
            </div>

            {/* ── VEI breakdown + radar ── */}
            <div className="bala-overview">
              <section style={card} aria-label="VEI breakdown">
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 14px' }}>VEI breakdown</h2>
                {!match.isValid && (
                  <p style={{ fontSize: 13, color: '#92400E', background: '#FFFBEB', borderRadius: 8, padding: 12, margin: '0 0 12px', lineHeight: 1.5 }}>
                    This match doesn’t have enough information for a full VEI score yet, so treat these numbers as a guide.
                  </p>
                )}
                <div className="bala-scores">
                  <div style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: 16 }}>
                    <Explained title="VEI rating" summary="Your overall match rating, from 3 to 10.">
                      Everyone starts at 6.0. Good actions push it up and poor ones pull it down. Each goal adds 0.5 and each big chance adds 0.15. If you only had a few actions, the rating stays closer to 6.0.
                      <br /><br />6.5+ is good, 7.5+ is strong and 8.5+ is outstanding.
                    </Explained>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
                      <span style={{ fontSize: 32, fontWeight: 700, lineHeight: 1 }}>{match.rating.toFixed(1)}</span>
                      <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: ratingColor(match.rating) }} />
                    </div>
                  </div>
                  {SCORES.map(s => {
                    const value = match[s.key]
                    return (
                      <div key={s.key} style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: 16 }}>
                        <Explained title={s.title} summary={s.summary}>
                          Scored from 0 to 100 by comparing you with players in your position in the same match. It’s made up of:
                          <ul style={{ margin: '8px 0 0', paddingLeft: 18, listStyle: 'disc' }}>{s.parts.map(p => <li key={p}>{p}</li>)}</ul>
                        </Explained>
                        <div style={{ marginTop: 12 }}>
                          <span style={{ fontSize: 32, fontWeight: 700, lineHeight: 1 }}>{value === null ? '–' : Math.round(value)}</span>
                          <span style={{ fontSize: 13, color: '#6B7280' }}> / 100</span>
                        </div>
                        <div aria-hidden style={{ height: 6, borderRadius: 3, background: '#F3F4F6', marginTop: 10 }}>
                          <div style={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%`, height: '100%', borderRadius: 3, background: '#111111' }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section style={card} aria-label="Player style">
                <Explained title="Your playing style" summary="What kind of player you are, across all your matches.">
                  Each point is a score out of 100, compared with others in your position. Further out is stronger.
                  <ul style={{ margin: '8px 0 0', paddingLeft: 18, listStyle: 'disc' }}>
                    {RADAR.map(r => <li key={r.key} style={{ marginBottom: 4 }}><strong>{r.title}</strong> – {r.text}</li>)}
                  </ul>
                </Explained>
                {profile ? (
                  <>
                    <PlayerRadarChart
                      size={300} fixedScale
                      data={RADAR.map(r => ({ dimension: r.title, value: profile[r.key], avg: positionAverage?.[r.key] ?? 0 }))}
                    />
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 20, fontSize: 12, color: '#6B7280', marginBottom: 12 }}>
                      <span><span aria-hidden style={{ display: 'inline-block', width: 16, borderTop: '2px solid #111111', verticalAlign: 'middle', marginRight: 6 }} />You</span>
                      <span><span aria-hidden style={{ display: 'inline-block', width: 16, borderTop: '2px dashed #9CA3AF', verticalAlign: 'middle', marginRight: 6 }} />Average for your position</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, textAlign: 'center' }}>
                      {RADAR.map(r => (
                        <div key={r.key}>
                          <div style={{ fontSize: 16, fontWeight: 700 }}>{Math.round(profile[r.key])}</div>
                          <div style={{ fontSize: 11, color: '#6B7280' }}>{r.title}</div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div style={{ padding: '60px 0', textAlign: 'center', color: '#6B7280', fontSize: 13 }}>
                    This chart appears after your first match with a full VEI score.
                  </div>
                )}
              </section>
            </div>

            {/* ── Timeline ── */}
            <section style={card} aria-label="Match timeline">
              <MatchTimeline
                key={match.id} windows={timeline} secondHalfStart={match.secondHalfStart}
                selectedStart={windowStart} onSelect={setWindowStart}
              />
            </section>

            {/* ── Stats, events, clips ── */}
            <section style={card} aria-label="Stats, events and clips">
              <EventsAndClips key={match.id} events={matchEvents} window={selected} onClearWindow={() => setWindowStart(null)} />
            </section>
          </>
        )}
      </div>

      {reelOpen && match && (
        <HighlightRequest
          playerId={player.id} match={match} events={matchEvents}
          previous={matchRequests} onClose={() => setReelOpen(false)}
        />
      )}
    </div>
  )
}

/** Where this match's reels have got to, with the finished ones to download. */
function ReelStatus({ requests }: { requests: ReelRequest[] }) {
  const ready = requests.filter(r => r.downloads.length)
  const waiting = requests.length - ready.length
  if (!requests.length) return null
  return (
    <div style={{ background: '#F9FAFB', borderRadius: 10, padding: 16, marginBottom: 20, fontSize: 14 }}>
      {ready.map(r => (
        <div key={r.id} className="bala-downloads" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 8 }}>
          <span style={{ flex: '1 1 200px' }}><strong>Your highlight reel is ready</strong> <span style={{ color: '#6B7280' }}>asked for {fmtDate(r.createdAt.slice(0, 10))}</span></span>
          <ReelDownloads request={r} />
        </div>
      ))}
      {waiting > 0 && <div style={{ color: '#6B7280' }}>{waiting === 1 ? 'Your highlight reel is being made.' : `${waiting} highlight reels are being made.`} It will appear here to download.</div>}
      {ready.length > 0 && <div style={{ fontSize: 12, color: '#6B7280' }}>Other players may be in your video. Check with a parent or coach before posting it online.</div>}
    </div>
  )
}
