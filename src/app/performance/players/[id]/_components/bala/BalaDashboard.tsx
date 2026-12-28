'use client'

import './bala.css'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { averageOf, ratingColor, ratingWord } from '@/lib/vei/rating'
import { buildTimeline, type TimelineEvent } from '@/lib/vei/timeline'
import PlayerRadarChart from '../RadarChart'
import ReelCard from './ReelCard'
import MatchTimeline from './MatchTimeline'
import EventsAndClips from './EventsAndClips'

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
    key: 'volume', title: 'Volume', summary: 'How much you were involved',
    parts: ['45% – all your actions, with harder ones counting more', '25% – actions in the attacking third', '15% – shots', '15% – dribbles'],
  },
  {
    key: 'efficiency', title: 'Efficiency', summary: 'How well you did each action',
    parts: ['35% – passing', '25% – carrying the ball', '25% – dribbling', '15% – shooting'],
  },
  {
    key: 'impact', title: 'Impact', summary: 'How often you changed the game',
    parts: ['35% – goals', '25% – big chances', '25% – number of key defensive actions', '15% – how good those defensive actions were'],
  },
] as const

const TRAITS = [
  { key: 'finisher', title: 'Finisher', what: 'Being a goal threat', text: 'Goals (40%), big chances (35%) and shot quality (25%).' },
  { key: 'creator', title: 'Creator', what: 'Making things happen', text: 'Pass quality (40%), actions in the attacking third (30%) and big chances (30%).' },
  { key: 'progressor', title: 'Progressor', what: 'Moving the team forward', text: 'Carry quality (35%), dribble quality (35%) and how involved you are (30%).' },
  { key: 'disruptor', title: 'Disruptor', what: 'Stopping the opposition', text: 'Number of key defensive actions (45%), how good they were (35%) and shots taken (20%).' },
  { key: 'security', title: 'Security', what: 'Looking after the ball', text: 'Pass quality (40%), carry quality (30%) and how often you dribble (30%).' },
] as const

const SECTIONS = [['reel', 'Reel'], ['scores', 'Scores'], ['timeline', 'Timeline'], ['actions', 'Actions']] as const

const shortDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export default function BalaDashboard({ player, orgName, matches, events, profile, positionAverage, requests }: {
  player: Player; orgName: string; matches: BalaMatch[]; events: BalaEvent[]
  profile: BalaProfile | null; positionAverage: BalaProfile | null; requests: ReelRequest[]
}) {
  const [matchId, setMatchId] = useState(matches[0]?.id ?? null)
  const [windowStart, setWindowStart] = useState<number | null>(null)

  const index = matches.findIndex(m => m.id === matchId)
  const match = matches[index] ?? null
  const matchEvents = useMemo(() => events.filter(e => e.matchId === matchId), [events, matchId])
  const timeline = useMemo(() => buildTimeline(matchEvents), [matchEvents])
  const selected = timeline.find(w => w.start === windowStart) ?? null
  const average = averageOf(matches.map(m => m.rating))
  const before = matches[index + 1] ?? null // newest first
  const change = match && before ? Math.round((match.rating - before.rating) * 10) / 10 : null

  const who = [player.shirtNumber != null ? `#${player.shirtNumber}` : null, player.position, player.ageGroup, match?.team ?? orgName].filter(Boolean)

  return (
    <div className="bala">
      <header className="bala-hero">
        <div className="bala-inner">
          <div className="bala-hero-top">
            <div>
              <div style={{ fontSize: 14, color: '#D1D5DB', marginBottom: 6 }}>{who.join(' · ')}</div>
              <h1>{player.name}</h1>
              <dl className="bala-facts" style={{ marginTop: 18 }}>
                <div><dt>Matches</dt><dd>{matches.length}</dd></div>
                <div><dt>Goals</dt><dd>{events.filter(e => e.isGoal).length}</dd></div>
                {average !== null && matches.length > 1 && <div><dt>Average rating</dt><dd>{average.toFixed(1)}</dd></div>}
              </dl>
            </div>
            {match && (
              <div className="bala-rating">
                <strong>{match.rating.toFixed(1)}</strong>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 700 }}>
                    <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', background: ratingColor(match.rating) }} />
                    {ratingWord(match.rating)}
                  </div>
                  <div style={{ fontSize: 14, color: '#D1D5DB', marginTop: 4 }}>
                    {change === null ? 'Match rating out of 10'
                      : change === 0 ? 'Same as the match before'
                      : `${change > 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)} on the match before`}
                  </div>
                </div>
              </div>
            )}
          </div>
          {matches.length > 0 && (
            <div className="bala-matches" role="group" aria-label="Choose a match">
              {matches.map(m => (
                <button key={m.id} type="button" aria-pressed={m.id === matchId} onClick={() => { setMatchId(m.id); setWindowStart(null) }}>
                  <b>{m.rating.toFixed(1)}</b>
                  <span style={{ minWidth: 0 }}><span>{m.label}</span><small>{shortDate(m.date)}</small></span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {!match ? (
        <p style={{ textAlign: 'center', color: '#6B7280', fontSize: 15, padding: '64px 24px' }}>Your stats will show here once your first match has been analysed.</p>
      ) : (
        <>
          <SectionNav key={match.id} />
          <div className="bala-inner">
            <section id="reel" className="bala-section" aria-labelledby="h-reel">
              <ReelCard key={match.id} playerId={player.id} match={match} events={matchEvents} requests={requests.filter(r => r.matchId === match.id)} />
            </section>

            <div className="bala-split" id="scores" style={{ scrollMarginTop: 'calc(var(--topbar, 0px) + 48px)' }}>
              <section className="bala-section" aria-labelledby="h-scores">
                <h2 id="h-scores">How you did</h2>
                <p className="bala-sub">Scores out of 100, compared with players in your position in this match. Tap one to see what’s in it.</p>
                {!match.isValid && (
                  <p style={{ fontSize: 14, color: '#92400E', background: '#FFFBEB', borderRadius: 10, padding: 12, margin: '12px 0 0', lineHeight: 1.5 }}>
                    There isn’t enough information for a full score yet, so treat these as a guide.
                  </p>
                )}
                <div className="bala-scores">
                  {SCORES.map(s => {
                    const value = match[s.key]
                    return (
                      <details key={s.key}>
                        <summary>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 16, fontWeight: 700 }}>{s.title}</div>
                              <div style={{ fontSize: 14, color: '#6B7280' }}>{s.summary}</div>
                            </div>
                            <span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{value === null ? '–' : Math.round(value)}</span>
                            <ChevronDown aria-hidden size={18} className="chev" />
                          </div>
                          <div aria-hidden className="bala-track"><div style={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%` }} /></div>
                        </summary>
                        <div className="bala-explain">It’s made up of:<ul>{s.parts.map(p => <li key={p}>{p}</li>)}</ul></div>
                      </details>
                    )
                  })}
                  <details>
                    <summary style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 15, fontWeight: 600 }}>
                      <span style={{ flex: 1 }}>How is my {match.rating.toFixed(1)} rating worked out?</span><ChevronDown aria-hidden size={18} className="chev" />
                    </summary>
                    <div className="bala-explain">
                      Everyone starts at 6.0. Good actions push it up and poor ones pull it down. Each goal adds 0.5 and each big chance adds 0.15. If you only had a few actions, it stays closer to 6.0.
                      <br /><br />6.5+ is good, 7.5+ is strong and 8.5+ is outstanding.
                    </div>
                  </details>
                </div>
              </section>

              <section className="bala-section" aria-labelledby="h-style">
                <PlayingStyle profile={profile} average={positionAverage} />
              </section>
            </div>

            <section id="timeline" className="bala-section" aria-labelledby="h-timeline">
              <MatchTimeline
                key={match.id} windows={timeline} secondHalfStart={match.secondHalfStart}
                selectedStart={windowStart} onSelect={setWindowStart}
                onSeeActions={() => document.getElementById('actions')?.scrollIntoView({ behavior: 'smooth' })}
              />
            </section>

            <section id="actions" className="bala-section" aria-labelledby="h-actions">
              <EventsAndClips key={match.id} events={matchEvents} window={selected} onClearWindow={() => setWindowStart(null)} />
            </section>
          </div>
        </>
      )}
    </div>
  )
}

/** Jump links that stay at the top and mark the part you're looking at. */
function SectionNav() {
  const [current, setCurrent] = useState<string>(SECTIONS[0][0])
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      const passed = SECTIONS.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight * 0.35)
      setCurrent(atEnd ? SECTIONS[SECTIONS.length - 1][0] : passed.at(-1)?.[0] ?? SECTIONS[0][0])
    }
    const onScroll = () => { frame ||= requestAnimationFrame(update) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return (
    <nav className="bala-nav" aria-label="On this page">
      {SECTIONS.map(([id, label]) => (
        <a key={id} href={`#${id}`} aria-current={current === id ? 'true' : undefined}
          onClick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) }}>{label}</a>
      ))}
    </nav>
  )
}

function PlayingStyle({ profile, average }: { profile: BalaProfile | null; average: BalaProfile | null }) {
  const best = profile ? [...TRAITS].sort((a, b) => profile[b.key] - profile[a.key])[0] : null
  const [picked, setPicked] = useState<string | null>(null)
  const trait = TRAITS.find(t => t.title === (picked ?? best?.title)) ?? null

  return (
    <>
      <h2 id="h-style">Your playing style</h2>
      {!profile || !best || !trait ? (
        <p className="bala-sub">This chart appears after your first match with a full score.</p>
      ) : (
        <>
          <p className="bala-sub">Your biggest strength across all your matches is <strong style={{ color: '#111111' }}>{best.what.toLowerCase()}</strong>.</p>
          <PlayerRadarChart
            size={280} fixedScale selectedDimension={trait.title} onDimensionClick={setPicked}
            data={TRAITS.map(t => ({ dimension: t.title, value: profile[t.key], avg: average?.[t.key] ?? 0 }))}
          />
          <div style={{ display: 'flex', justifyContent: 'center', gap: 20, fontSize: 13, color: '#6B7280', marginBottom: 14 }}>
            <span><span aria-hidden style={{ display: 'inline-block', width: 16, borderTop: '2px solid #111111', verticalAlign: 'middle', marginRight: 6 }} />You</span>
            <span><span aria-hidden style={{ display: 'inline-block', width: 16, borderTop: '2px dashed #9CA3AF', verticalAlign: 'middle', marginRight: 6 }} />Average for your position</span>
          </div>
          <div className="bala-traits" role="group" aria-label="Playing style scores">
            {TRAITS.map(t => (
              <button key={t.key} type="button" aria-pressed={t === trait} onClick={() => setPicked(t.title)}>
                <b>{Math.round(profile[t.key])}</b><span>{t.title}</span>
              </button>
            ))}
          </div>
          <div aria-live="polite" style={{ fontSize: 14, color: '#374151', lineHeight: 1.55, marginTop: 12, minHeight: 66 }}>
            <strong style={{ color: '#111111' }}>{trait.title}: {trait.what.toLowerCase()}.</strong>{' '}
            {average && `Your position’s average is ${Math.round(average[trait.key])}. `}Based on: {trait.text.charAt(0).toLowerCase() + trait.text.slice(1)}
          </div>
        </>
      )}
    </>
  )
}
