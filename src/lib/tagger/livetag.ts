// LiveTag.Pro CSV / Sportscode-style XML → Allign events.
// The CSV path is a port of import_livetag.py; its behaviour must stay identical to the Python
// script (same rounding, label parsing, Error linking and 105 × 68 m conversion). The XML path
// (LiveTag, Sportscode, Metrica, Nacsport, Allign's own export) shares the same rules.
// Self-contained on purpose (no imports) so `node --test` can run it directly.

export const LIVETAG_LENGTH = 105.0 // LiveTag draws every pitch at 105 × 68 m
export const LIVETAG_WIDTH = 68.0
export const ERROR_WINDOW = 4.0 // seconds

const SUCCESS_WORDS: Record<string, boolean> = {
  successful: true, success: true, complete: true, completed: true,
  unsuccessful: false, failed: false, fail: false, incomplete: false,
}

export type ImportedEvent = {
  t: number
  clip_start: number
  clip_end: number | null
  action: string
  team: string | null
  player: string | null
  success: boolean | null
  grade: number | null
  labels: string[]
  comment: string | null
  x: number | null
  y: number | null
  end_x: number | null
  end_y: number | null
  error_linked: boolean
  /** UI-only flags, not stored */
  _row: number
  _file?: string
  _standaloneError?: boolean
  _linkedErrors?: number
}

export type ImportWarning = { row?: number; t?: number; message: string }

export type ImportResult = {
  events: ImportedEvent[]
  warnings: ImportWarning[]
  stats: {
    tags: number            // tags in the file (CSV rows / XML instances)
    events: number          // events after Error linking
    errorsLinked: number    // actions with error_linked = true (Python's "marked failed" count)
    errorTagsFolded: number // Error rows folded into an action
    standaloneErrors: number
    skipped: number         // rows with no time
    missingTeam: number
  }
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** RFC 4180 CSV parser (quoted fields, "" escapes, CRLF/LF, newlines in quotes). */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1) // utf-8-sig
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
  return rows
}

/** Like Python's csv.DictReader: header row → objects; blank lines are skipped. */
export function csvToRecords(text: string): { records: Record<string, string>[]; header: string[] } {
  const rows = parseCsv(text).filter(r => !(r.length === 1 && r[0] === ''))
  const header = rows.shift() ?? []
  const records = rows.map(r => {
    const o: Record<string, string> = {}
    header.forEach((h, i) => { o[h] = r[i] ?? '' })
    return o
  })
  return { records, header }
}

// ─── Helpers (mirroring the Python functions) ────────────────────────────────

/**
 * Python's round(v, 2): correctly rounded on the exact binary value, ties to even.
 * toFixed() is also exact on the binary value but breaks exact ties upwards, so ties
 * (only possible when v is a multiple of 1/8, e.g. 600.125) are handled separately.
 */
export function round2(v: number): number {
  if (Number.isInteger(v * 8) && !Number.isInteger(v * 4)) {
    const scaled = v * 100 // exact: v is a multiple of 1/8
    if (Math.abs(scaled % 1) === 0.5) {
      const lo = Math.floor(scaled)
      return (lo % 2 === 0 ? lo : lo + 1) / 100
    }
  }
  return Number(v.toFixed(2))
}

function num(v: string | undefined): number | null {
  const s = (v ?? '').trim()
  if (!s) return null
  const n = Number(s)
  if (Number.isNaN(n)) throw new Error(`not a number: "${s}"`)
  return n
}

function pos(v: string | undefined, size: number): number | null {
  const n = num(v)
  return n === null ? null : round2(Math.max(0, Math.min(100, (n / size) * 100)))
}

export function parseLabels(raw: string | undefined): { success: boolean | null; grade: number | null; other: string[] } {
  let success: boolean | null = null
  let grade: number | null = null
  const other: string[] = []
  for (const tok of (raw ?? '').split(',').map(t => t.trim()).filter(Boolean)) {
    const low = tok.toLowerCase()
    if (Object.hasOwn(SUCCESS_WORDS, low)) success = SUCCESS_WORDS[low]
    // Python: low.lstrip("+-").isdigit() and -1 <= int(low) <= 2  (int() takes one sign at most)
    else if (/^[+-]?\d+$/.test(low) && Number(low) >= -1 && Number(low) <= 2) {
      grade = Number(low)
    } else other.push(tok)
  }
  return { success, grade, other }
}

