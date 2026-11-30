// Unit tests for the LiveTag import conversion.  Run with:  npm test
// Uses Node's built-in test runner (Node 22.6+ strips the TypeScript types).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { convertLivetag, parseCsv, parseLabels, round2 } from './livetag.ts'

const HEADER = 'tag_name,begin,end,players,labels,team,comment,pos_x_meters,pos_y_meters,pos_target_x_meters,pos_target_y_meters'
const csv = (...rows: string[]) => [HEADER, ...rows].join('\n') + '\n'

test('rounds float noise in times to 2 dp', () => {
  const { events } = convertLivetag(csv('"Pass",561.3800048828125,565.3800048828125,,,,,,,,'))
  assert.equal(events[0].t, 561.38)
  assert.equal(events[0].clip_start, 561.38)
  assert.equal(events[0].clip_end, 565.38)
})

test('round2 matches Python round(), ties to even on the exact binary value', () => {
  assert.equal(round2(0.125), 0.12)   // Python: 0.12
  assert.equal(round2(0.375), 0.38)   // Python: 0.38
  assert.equal(round2(600.625), 600.62)
  assert.equal(round2(2.675), 2.67)   // binary value is just under .675
  assert.equal(round2(1.005), 1)      // binary value is just under 1.005
  assert.equal(round2(53.0582), 53.06)
})

test('labels: success words, grades -1..2, other labels kept', () => {
  assert.deepEqual(parseLabels('Successful, 1'), { success: true, grade: 1, other: [] })
  assert.deepEqual(parseLabels('Unsuccessful, -1, Long ball'), { success: false, grade: -1, other: ['Long ball'] })
  assert.deepEqual(parseLabels('+2'), { success: null, grade: 2, other: [] })
  assert.deepEqual(parseLabels('3, constructor'), { success: null, grade: null, other: ['3', 'constructor'] })
  assert.deepEqual(parseLabels(''), { success: null, grade: null, other: [] })
})

test('team is not forward-filled', () => {
  const { events, stats } = convertLivetag(csv(
    '"Pass",10,14,"Josh A","",Bala A,,,,,',
    '"Pass",20,24,"Josh A","",,,,,,',
  ))
  assert.equal(events[0].team, 'Bala A')
  assert.equal(events[1].team, null)
  assert.equal(stats.missingTeam, 1)
})

test('positions: 105 x 68 m drawing → 0-100, clamped', () => {
  const { events } = convertLivetag(csv('"Pass",1,5,,,,,52.5,34,110,-3'))
  assert.equal(events[0].x, 50)
  assert.equal(events[0].y, 50)
  assert.equal(events[0].end_x, 100)
  assert.equal(events[0].end_y, 0)
})

test('Error links to the nearest earlier non-Error action within 4 s', () => {
  const { events, stats, warnings } = convertLivetag(csv(
    '"Pass",100,104,,,,,,,,',
    '"Dribble",101,105,,,,,,,,',
    '"Error",105,109,,,,,,,,',          // 4.0 s after the Dribble: linked to the Dribble
    '"Shot",200,204,,"Successful",,,,,,',
    '"Error",202,206,,,,,,,,',          // linked, but the Shot keeps its Successful label
    '"Error",300,304,,,,,,,,',          // nothing in the window: standalone
    '"Pass",310,314,,,,,,,,',
    '"Error",314.01,318,,,,,,,,',       // 4.01 s: outside the window → standalone
  ))
  assert.deepEqual(events.map(e => e.action), ['Pass', 'Dribble', 'Shot', 'Error', 'Pass', 'Error'])
  const dribble = events[1]
  assert.equal(dribble.success, false)
  assert.equal(dribble.error_linked, true)
  assert.equal(events[0].error_linked, false)
  const shot = events[2]
  assert.equal(shot.success, true)       // script behaviour: an existing success label wins
  assert.equal(shot.error_linked, true)
  assert.equal(stats.errorsLinked, 2)
  assert.equal(stats.errorTagsFolded, 2)
  assert.equal(stats.standaloneErrors, 2)
  assert.equal(warnings[0].message, '300.0s: Error with no action in the 4.0s before it, kept as its own event')
})

