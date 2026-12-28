import { test } from 'node:test'
import assert from 'node:assert/strict'
import { centreCrop, layOut, planReel, reelBitrate, reelPath, reelSeconds, type ReelClip } from './reel.ts'

const clip = (id: string, clipStart: number, x: Partial<ReelClip> = {}): ReelClip =>
  ({ id, eventType: 'pass', grade: 1, isGoal: false, isBigChance: false, clipStart, clipEnd: clipStart + 8, ...x })
const all = { actions: ['pass', 'shot'], quality: 'all', keyMoments: true }

test('overlapping actions never repeat footage, whatever order they arrive in', () => {
  const p = layOut([clip('c', 100), clip('b', 3), clip('a', 0)])
  assert.deepEqual(p, [{ from: 0, to: 8 }, { from: 8, to: 11 }, { from: 100, to: 108 }])
  assert.equal(reelSeconds(p), 19)
})

test('an action with almost no new footage just makes the one before a little longer', () => {
  assert.deepEqual(layOut([clip('a', 0), clip('b', 1)]), [{ from: 0, to: 9 }])
  assert.deepEqual(layOut([clip('a', 0), clip('b', 1, { clipEnd: 5 })]), [{ from: 0, to: 8 }])
})

test('only what the player asked for goes in', () => {
  const clips = [clip('pass', 0), clip('poor', 50, { grade: -1 }), clip('carry', 100, { eventType: 'carry' }), clip('goal', 200, { eventType: 'shot', isGoal: true })]
  assert.deepEqual(planReel(clips, { actions: ['pass'], quality: 'best', keyMoments: true }).map(p => p.from), [0, 199])
  assert.deepEqual(planReel(clips, { actions: ['pass'], quality: 'best', keyMoments: false }).map(p => p.from), [0])
  assert.deepEqual(planReel(clips, { actions: ['dribble'], quality: 'all', keyMoments: false }), [])
})

test('too much to fit: goals and better actions win, shown in match order', () => {
  const p = planReel([clip('low', 0, { grade: 0 }), clip('good', 50), clip('goal', 100, { eventType: 'shot', isGoal: true, grade: 0 })], all, 22)
  assert.deepEqual(p.map(x => x.from), [49, 99])
})

test('each action starts 1 second earlier and finishes 2 seconds later, never before the video starts', () => {
  assert.deepEqual(planReel([clip('a', 0.5), clip('b', 100)], all), [{ from: 0, to: 10.5 }, { from: 99, to: 110 }])
})

test('even the longest reel fits under the 50 MB upload limit', () => {
  assert.equal(reelBitrate(30), 6_000_000)
  assert.ok((reelBitrate(123) * 123) / 8 <= 42_000_000)
})

test('crop is centred and stays inside the picture', () => {
  assert.deepEqual(centreCrop(1920, 1080, 1080, 1350), { x: 528, y: 0, width: 864, height: 1080 })
})

test('files are stored under the organisation, which is what the storage rules check', () => {
  assert.equal(reelPath('org', 'req', '9:16'), 'org/reels/req/9x16.mp4')
})