const str = (v: string | undefined) => (v ?? '').trim() || null

// ─── Conversion ──────────────────────────────────────────────────────────────

export function convertLivetag(csvText: string, window = ERROR_WINDOW): ImportResult {
  const { records, header } = csvToRecords(csvText)
  const warnings: ImportWarning[] = []
  const required = ['tag_name', 'begin']
  const missing = required.filter(c => !header.includes(c))
  if (missing.length) throw new Error(`Not a LiveTag CSV: missing column(s) ${missing.join(', ')}`)

  let skipped = 0
  const events: ImportedEvent[] = []
  records.forEach((r, idx) => {
    const rowNo = idx + 2 // header is row 1
    const { success, grade, other } = parseLabels(r.labels)
    const begin = num(r.begin)
    const end = num(r.end)
    if (begin === null) {
      warnings.push({ row: rowNo, message: `row ${rowNo}: no time, skipped` })
      skipped++
      return
    }
    events.push({
      t: round2(begin),
      clip_start: round2(begin),
      clip_end: end !== null ? round2(end) : null,
      action: (r.tag_name ?? '').trim(),
      team: str(r.team),
      player: str(r.players),
      success, grade, labels: other,
      comment: str(r.comment),
      x: pos(r.pos_x_meters, LIVETAG_LENGTH),
      y: pos(r.pos_y_meters, LIVETAG_WIDTH),
      end_x: pos(r.pos_target_x_meters, LIVETAG_LENGTH),
      end_y: pos(r.pos_target_y_meters, LIVETAG_WIDTH),
      error_linked: false,
      _row: rowNo,
    })
  })
  return finish(events, records.length, skipped, warnings, window)
}

/** Shared by every format: sort, fold Error tags into the action before them, count. */
function finish(events: ImportedEvent[], tags: number, skipped: number, warnings: ImportWarning[], window: number): ImportResult {
  // Stable sort by t, like Python's sorted().
  events.sort((a, b) => a.t - b.t)

  // Link stand-alone "Error" tags to the action just before them.
  const keep: ImportedEvent[] = []
  let folded = 0
  for (const e of events) {
    if (e.action.toLowerCase() === 'error') {
      let prev: ImportedEvent | undefined
      for (let i = keep.length - 1; i >= 0; i--) {
        const p = keep[i]
        if (p.action.toLowerCase() !== 'error' && e.t - p.t >= 0 && e.t - p.t <= window) { prev = p; break }
      }
      if (prev) {
        if (prev.success === null) prev.success = false
        prev.error_linked = true
        prev._linkedErrors = (prev._linkedErrors ?? 0) + 1
        folded++
        continue // folded into the action
      }
      e._standaloneError = true
      warnings.push({ t: e.t, message: `${fmtPy(e.t)}s: Error with no action in the ${fmtPy(window)}s before it, kept as its own event` })
    }
    keep.push(e)
  }

  const missingTeam = keep.filter(e => !e.team).length
  return {
    events: keep,
    warnings,
    stats: {
      tags,
      events: keep.length,
      errorsLinked: keep.filter(e => e.error_linked).length,
      errorTagsFolded: folded,
      standaloneErrors: keep.filter(e => e._standaloneError).length,
      skipped,
      missingTeam,
    },
  }
}

/** Format a float the way Python's str() does for these values (702.9 → "702.9", 4 → "4.0"). */
function fmtPy(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(v)
}

/** Strip UI-only fields before sending to Supabase. */
export function toDbRow(e: ImportedEvent) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _row, _file, _standaloneError, _linkedErrors, ...row } = e
  return row
}

// ─── Sportscode-style XML ────────────────────────────────────────────────────
// <file><ALL_INSTANCES><instance><ID/><start/><end/><code/><label><group/><text/></label>…
// LiveTag's XML export only has an "Event" label repeating the code; Sportscode / Metrica /
// Allign exports carry Team, players, grades, results and grouped labels too.

