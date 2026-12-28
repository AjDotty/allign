import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipRange, estimateMb, orphanedFiles, planClips, type ClipRow, type ClipTag } from './plan.ts'

const tag = (id: string, t: number, x: Partial<ClipTag> = {}): ClipTag => ({ id, t, clip_start: t - 5, clip_end: t + 3, action: 'Pass', player: 'Kyle', ...x })
const row = (id: string, x: Partial<ClipRow> = {}): ClipRow => ({ id: `r-${id}`, tagger_event_id: id, clip_path: null, clip_start: null, clip_end: null, ...x })
const one = { organisationId: 'org', matchId: 'm', halves: false, secondHalfStart: 1500, open: { 1: true, 2: false } }

test('clip times: the tag’s own, a default, and never before the start or backwards', () => {
  assert.deepEqual(clipRange(tag('a', 100)), { start: 95, end: 103 })
  assert.deepEqual(clipRange(tag('a', 100, { clip_start: null, clip_end: null })), { start: 95, end: 103 })
  assert.deepEqual(clipRange(tag('a', 2, { clip_start: null })), { start: 0, end: 5 })
  assert.deepEqual(clipRange(tag('a', 100, { clip_start: 110, clip_end: 105 })), { start: 95, end: 103 })
})

test('one full-match video: second-half actions keep their match time', () => {
  const { jobs } = planClips([row('a')], [tag('a', 1600)], one)
  assert.equal(jobs[0].half, 1)
  assert.equal(jobs[0].fileStart, 1595)
  assert.equal(jobs[0].path, 'org/m/r-a-159500-160300.mp4')
})

test('one file per half: second-half times restart from the half', () => {
  const both = { ...one, halves: true, open: { 1: true, 2: true } }
  const { jobs } = planClips([row('b'), row('a')], [tag('a', 100), tag('b', 1502)], both)
  assert.deepEqual(jobs.map(j => [j.half, j.fileStart, j.fileEnd]), [[1, 95, 103], [2, 0, 5]])
})

test('a half with no video open is counted, not cut', () => {
  const p = planClips([row('a'), row('b')], [tag('a', 100), tag('b', 1600)], { ...one, halves: true })
  assert.equal(p.jobs.length, 1)
  assert.equal(p.missingVideo, 1)
})

test('carries on: finished clips are skipped, changed times are cut again', () => {
  const done = { clip_path: 'org/m/old.mp4', clip_start: '95.00', clip_end: '103.00' } // numerics can arrive as text
  const p = planClips([row('a', done), row('b', done)], [tag('a', 100), tag('b', 100, { clip_end: 110 })], one)
  assert.equal(p.done, 1)
  assert.deepEqual(p.jobs.map(j => [j.rowId, j.oldPath]), [['r-b', 'org/m/old.mp4']])
})

test('actions whose tag was deleted are ignored; size estimate', () => {
  assert.equal(planClips([row('gone')], [], one).jobs.length, 0)
  assert.equal(estimateMb(planClips([row('a')], [tag('a', 100)], one).jobs), 4) // 8 s ≈ 4 MB
})

test('only old, unused files are cleaned up', () => {
  const now = Date.parse('2026-12-27T12:00:00Z')
  const files = [
    { path: 'used', createdAt: '2026-12-01T00:00:00Z' }, { path: 'old', createdAt: '2026-12-01T00:00:00Z' },
    { path: 'fresh', createdAt: '2026-12-27T11:50:00Z' }, { path: 'unknown', createdAt: null },
  ]
  assert.deepEqual(orphanedFiles(files, new Set(['used']), now), ['old'])
})
