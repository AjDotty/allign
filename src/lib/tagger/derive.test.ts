import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derive } from './derive.ts'
import type { TagEvent } from './types.ts'
import { allignTemplate, templateProblems } from './template.ts'
import { buildVeiRows } from './vei.ts'
import { readFileSync } from 'node:fs'

const base = JSON.parse(readFileSync(new URL('../metrica/base-template.json', import.meta.url), 'utf8'))

const ev = (t: number, action: string, team: string, player: string, extra: Partial<TagEvent> = {}): TagEvent => ({
  id: String(t), match_id: 'm', t, clip_start: null, clip_end: null, action, team, player, player_id: null,
  success: true, grade: 0, labels: [], comment: null, x: null, y: null, end_x: null, end_y: null, error_linked: false, ...extra,
})
const goal = { labels: ['VEI Context: Is Goal'] }

test('receiver and assist come from the next touches', () => {
  const d = derive([ev(1, 'Pass', 'A', 'Ann'), ev(3, 'Dribble', 'A', 'Bo'), ev(5, 'Shot', 'A', 'Bo', goal)])
  assert.deepEqual(d.links, [{ from: 'Ann', to: 'Bo', team: 'A', count: 1 }])
  assert.deepEqual(d.assists, [{ player: 'Ann', team: 'A', count: 1 }])
})

test('nothing is credited when the ball goes to an opponent or the gap is long', () => {
  const d = derive([ev(1, 'Pass', 'A', 'Ann'), ev(2, 'Interception', 'B', 'Cy'), ev(3, 'Pass', 'A', 'Ann'), ev(30, 'Shot', 'A', 'Bo', goal)])
  assert.equal(d.passesWithReceiver, 0)
  assert.deepEqual(d.assists, [])
})

test('failed tackles do not switch possession; failed passes end the spell', () => {
  const d = derive([
    ev(1, 'Pass', 'A', 'Ann'), ev(2, 'Tackle', 'B', 'Cy', { success: false }),
    ev(3, 'Pass', 'A', 'Bo', { success: false }), ev(4, 'Pass', 'A', 'Ann'),
  ])
  assert.deepEqual(d.possessions, [{ team: 'A', count: 2 }])
})

test('a recovery counts as defending but is not high value', () => {
  const template = allignTemplate(base)
  assert.deepEqual(templateProblems(template), [])
  const { rows } = buildVeiRows(
    [ev(1, 'Recovery', 'A', 'Ann', { player_id: 'p' }), ev(2, 'Clearances', 'A', 'Ann', { player_id: 'p' })],
    template, { matchId: 'm', organisationId: 'o', lineupIds: new Set(['p']) },
  )
  assert.deepEqual(rows.map(r => [r.event_type, r.is_hv_def, r.difficulty_weight]), [
    ['defensive_action', false, 0.8], ['defensive_action', true, 1.4],
  ])
})
