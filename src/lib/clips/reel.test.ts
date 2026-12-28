import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropFor, layOut, pickClips, reelSeconds, type ReelClip } from './reel.ts'

const clip = (id: string, clipStart: number, x: Partial<ReelClip> = {}): ReelClip =>
  ({ id, eventType: 'pass', grade: 1, isGoal: false, isBigChance: false, clipUrl: 'u', clipStart, clipEnd: clipStart + 8, ...x })
const all = { actions: ['pass', 'shot'], quality: 'all', keyMoments: true }

test('overlapping actions never repeat footage', () => {
  const p = layOut([clip('a', 0), clip('b', 3), clip('c', 100)])
  assert.deepEqual(p.map(x => [x.clip.id, x.from, x.to]), [['a', 0, 8], ['b', 5, 8], ['c', 0, 8]])
  assert.equal(reelSeconds(p), 19)
})

test('an action with almost no new footage is left out, and comes back if the other is removed', () => {
  assert.deepEqual(layOut([clip('a', 0), clip('b', 1)]).map(x => x.clip.id), ['a'])
  assert.deepEqual(layOut([clip('b', 1)]).map(x => [x.clip.id, x.from]), [['b', 0]])
})

test('the player’s own order is kept', () => {
  assert.deepEqual(layOut([clip('late', 100), clip('b', 3), clip('a', 0)]).map(x => [x.clip.id, x.from]), [['late', 0], ['b', 5], ['a', 0]])
})

test('too many clips: goals and better actions win, shown in match order', () => {
  const r = pickClips([clip('low', 0, { grade: 0 }), clip('good', 50), clip('goal', 100, { eventType: 'shot', isGoal: true, grade: 0 })], all, 16)
  assert.deepEqual(r.clips.map(c => c.id), ['good', 'goal'])
  assert.equal(r.leftOut, 1)
})

test('vertical crop stays inside the picture', () => {
  assert.deepEqual(cropFor(1920, 1080, 1080, 1920, 0.5), { x: 656.25, y: 0, width: 607.5, height: 1080 })
  assert.equal(cropFor(1920, 1080, 1080, 1920, 0).x, 0)
  assert.equal(cropFor(1920, 1080, 1080, 1920, 5).x, 1920 - 607.5)
})
