// SofaScore-style match rating. Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { averageRating, matchRating, ratingColor } from './rating.ts'

// A busy player (60 min, ~40 actions) with the same average grade in every kind of action.
const busy = (grade: number, extra: Record<string, number> = {}) => ({
  minutes_played: 60, weighted_involvement: 40 / 6,
  pass_grade: grade, carry_grade: grade, dribble_grade: grade, shot_grade: grade, hvdef_grade: grade,
  dribble_rate: 0.5, shotvol_rate: 0.3, hvdef_rate: 0.2, goal_rate: 0, bigchance_rate: 0, ...extra,
})

test('a neutral game (everything graded 0) is 6.0', () => {
  assert.equal(matchRating(busy(0)), 6)
  assert.equal(matchRating({}), 6) // no data at all
})

test('good grades push it up, bad grades pull it down, within 3–10', () => {
  const r = [-1, -0.5, 0, 0.5, 1, 1.5, 2].map(g => matchRating(busy(g)))
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1], `rating rises with grade: ${r}`)
  assert.ok(r[0] >= 3 && r[0] <= 4, `−1 average ≈ 3.x, got ${r[0]}`)
  assert.ok(r[4] >= 7.5 && r[4] <= 8, `+1 average ≈ 8 (strong), got ${r[4]}`)
  assert.ok(r[5] >= 8.5 && r[5] <= 9, `+1.5 average ≈ 9, got ${r[5]}`)
  assert.ok(r[6] >= 9.5, `+2 average ≈ 10 (outstanding), got ${r[6]}`)
})

test('goals lift the rating and it never passes 10 or drops below 3', () => {
  assert.equal(matchRating(busy(0, { goal_rate: 1 / 6 })), 6.5) // one goal in 60 min
  assert.equal(matchRating(busy(2, { goal_rate: 5 / 6 })), 10)
  assert.equal(matchRating(busy(-1, { weighted_involvement: 100 })), 3)
})

test('a few actions count for less than a full game', () => {
  const few = matchRating({ ...busy(2), weighted_involvement: 0.5 }) // ~3 actions
  assert.ok(few < matchRating(busy(2)) && few > 6, `${few}`)
})

test('kinds of action a player never had do not dilute the average', () => {
  const passerOnly = { minutes_played: 60, weighted_involvement: 40 / 6, pass_grade: 1 }
  assert.equal(matchRating(passerOnly), matchRating(busy(1)))
})

test('season average and colours', () => {
  assert.equal(averageRating([busy(0), busy(1)]), Math.round(((6 + matchRating(busy(1))) / 2) * 10) / 10)
  assert.equal(averageRating([]), null)
  assert.equal(ratingColor(9), '#2563EB')
  assert.equal(ratingColor(4), '#DC2626')
})