test('Error does not link to an earlier Error, and rows are sorted by time first', () => {
  const { events, stats } = convertLivetag(csv(
    '"Error",52,56,,,,,,,,',
    '"Pass",50,54,,,,,,,,',
    '"Error",53,57,,,,,,,,',
  ))
  // Sorted: Pass 50, Error 52, Error 53 → both Errors fold into the Pass
  assert.equal(events.length, 1)
  assert.equal(events[0].error_linked, true)
  assert.equal(events[0]._linkedErrors, 2)
  assert.equal(stats.errorsLinked, 1)
  assert.equal(stats.errorTagsFolded, 2)
})

test('rows without a time are skipped with a warning; BOM and CRLF are handled', () => {
  const text = '﻿' + [HEADER, '"Pass",,,,,,,,,,', '"Pass",3,7,,,,"a, ""quoted"" comment",,,,'].join('\r\n') + '\r\n'
  const { events, warnings, stats } = convertLivetag(text)
  assert.equal(stats.tags, 2)
  assert.equal(stats.skipped, 1)
  assert.equal(events.length, 1)
  assert.equal(events[0].comment, 'a, "quoted" comment')
  assert.equal(warnings[0].message, 'row 2: no time, skipped')
})

test('parseCsv handles newlines inside quotes', () => {
  assert.deepEqual(parseCsv('a,"b\nc",d\n1,2,3'), [['a', 'b\nc', 'd'], ['1', '2', '3']])
})

test('rejects a file that is not a LiveTag export', () => {
  assert.throws(() => convertLivetag('foo,bar\n1,2\n'), /Not a LiveTag CSV/)
})

// ─── Real export: same counts and same rows as import_livetag.py ─────────────

const BALA = process.env.LIVETAG_CSV ?? join(homedir(), 'Downloads', 'Bala v1.csv')
const PY = process.env.LIVETAG_PY ?? join(homedir(), 'Downloads', 'import_livetag.py')

test('Bala v1: 433 tags → 367 events, 66 linked, 12 standalone', { skip: !existsSync(BALA) && `no ${BALA}` }, () => {
  const r = convertLivetag(readFileSync(BALA, 'utf8'))
  assert.equal(r.stats.tags, 433)
  assert.equal(r.stats.events, 367)
  assert.equal(r.stats.errorsLinked, 66)
  assert.equal(r.stats.standaloneErrors, 12)
  assert.equal(r.warnings.length, 12)
})

test('row-for-row parity with import_livetag.py', {
  skip: (!existsSync(BALA) || !existsSync(PY)) && 'needs the Bala CSV and import_livetag.py',
}, () => {
  // Run the Python script on a copy in a fresh folder, then compare its _allign.csv output.
  const dir = mkdtempSync(join(tmpdir(), 'livetag-parity-'))
  copyFileSync(PY, join(dir, 'import_livetag.py'))
  const venues = join(PY, '..', 'venues.json')
  copyFileSync(existsSync(venues) ? venues : join(process.cwd(), 'src', 'lib', 'tagger', 'venues.json'), join(dir, 'venues.json'))
  copyFileSync(BALA, join(dir, 'in.csv'))
  const run = spawnSync('python3', ['-I', join(dir, 'import_livetag.py'), join(dir, 'in.csv'), '--venue', 'bobby-moore-9v9'], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)

  const py = parseCsv(readFileSync(join(dir, 'in_allign.csv'), 'utf8')).filter(r => r.length > 1)
  const cols = py.shift()!
  const ours = convertLivetag(readFileSync(BALA, 'utf8')).events
  assert.equal(ours.length, py.length)
  const pyStr = (v: unknown) => v === null ? '' : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v)
  ours.forEach((e, i) => {
    const row = Object.fromEntries(cols.map((c, j) => [c, py[i][j]]))
    for (const c of cols) {
      const v = (e as Record<string, unknown>)[c]
      if (c === 'labels') assert.equal((v as string[]).join('|'), row[c], `row ${i} ${c}`)
      else if (typeof v === 'number') assert.equal(v, Number(row[c]), `row ${i} ${c}`)
      else assert.equal(pyStr(v), row[c], `row ${i} ${c}`)
    }
  })
})
