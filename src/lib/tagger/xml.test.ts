// Sportscode-style XML import (LiveTag / Sportscode / Metrica / Allign export). Run with `npm test`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { convertFile, convertLivetag, convertXml, parseSportscodeXml, teamFromFileName } from './livetag.ts'
import { eventsToSportscodeXml } from './export.ts'
import { templateFromMetrica } from './template.ts'
import type { TagEvent } from './types.ts'

const DL = join(homedir(), 'Downloads')
const BIBS = process.env.BIBS_XML ?? join(DL, 'bibs.xml')
const NONBIBS = process.env.NONBIBS_XML ?? join(DL, 'nonbibs.xml')
const BALA = process.env.LIVETAG_CSV ?? join(DL, 'Bala v1.csv')

const inst = (id: number, code: string, start: number, labels: [string, string][] = [['Event', code]]) =>
  `<instance><ID>${id}</ID><code>${code}</code><start>${start}</start><end>${start + 4}</end>${labels.map(([g, t]) => `<label><group>${g}</group><text>${t}</text></label>`).join('')}</instance>`
const file = (...xs: string[]) => `<file><SORT_INFO><sort_type>sort order</sort_type></SORT_INFO><ALL_INSTANCES>${xs.join('')}</ALL_INSTANCES><ROWS><row><code>Pass</code></row></ROWS></file>`

test('LiveTag XML: the repeated "Event" label is dropped, Error links like the CSV', () => {
  const r = convertXml(file(inst(0, 'Pass', 100.123456), inst(1, 'Error', 102), inst(2, 'Error', 300)))
  assert.equal(r.stats.tags, 3)
  assert.equal(r.events.length, 2)
  const [pass, err] = r.events
  assert.equal(pass.t, 100.12)
  assert.equal(pass.clip_end, 104.12)
  assert.deepEqual(pass.labels, [])
  assert.equal(pass.success, false)
  assert.equal(pass.error_linked, true)
  assert.equal(err._standaloneError, true)
  assert.match(r.warnings[0].message, /^300\.0s: Error with no action/)
})

test('Sportscode / Metrica labels map to team, player, grade, result and grouped labels', () => {
  const r = convertXml(file(inst(1, 'Pass', 10, [
    ['Team', 'Bala 2'], ['VEI Players', '7\nLeroy'], ['VEI Grade', '+1'], ['Actions', 'Successful'],
    ['VEI Pass Sub-Cat', 'Line-Breaking Pass'], ['Labels', 'mine'], ['Comment', 'a &amp; b'], ['Half', '1'],
  ])))
  const e = r.events[0]
  assert.equal(e.team, 'Bala 2')
  assert.equal(e.player, 'Leroy')
  assert.equal(e.grade, 1)
  assert.equal(e.success, true)
  assert.deepEqual(e.labels, ['VEI Pass Sub-Cat: Line-Breaking Pass', 'mine'])
  assert.equal(e.comment, 'a & b')
})

test('round trip: the tagger’s own XML export imports back with the same data', () => {
  const T = templateFromMetrica(JSON.parse(readFileSync(join(process.cwd(), 'src/lib/metrica/base-template.json'), 'utf8')), 'Allign VEI').template
  const ev: TagEvent = {
    id: 'x', match_id: 'm', t: 50, clip_start: 48, clip_end: 52, action: 'Shot', team: 'GMFB FC', player: 'Kyle', player_id: 'p1',
    success: false, grade: -1, labels: ['VEI Shot Sub-Cat: Big Chance', 'VEI Context: Is Goal'], comment: 'x < y', x: null, y: null, end_x: null, end_y: null, error_linked: false,
  }
  const xml = eventsToSportscodeXml([ev], { matchName: 'm', date: null, secondHalfStart: null, template: T, squad: [{ id: 'p1', name: 'Kyle', shirt_number: 1, position_group: 'GK', team: null, inLineup: true }] })
  const back = convertXml(xml).events[0]
  assert.equal(back.action, 'Shot')
  assert.equal(back.team, 'GMFB FC')
  assert.equal(back.player, 'Kyle')
  assert.equal(back.grade, -1)
  assert.equal(back.success, false)
  assert.deepEqual(back.labels, ev.labels)
  assert.equal(back.comment, 'x < y')
  assert.equal(back.clip_start, 48)
})

test('file type and team are picked from the file', () => {
  assert.equal(convertFile('x.xml', file(inst(0, 'Pass', 1))).events.length, 1)
  assert.equal(convertFile('x.csv', 'tag_name,begin\nPass,1\n').events.length, 1)
  assert.equal(teamFromFileName('bibs.xml'), 'Bibs')
  assert.equal(teamFromFileName('nonbibs.xml'), 'Non-bibs')
  assert.equal(teamFromFileName('non_bibs.xml'), 'Non-bibs')
  assert.equal(teamFromFileName('de-zerbi_ball.xml'), 'De Zerbi Ball')
  assert.throws(() => parseSportscodeXml('<file></file>'), /no <instance>/)
})

test('bibs.xml / nonbibs.xml import cleanly', { skip: (!existsSync(BIBS) || !existsSync(NONBIBS)) && 'needs bibs.xml and nonbibs.xml' }, () => {
  const bibs = convertXml(readFileSync(BIBS, 'utf8'))
  const non = convertXml(readFileSync(NONBIBS, 'utf8'))
  assert.equal(bibs.stats.tags, 433)
  assert.equal(non.stats.tags, 477)
  for (const r of [bibs, non]) {
    assert.equal(r.stats.skipped, 0)
    assert.equal(r.events.length + r.stats.errorTagsFolded, r.stats.tags)
    for (const e of r.events) { assert.deepEqual(e.labels, []); assert.equal(Math.round((e.clip_end! - e.clip_start) * 100) / 100, 4) }
  }
})

test('bibs.xml is the Bala v1 match: same counts as the verified CSV import', {
  skip: (!existsSync(BIBS) || !existsSync(BALA)) && 'needs bibs.xml and Bala v1.csv',
}, () => {
  const x = convertXml(readFileSync(BIBS, 'utf8')).stats
  const c = convertLivetag(readFileSync(BALA, 'utf8')).stats
  assert.deepEqual({ ...x, missingTeam: 0 }, { ...c, missingTeam: 0 })
})
