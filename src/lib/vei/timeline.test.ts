import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchRating } from './rating.ts'
import { buildTimeline, ratingFromEvents, type TimelineEvent } from './timeline.ts'
import { reelEvents } from './highlights.ts'

const ev = (t: number | null, eventType: string, grade: number, extra: Partial<TimelineEvent> = {}): TimelineEvent => ({
  eventType, grade, difficultyWeight: 1, isGoal: false, isBigChance: false, isHvDef: false, timestampSeconds: t, ...extra,
})

const match = [
  ev(10, 'pass', 1), ev(200, 'pass', -1, { difficultyWeight: 1.4 }), ev(310, 'dribble', 2),
  ev(1300, 'defensive_action', 1, { isHvDef: true }), ev(1400, 'shot', 2, { isGoal: true, isBigChance: true }),
]

test('ends on the same rating computeVEI’s stored columns give', () => {
  const mp = 47
  const rate = (n: number) => n / mp * 10
  const stored = matchRating({
    minutes_played: mp, weighted_involvement: rate(5.4), pass_grade: 0, carry_grade: 0, dribble_grade: 2, shot_grade: 2,
    hvdef_grade: 1, dribble_rate: rate(1), shotvol_rate: rate(1), hvdef_rate: rate(1), goal_rate: rate(1), bigchance_rate: rate(1),
  })
  assert.equal(ratingFromEvents(match), stored)
  assert.equal(buildTimeline(match).at(-1)!.rating, stored)
})

test('windows cover the match, quiet ones included', () => {
  const w = buildTimeline(match)
  assert.equal(w.length, 5)
  assert.deepEqual(w.map(x => x.actions), [2, 1, 0, 0, 2])
  assert.equal(w[2].efficiency, null)
  assert.equal(w[2].rating, w[1].rating)
  assert.equal(w[4].impact, 2) // a goal that was also a big chance counts once
})

test('an action exactly on a boundary belongs to the later window; no times, no timeline', () => {
  assert.deepEqual(buildTimeline([ev(300, 'pass', 1)]).map(w => w.actions), [0, 1])
  assert.deepEqual(buildTimeline([ev(null, 'pass', 1)]), [])
})

test('reel filters: action, quality, and goals always in', () => {
  assert.equal(reelEvents(match, { actions: ['pass'], quality: 'best', keyMoments: false }).length, 1)
  assert.equal(reelEvents(match, { actions: ['pass'], quality: 'all', keyMoments: true }).length, 3)
  assert.equal(reelEvents(match, { actions: [], quality: 'all', keyMoments: false }).length, 0)
})
