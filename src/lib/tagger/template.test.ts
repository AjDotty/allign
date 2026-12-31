// Tagging template (Metrica code window), VEI rows and exports.
// Run with `npm test`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { PHASE_CODES, RESERVED_KEYS, allignTemplate, groupsFor, splitLabel, templateFromMetrica, templateProblems, toggleLabel, type Template } from './template.ts'
import { buildVeiRows } from './vei.ts'
import { eventsToCoachCsv, eventsToSportscodeXml } from './export.ts'
import { DIFFICULTY_WEIGHTS } from '../vei/mapping.ts'
import type { TagEvent } from './types.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const BASE = JSON.parse(fs.readFileSync(path.join(here, '../metrica/base-template.json'), 'utf8'))
const base = templateFromMetrica(BASE, 'Allign VEI')
const T: Template = allignTemplate(BASE)

function ev(over: Partial<TagEvent>): TagEvent {
  return {
    id: crypto.randomUUID(), match_id: 'm1', t: 100, clip_start: 98, clip_end: 102, action: 'Pass',
    team: 'Allign Sessions', player: null, player_id: null, success: null, grade: null, labels: [], comment: null,
    x: null, y: null, end_x: null, end_y: null, error_linked: false, ...over,
  }
}

// ─── Template from Allign's Metrica template ────────────────────────────────

test('Allign template keeps the Metrica keys for the VEI codes', () => {
  const keys = Object.fromEntries(T.codes.filter(c => c.key).map(c => [c.action, c.key]))
  assert.deepEqual(keys, { Dribble: 'd', Carry: 'c', Shot: 's', Pass: 'p', Tackle: 't', Interception: 'i', Header: 'h', Recovery: 'r' })
  assert.equal(T.successKey, 'q')
  assert.equal(T.failKey, 'w')
  assert.deepEqual(templateProblems(T), [])
  for (const c of T.codes) if (c.key) assert.ok(!RESERVED_KEYS.has(c.key), c.action)
})

test('codes take their clip lengths from Metrica lead / lag', () => {
  const pass = T.codes.find(c => c.action === 'Pass')!
  assert.equal(pass.preRoll, 2)
  assert.equal(pass.postRoll, 2)
  assert.equal(pass.hasEnd, true)
  assert.equal(T.codes.filter(c => c.action === 'Dribble').length, 1, 'duplicate Dribble button kept once')
})

test('VEI groups become structured fields, sub-categories attach to their codes', () => {
  const names = T.groups.map(g => g.name)
  for (const g of ['VEI Players', 'Players', 'VEI Grade', 'VEI Minutes', 'VEI Position']) assert.ok(!names.includes(g), g)
  assert.deepEqual(base.summary.skippedGroups.sort(), ['Players', 'VEI Grade', 'VEI Minutes', 'VEI Players', 'VEI Position'])
  const pass = groupsFor(T, 'Pass').filter(g => g.veiSubCategory).map(g => g.name)
  assert.deepEqual(pass, ['VEI Pass Sub-Cat'])
  assert.ok(groupsFor(T, 'Tackle').some(g => g.name === 'VEI Def Sub-Cat'))
  assert.ok(!groupsFor(T, 'Tackle').some(g => g.name === 'VEI Pass Sub-Cat'))
  assert.ok(groupsFor(T, 'Pass').some(g => g.name === 'VEI Context'), 'context applies to every code')
  // Every VEI sub-category label has a difficulty weight, so nothing silently falls back to 1.0.
  for (const g of T.groups.filter(g => g.veiSubCategory)) for (const l of g.labels) assert.ok(l in DIFFICULTY_WEIGHTS, `${g.name}: ${l}`)
})

test('the Allign template leaves out Metrica phase codes (a plain Metrica import keeps them)', () => {
  const names = new Set(T.codes.map(c => c.action))
  for (const p of PHASE_CODES) assert.ok(!names.has(p), p)
  assert.ok(base.template.codes.some(c => c.action === 'Attack'))
  assert.equal(T.codes.length, base.template.codes.length - PHASE_CODES.length + 1) // plus Recovery
})

