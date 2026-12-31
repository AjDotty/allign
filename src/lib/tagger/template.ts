// Tagging templates (a "code window" in Sportscode / Metrica terms): the codes you tag with,
// the label groups you describe each tag with, and their keys.
//
// The default is built from Allign's own Metrica template (src/lib/metrica/base-template.json),
// so tagging in Allign and tagging in Metrica produce the same codes and VEI labels.
// Any Metrica code-window export can be turned into a template the same way.
//
// Self-contained (relative imports only) so node:test can run it directly.

import type { Code } from './types.ts'
import { VEI_GROUPS } from '../vei/mapping.ts'

export type LabelGroup = {
  name: string
  labels: string[]
  /** shortcut key → label (only keys that don't clash with codes or tagger keys) */
  keys: Record<string, string>
  /** false = picking a label replaces the group's previous one (a pass has one sub-category) */
  multi: boolean
  /** codes this group applies to; null = every code */
  actions: string[] | null
  /** VEI sub-category group: its label becomes match_events.event_sub_category */
  veiSubCategory?: boolean
}

export type Template = {
  version: 1
  name: string
  codes: Code[]
  groups: LabelGroup[]
  successKey: string
  failKey: string
}

/**
 * Keys the tagger itself uses. Everything else is free for codes and labels.
 * Letters are left for codes (Metrica's convention); playback, grading and team use
 * keys a code never needs.
 */
export const RESERVED_KEYS = new Set([
  ' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', '[', ']', ',', '.',
  'enter', 'escape', 'tab', 'backspace', 'delete',
  '`',                    // switch team
  '-', '0', '1', '2',     // grade −1 / 0 / +1 / +2 (VEI grades)
])

export const GRADE_KEYS: Record<string, number> = { '-': -1, '0': 0, '1': 1, '2': 2 }
export const TEAM_KEY = '`'

/** Groups that become structured fields instead of labels. */
const FIELD_GROUPS = new Set<string>([
  VEI_GROUPS.players, 'Players',   // → player picker (match lineup)
  VEI_GROUPS.grade,                // → grade
  VEI_GROUPS.minutes,              // → match_lineups.minutes_played
  VEI_GROUPS.position,             // → match_lineups.position_group
  'Actions',                       // "Successful" → result
])

/** Which codes each sub-category group belongs to (by the word in the group name). */
const SUBCAT_ACTIONS: [RegExp, string[]][] = [
  [/\bpass\b/i, ['Pass', 'Key Pass', 'Cross', 'Assist']],
  [/\bshot\b/i, ['Shot', 'Shots', 'Header']],
  [/\bdribble\b/i, ['Dribble']],
  [/\bcarry\b/i, ['Carry']],
  [/\bdef\b/i, ['Tackle', 'Tackles', 'Interception', 'Interceptions', 'Clearances', 'Header', 'Press', 'HV Defensive Action']],
]

const END_POINT = /pass|cross|shot|header|carry|dribble|assist|goal|chance/i

export const cleanName = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()

export type TemplateImport = {
  template: Template
  warnings: string[]
  summary: { codes: number; groups: number; labels: number; skippedGroups: string[] }
}

type MetricaItem = {
  name?: string; type?: string; shortcut?: string | null; lead?: number; lag?: number
  lead_enabled?: boolean; lag_enabled?: boolean; color?: string; group?: string; x?: number; y?: number
  ctrlKey?: boolean; shiftKey?: boolean; metaKey?: boolean; altKey?: boolean
}
type MetricaLink = { type?: string; source?: string; target?: string }

