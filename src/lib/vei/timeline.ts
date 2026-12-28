// How a player's match rating built up during a match, action by action.
//
// Uses the same formula as the headline rating (matchRating), fed with only the actions so
// far, so the line ends on the number shown for the whole match.

import { RATING_NEUTRAL, matchRating } from './rating.ts'

export type TimelineEvent = {
  eventType: string
  grade: number
  difficultyWeight: number
  isGoal: boolean | null
  isBigChance: boolean | null
  isHvDef: boolean | null
  timestampSeconds: number | null
}

export type TimelineWindow = {
  start: number        // seconds, inclusive
  end: number          // seconds, exclusive
  /** Rating from kick-off to the end of this window */
  rating: number
  actions: number
  /** Involvement: actions weighted by difficulty */
  volume: number
  /** Average grade (−1…+2); null when there were no actions */
  efficiency: number | null
  goals: number
  bigChances: number
  hvDef: number
  /** Actions that were a goal, a big chance or a high-value defensive action */
  impact: number
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/** The match rating for a set of actions. */
export function ratingFromEvents(events: TimelineEvent[]): number {
  if (!events.length) return RATING_NEUTRAL
  const grades = (type: string) => mean(events.filter(e => e.eventType === type).map(e => e.grade))
  const hv = events.filter(e => e.isHvDef)
  const count = (type: string) => events.filter(e => e.eventType === type).length
  // Rates are "per 10 minutes", so with 10 minutes a rate is simply a count.
  return matchRating({
    minutes_played: 10,
    weighted_involvement: events.reduce((s, e) => s + e.difficultyWeight, 0),
    pass_grade: grades('pass'),
    carry_grade: grades('carry'),
    dribble_grade: grades('dribble'),
    shot_grade: grades('shot'),
    hvdef_grade: mean(hv.map(e => e.grade)),
    dribble_rate: count('dribble'),
    shotvol_rate: count('shot'),
    hvdef_rate: hv.length,
    goal_rate: events.filter(e => e.isGoal).length,
    bigchance_rate: events.filter(e => e.isBigChance).length,
  })
}

export const inWindow = (t: number | null, w: { start: number; end: number }) =>
  t !== null && t >= w.start && t < w.end

/** Fixed-length windows covering the match. Actions with no time can't be placed and are left out. */
export function buildTimeline(events: TimelineEvent[], windowSeconds = 300): TimelineWindow[] {
  const timed = events.filter(e => e.timestampSeconds !== null)
  if (!timed.length) return []
  const last = Math.max(...timed.map(e => e.timestampSeconds as number))
  const n = Math.floor(last / windowSeconds) + 1

  return Array.from({ length: n }, (_, i) => {
    const start = i * windowSeconds
    const end = start + windowSeconds
    const here = timed.filter(e => inWindow(e.timestampSeconds, { start, end }))
    return {
      start, end,
      rating: ratingFromEvents(timed.filter(e => (e.timestampSeconds as number) < end)),
      actions: here.length,
      volume: here.reduce((s, e) => s + e.difficultyWeight, 0),
      efficiency: here.length ? mean(here.map(e => e.grade)) : null,
      goals: here.filter(e => e.isGoal).length,
      bigChances: here.filter(e => e.isBigChance).length,
      hvDef: here.filter(e => e.isHvDef).length,
      impact: here.filter(e => e.isGoal || e.isBigChance || e.isHvDef).length,
    }
  })
}
