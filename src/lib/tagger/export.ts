import { EVENT_COLUMNS, fmtTime, type SquadPlayer, type TagEvent } from './types.ts'
import { splitLabel, type Template } from './template.ts'
import { halfOf } from './filters.ts'

export type ExportContext = {
  matchName: string           // e.g. "Bala 2"
  date: string | null
  secondHalfStart: number | null
  template: Template
  squad: SquadPlayer[]
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = Array.isArray(v) ? v.join('|') : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const gradeText = (g: number | null) => (g === null ? '' : g > 0 ? `+${g}` : String(g))
const resultText = (s: boolean | null) => (s === true ? 'Success' : s === false ? 'Fail' : '')
const clock = (t: number) => fmtTime(t).replace(/\.\d+$/, '')

/**
 * Coach-friendly CSV: one row per event, readable columns first (match, half, time, action,
 * team, player, result, grade), one column per label group, then position, clip and ids.
 * Same shape as event-data exports (Opta / StatsBomb / Wyscout), so it pivots cleanly in Excel.
 */
export function eventsToCoachCsv(events: TagEvent[], ctx: ExportContext): string {
  // Group columns: template order, plus any other groups found on the events.
  const groups = ctx.template.groups.map(g => g.name)
  for (const e of events) for (const l of e.labels) {
    const { group } = splitLabel(l)
    if (group && !groups.includes(group)) groups.push(group)
  }
  const used = groups.filter(g => events.some(e => e.labels.some(l => splitLabel(l).group === g)))
  const shirt = new Map(ctx.squad.map(p => [p.id, p.shirt_number]))

  const header = ['match', 'date', 'half', 'time', 'action', 'team', 'player', 'shirt', 'result', 'grade',
    ...used, 'other_labels', 'comment', 'x', 'y', 'end_x', 'end_y', 'clip_start', 'clip_end', 'video_seconds',
    'error_linked', 'player_id', 'event_id']
  const lines = [header.map(csvCell).join(',')]
  for (const e of events) {
    const split = e.labels.map(splitLabel)
    const byGroup = (g: string) => split.filter(l => l.group === g).map(l => l.label).join('|')
    lines.push([
      ctx.matchName, ctx.date ?? '', ctx.secondHalfStart !== null ? halfOf(e.t, ctx.secondHalfStart) : '',
      clock(e.t), e.action, e.team, e.player, e.player_id ? shirt.get(e.player_id) ?? '' : '',
      resultText(e.success), gradeText(e.grade),
      ...used.map(byGroup),
      split.filter(l => !l.group).map(l => l.label).join('|'), e.comment,
      e.x, e.y, e.end_x, e.end_y, e.clip_start, e.clip_end, e.t,
      e.error_linked ? 'yes' : '', e.player_id, e.id,
    ].map(csvCell).join(','))
  }
  return lines.join('\n') + '\n'
}

/** Raw rows with exactly the `events` table columns (for re-import / backups). */
export function eventsToJson(events: TagEvent[]): string {
  return JSON.stringify(events.map(e => Object.fromEntries(EVENT_COLUMNS.map(c => [c, e[c]]))), null, 2)
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const label = (group: string, text: string) => `      <label>\n        <group>${xmlEsc(group)}</group>\n        <text>${xmlEsc(text)}</text>\n      </label>`
const rgb16 = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  return m ? [1, 2, 3].map(i => parseInt(m[i], 16) * 257) : [32896, 32896, 32896]
}

/**
 * Sportscode-style XML (the interchange format Sportscode, Nacsport, Metrica Play, Hudl and
 * LongoMatch all import). Labels use the Allign Metrica template's groups (players as
 * "VEI Players": "shirt\nname", grades as "VEI Grade"), the same as a Metrica export of that template.
 */
export function eventsToSportscodeXml(events: TagEvent[], ctx: ExportContext): string {
  const shirt = new Map(ctx.squad.map(p => [p.id, p.shirt_number]))
  const out = ['<?xml version="1.0" encoding="utf-8"?>', '<file>', '  <ALL_INSTANCES>']
  events.forEach((e, i) => {
    const start = e.clip_start ?? Math.max(0, e.t - 5)
    const end = e.clip_end ?? e.t + 3
    const labels: string[] = []
    if (e.team) labels.push(label('Team', e.team))
    if (e.player) {
      const n = e.player_id ? shirt.get(e.player_id) : null
      labels.push(label(e.player_id ? 'VEI Players' : 'Player', n != null ? `${n}\n${e.player}` : e.player))
    }
    if (e.grade !== null) labels.push(label('VEI Grade', gradeText(e.grade)))
    if (e.success !== null) labels.push(label('Actions', e.success ? 'Successful' : 'Failed'))
    if (ctx.secondHalfStart !== null) labels.push(label('Half', String(halfOf(e.t, ctx.secondHalfStart))))
    for (const l of e.labels) { const s = splitLabel(l); labels.push(label(s.group ?? 'Labels', s.label)) }
    if (e.comment) labels.push(label('Comment', e.comment))
    out.push('    <instance>', `      <ID>${i + 1}</ID>`, `      <start>${start}</start>`, `      <end>${end}</end>`,
      `      <code>${xmlEsc(e.action)}</code>`, ...labels, '    </instance>')
  })
  out.push('  </ALL_INSTANCES>', '  <ROWS>')
  const codes = [...new Set(events.map(e => e.action))]
  for (const c of codes) {
    const [r, g, b] = rgb16(ctx.template.codes.find(x => x.action === c)?.color ?? '#808080')
    out.push('    <row>', `      <code>${xmlEsc(c)}</code>`, `      <R>${r}</R>`, `      <G>${g}</G>`, `      <B>${b}</B>`, '    </row>')
  }
  out.push('  </ROWS>', '</file>')
  return out.join('\n') + '\n'
}

export function download(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