/** Turn a Metrica code-window JSON (as exported by Metrica Play, or Allign's template) into a tagger template. */
export function templateFromMetrica(raw: unknown, name?: string): TemplateImport {
  const d = raw as { name?: string; codes?: MetricaItem[]; tags?: MetricaItem[]; links?: MetricaLink[] }
  if (!d || !Array.isArray(d.codes) || !Array.isArray(d.tags)) {
    throw new Error('Not a Metrica code window: expected "codes" and "tags" lists.')
  }
  const warnings: string[] = []
  const used = new Set<string>(RESERVED_KEYS)
  const keyOf = (it: MetricaItem) => {
    const k = (it.shortcut ?? '').toLowerCase()
    if (!k || k.length !== 1 || it.ctrlKey || it.metaKey || it.altKey) return ''
    return k
  }

  // Result keys come from the "Successful" / "Failed" buttons (q / w in the Allign template).
  const findTag = (n: string) => d.tags!.find(t => cleanName(t.name ?? '').toLowerCase() === n)
  let successKey = keyOf(findTag('successful') ?? {}) || 'q'
  let failKey = keyOf(findTag('failed') ?? {}) || 'w'
  if (RESERVED_KEYS.has(successKey)) successKey = 'q'
  if (RESERVED_KEYS.has(failKey) || failKey === successKey) failKey = 'w'
  used.add(successKey); used.add(failKey)

  // Codes, in the panel's reading order (top to bottom, left to right). Same name twice → keep one.
  const byPos = [...d.codes].sort((a, b) => (Math.round((a.y ?? 0) * 20) - Math.round((b.y ?? 0) * 20)) || ((a.x ?? 0) - (b.x ?? 0)))
  const keyed = byPos.filter(c => keyOf(c)).concat(byPos.filter(c => !keyOf(c)))
  const codes: Code[] = []
  const seen = new Set<string>()
  for (const c of keyed) {
    const action = cleanName(c.name ?? '')
    if (!action || seen.has(action.toLowerCase())) continue
    seen.add(action.toLowerCase())
    let key = keyOf(c)
    if (key && used.has(key)) {
      warnings.push(`${action}: key “${key.toUpperCase()}” is taken by the tagger, so it has no key (click the button instead).`)
      key = ''
    }
    if (key) used.add(key)
    codes.push({
      action, key,
      color: /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color!.toLowerCase() : '#6b7280',
      preRoll: c.lead_enabled === false ? 0 : Math.max(0, Number(c.lead ?? 5)),
      postRoll: c.lag_enabled === false ? 0 : Math.max(0, Number(c.lag ?? 3)),
      hasEnd: END_POINT.test(action),
    })
  }
  // Keep the panel order for display, keyed codes first.
  codes.sort((a, b) => Number(!a.key) - Number(!b.key))

  // Label groups.
  const groups = new Map<string, LabelGroup>()
  const skipped = new Set<string>()
  const labelKeys: { group: string; label: string; key: string }[] = []
  for (const t of d.tags) {
    const group = cleanName(t.group ?? '')
    const label = cleanName(t.name ?? '')
    if (!label || /^(successful|failed)$/i.test(label)) continue
    if (!group) { skipped.add('(no group)'); continue }
    if (FIELD_GROUPS.has(group)) { skipped.add(group); continue }
    let g = groups.get(group)
    if (!g) {
      const sub = /sub-?cat/i.test(group)
      const actions = sub ? SUBCAT_ACTIONS.find(([re]) => re.test(group))?.[1] ?? null : null
      g = { name: group, labels: [], keys: {}, multi: group === VEI_GROUPS.context || /highlight/i.test(group), actions, ...(sub ? { veiSubCategory: true } : {}) }
      groups.set(group, g)
    }
    if (!g.labels.includes(label)) g.labels.push(label)
    const k = keyOf(t)
    if (k) labelKeys.push({ group, label, key: k })
  }
  for (const { group, label, key } of labelKeys) {
    if (used.has(key)) { warnings.push(`Label “${label}”: key “${key.toUpperCase()}” is already used, so it has no key.`); continue }
    used.add(key)
    groups.get(group)!.keys[key] = label
  }

  const list = [...groups.values()]
  // VEI groups first: they feed the reports.
  list.sort((a, b) => Number(!a.name.startsWith('VEI')) - Number(!b.name.startsWith('VEI')))

  if ((d.links ?? []).length) warnings.push(`${d.links!.length} Metrica button links (auto-activate / deactivate) aren’t used by the tagger.`)

  const template: Template = { version: 1, name: name ?? cleanName(d.name ?? 'Imported template'), codes, groups: list, successKey, failKey }
  return {
    template,
    warnings,
    summary: { codes: codes.length, groups: list.length, labels: list.reduce((n, g) => n + g.labels.length, 0), skippedGroups: [...skipped] },
  }
}