test('a Metrica download of the Allign template gives the same tagger template', () => {
  const p = process.env.METRICA_JSON ?? path.join(os.homedir(), 'Downloads/Bala_2_2026-11-30_metrica.json')
  if (!fs.existsSync(p)) return // optional: only on machines with the export
  const t = templateFromMetrica(JSON.parse(fs.readFileSync(p, 'utf8')), 'Allign VEI').template
  assert.deepEqual(t, base.template)
})

test('rejects files that are not a Metrica code window', () => {
  assert.throws(() => templateFromMetrica({ hello: 1 }), /Not a Metrica code window/)
})

test('key clashes are reported', () => {
  const t = structuredClone(T)
  t.codes[0].key = 'p'
  assert.ok(templateProblems(t).some(p => p.includes('“P”')))
  t.codes[0].key = '1'
  assert.ok(templateProblems(t).some(p => p.includes('tagger key')))
})

// ─── Labels ──────────────────────────────────────────────────────────────────

test('single-choice groups replace, multi groups add', () => {
  const sub = T.groups.find(g => g.name === 'VEI Pass Sub-Cat')!
  const ctx = T.groups.find(g => g.name === 'VEI Context')!
  let l = toggleLabel([], sub, 'Safety Pass')
  l = toggleLabel(l, sub, 'Progressive Pass')
  assert.deepEqual(l, ['VEI Pass Sub-Cat: Progressive Pass'])
  l = toggleLabel(l, ctx, 'Attacking Third')
  l = toggleLabel(l, ctx, 'Is Goal')
  assert.equal(l.length, 3)
  l = toggleLabel(l, ctx, 'Is Goal')
  assert.equal(l.length, 2)
  assert.deepEqual(splitLabel('Successful'), { group: null, label: 'Successful' })
})

// ─── VEI rows ────────────────────────────────────────────────────────────────

const ctx = { matchId: 'm1', organisationId: 'o1', lineupIds: new Set(['p1']) }

test('graded squad actions become match_events rows like the Metrica import', () => {
  const pass = ev({ player_id: 'p1', player: 'Kyle', grade: 1, x: 80, success: true, labels: ['VEI Pass Sub-Cat: Progressive Pass'] })
  const { rows } = buildVeiRows([pass], T, ctx)
  assert.equal(rows.length, 1)
  const r = rows[0]
  assert.equal(r.event_type, 'pass')
  assert.equal(r.event_sub_category, 'Progressive Pass')
  assert.equal(r.difficulty_weight, 1.3)
  assert.equal(r.completed, true)
  assert.equal(r.grade, 1)
  assert.equal(r.attacking_third, true, 'x ≥ 66.7 is the attacking third')
  assert.equal(r.is_defensive_third, false)
  assert.equal(r.tagger_event_id, pass.id)
  assert.equal(r.timestamp_seconds, 100)
})

test('no sub-category falls back to the code, like the Metrica import', () => {
  const { rows } = buildVeiRows([ev({ action: 'Header', player_id: 'p1', grade: 0, success: false })], T, ctx)
  assert.equal(rows[0].event_type, 'shot')
  assert.equal(rows[0].event_sub_category, 'Header')
  assert.equal(rows[0].difficulty_weight, 1.0)
  assert.equal(rows[0].completed, false)
})

test('flags come from VEI Context and sub-categories', () => {
  const { rows } = buildVeiRows([
    ev({ action: 'Shot', player_id: 'p1', grade: 2, labels: ['VEI Shot Sub-Cat: Big Chance', 'VEI Context: Is Goal'] }),
    ev({ action: 'Tackle', player_id: 'p1', grade: 1, x: 20, labels: ['VEI Def Sub-Cat: HV Defensive Action'] }),
  ], T, ctx)
  assert.equal(rows[0].is_big_chance, true)
  assert.equal(rows[0].is_goal, true)
  assert.equal(rows[1].event_type, 'defensive_action')
  assert.equal(rows[1].is_hv_def, true)
  assert.equal(rows[1].is_defensive_third, true)
  assert.equal(rows[1].difficulty_weight, 1.4)
})