export type XmlInstance = { id: string; code: string; start: number | null; end: number | null; labels: { group: string; text: string }[] }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
function xmlText(s: string | undefined): string {
  if (s === undefined) return ''
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(s)
  if (cdata) return cdata[1]
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()])
}
const child = (block: string, tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block)?.[1]

export function parseSportscodeXml(text: string): XmlInstance[] {
  if (!/<instance>/i.test(text)) throw new Error('Not a Sportscode / LiveTag XML: no <instance> elements found.')
  return [...text.matchAll(/<instance>([\s\S]*?)<\/instance>/g)].map(m => {
    const b = m[1]
    const n = (v: string | undefined) => { const s = xmlText(v).trim(); return s === '' || Number.isNaN(Number(s)) ? null : Number(s) }
    return {
      id: xmlText(child(b, 'ID')).trim(),
      code: xmlText(child(b, 'code')).trim(),
      start: n(child(b, 'start')),
      end: n(child(b, 'end')),
      labels: [...b.matchAll(/<label>([\s\S]*?)<\/label>/g)].map(l => ({ group: xmlText(child(l[1], 'group')).trim(), text: xmlText(child(l[1], 'text')).trim() })),
    }
  })
}

const PLAYER_GROUPS = new Set(['player', 'players', 'vei players'])
const GRADE_GROUPS = new Set(['grade', 'vei grade'])

export function convertXml(xmlTextIn: string, window = ERROR_WINDOW): ImportResult {
  const instances = parseSportscodeXml(xmlTextIn)
  const warnings: ImportWarning[] = []
  const events: ImportedEvent[] = []
  let skipped = 0
  instances.forEach((ins, idx) => {
    const n = idx + 1
    if (ins.start === null) {
      warnings.push({ row: n, message: `instance ${ins.id || n}: no start time, skipped` })
      skipped++
      return
    }
    let team: string | null = null, player: string | null = null, comment: string | null = null
    let success: boolean | null = null, grade: number | null = null
    const labels: string[] = []
    for (const { group, text } of ins.labels) {
      if (!text) continue
      const g = group.toLowerCase()
      if ((g === '' || g === 'event' || g === 'code') && text.toLowerCase() === ins.code.toLowerCase()) continue // LiveTag repeats the code
      if (g === 'team') { team = text; continue }
      if (PLAYER_GROUPS.has(g)) { player = text.includes('\n') ? text.split('\n').slice(1).join(' ').trim() : text; continue } // "7\nLeroy" → Leroy
      if (g === 'comment') { comment = text; continue }
      if (g === 'half') continue
      const p = parseLabels(text.replace(/,/g, ' '))
      if (p.success !== null && p.other.length === 0) { success = p.success; continue }
      if (p.grade !== null && p.other.length === 0 && (GRADE_GROUPS.has(g) || g === '' || g === 'labels')) { grade = p.grade; continue }
      labels.push(group && g !== 'labels' && g !== 'event' ? `${group}: ${text}` : text)
    }
    events.push({
      t: round2(ins.start), clip_start: round2(ins.start), clip_end: ins.end !== null ? round2(ins.end) : null,
      action: ins.code, team, player, success, grade, labels, comment,
      x: null, y: null, end_x: null, end_y: null, error_linked: false, _row: n,
    })
  })
  return finish(events, instances.length, skipped, warnings, window)
}

/** Pick the reader from the file name / content. */
export function convertFile(name: string, text: string, window = ERROR_WINDOW): ImportResult {
  const isXml = /\.xml$/i.test(name) || /^\s*(<\?xml|<file)/i.test(text.replace(/^\uFEFF/, ''))
  return isXml ? convertXml(text, window) : convertLivetag(text, window)
}

/** A sensible team name from a file name: "nonbibs.xml" → "Non-bibs", "bibs.xml" → "Bibs". */
export function teamFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  if (/^non\s?bibs?$/i.test(base)) return 'Non-bibs'
  if (/^bibs?$/i.test(base)) return 'Bibs'
  return base.replace(/\b\w/g, c => c.toUpperCase())
}