// ─── Allign's own template ───────────────────────────────────────────────────

/**
 * Metrica's possession-phase codes. In Metrica they run as linked phases (Off Trans → Attack);
 * the tagger tags moments, not phases, and VEI doesn't use them, so Allign's template leaves them out.
 */
export const PHASE_CODES = ['Attack', 'Defense', 'Off Trans', 'Def Trans', 'Set Piece', 'Opp Set Piece']

/** The tagger's default: Allign's Metrica template without the phase codes. */
export function allignTemplate(baseTemplateJson: unknown): Template {
  const t = templateFromMetrica(baseTemplateJson, 'Allign VEI').template
  const phase = new Set(PHASE_CODES.map(c => c.toLowerCase()))
  const codes = t.codes.filter(c => !phase.has(c.action.toLowerCase()))
  // Loose balls get their own button, so they stop being tagged as interceptions.
  const at = codes.findIndex(c => c.action === 'Interception')
  codes.splice(at + 1, 0, { action: 'Recovery', key: 'r', color: '#0d9488', preRoll: 5, postRoll: 3, hasEnd: false })
  return { ...t, codes }
}

// ─── Labels on events ────────────────────────────────────────────────────────
// Grouped labels are stored as "Group: Label" in events.labels, so the same label in two
// groups (e.g. "Cross" as a pass type and as an attack outcome) stays unambiguous, and
// exports can give every group its own column. Labels without a group are stored as-is.

export const SEP = ': '
export const groupedLabel = (group: string, label: string) => `${group}${SEP}${label}`

export function splitLabel(stored: string): { group: string | null; label: string } {
  const i = stored.indexOf(SEP)
  return i > 0 ? { group: stored.slice(0, i), label: stored.slice(i + SEP.length) } : { group: null, label: stored }
}

/** Toggle a label on an event's labels, respecting single-choice groups. */
export function toggleLabel(labels: string[], group: LabelGroup, label: string): string[] {
  const full = groupedLabel(group.name, label)
  if (labels.includes(full)) return labels.filter(l => l !== full)
  const rest = group.multi ? labels : labels.filter(l => splitLabel(l).group !== group.name)
  return [...rest, full]
}

export const labelsIn = (labels: string[], group: string) =>
  labels.map(splitLabel).filter(l => l.group === group).map(l => l.label)

export const groupsFor = (t: Template, action: string) =>
  t.groups.filter(g => !g.actions || g.actions.some(a => a.toLowerCase() === action.toLowerCase()))

/** Problems that stop a template being saved. */
export function templateProblems(t: Template): string[] {
  const seen = new Map<string, string>()
  const out: string[] = []
  const claim = (key: string, what: string) => {
    if (!key) return
    if (RESERVED_KEYS.has(key)) out.push(`${what}: “${key.toUpperCase()}” is a tagger key.`)
    else if (seen.has(key)) out.push(`Key “${key.toUpperCase()}” is used by both ${seen.get(key)} and ${what}.`)
    else seen.set(key, what)
  }
  claim(t.successKey, 'Success'); claim(t.failKey, 'Fail')
  for (const c of t.codes) {
    if (!c.action.trim()) out.push('Every code needs a name.')
    claim(c.key, c.action)
  }
  for (const g of t.groups) for (const [k, l] of Object.entries(g.keys)) claim(k, l)
  const names = t.codes.map(c => c.action.toLowerCase())
  if (new Set(names).size !== names.length) out.push('Two codes have the same name.')
  return [...new Set(out)]
}