test('ungraded, playerless and non-VEI tags are skipped and counted', () => {
  const r = buildVeiRows([
    ev({ player_id: 'p1' }),
    ev({ grade: 1 }),
    ev({ action: 'Attack', player_id: 'p1', grade: 1 }),
    ev({ player_id: 'p9', grade: 0 }),
  ], T, ctx)
  assert.equal(r.rows.length, 1)
  assert.deepEqual(r.skipped, { 'not a VEI action': 1, 'no squad player': 1, 'not graded': 1 })
  assert.equal(r.notInLineup, 1)
})

// ─── Exports ────────────────────────────────────────────────────────────────

const exportCtx = {
  matchName: '2026-11-30 vs Bala 2', date: '2026-11-30', secondHalfStart: 1500, template: T,
  squad: [{ id: 'p1', name: 'Kyle', shirt_number: 1, position_group: 'DEF', team: null, inLineup: true }],
}

test('coach CSV: readable columns, a column per label group used', () => {
  const csv = eventsToCoachCsv([
    ev({ t: 261.97, player_id: 'p1', player: 'Kyle', grade: 2, success: true, labels: ['VEI Pass Sub-Cat: Switch', 'mine'] }),
    ev({ t: 1600, action: 'Shot', team: 'Bala, "2"' }),
  ], exportCtx)
  const [head, a, b] = csv.trim().split('\n')
  const cols = head.split(',')
  assert.deepEqual(cols.slice(0, 10), ['match', 'date', 'half', 'time', 'action', 'team', 'player', 'shirt', 'result', 'grade'])
  assert.ok(cols.includes('VEI Pass Sub-Cat'))
  assert.ok(!cols.includes('VEI Shot Sub-Cat'), 'unused groups are left out')
  const row = Object.fromEntries(cols.map((c, i) => [c, a.split(',')[i]]))
  assert.equal(row.half, '1')
  assert.equal(row.time, '4:21')
  assert.equal(row.shirt, '1')
  assert.equal(row.result, 'Success')
  assert.equal(row.grade, '+2')
  assert.equal(row['VEI Pass Sub-Cat'], 'Switch')
  assert.equal(row.other_labels, 'mine')
  assert.ok(b.includes('"Bala, ""2"""'), 'quotes and commas escaped')
  assert.ok(b.startsWith('2026-11-30 vs Bala 2,2026-11-30,2,'))
})

test('Sportscode XML: instances with grouped labels and escaped text', () => {
  const xml = eventsToSportscodeXml([
    ev({ player_id: 'p1', player: 'Kyle', grade: -1, success: false, labels: ['VEI Pass Sub-Cat: Switch'], comment: 'a < b & c' }),
    ev({ action: 'Shot', player: 'Opp 9' }),
  ], exportCtx)
  assert.equal((xml.match(/<instance>/g) ?? []).length, 2)
  assert.ok(xml.includes('<group>VEI Players</group>\n        <text>1\nKyle</text>'))
  assert.ok(xml.includes('<group>VEI Grade</group>\n        <text>-1</text>'))
  assert.ok(xml.includes('<text>Failed</text>'))
  assert.ok(xml.includes('<group>VEI Pass Sub-Cat</group>\n        <text>Switch</text>'))
  assert.ok(xml.includes('<group>Player</group>\n        <text>Opp 9</text>'))
  assert.ok(xml.includes('a &lt; b &amp; c'))
  assert.ok(xml.includes('<start>98</start>') && xml.includes('<end>102</end>'))
  assert.equal((xml.match(/<row>/g) ?? []).length, 2)
})
