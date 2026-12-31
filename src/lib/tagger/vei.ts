// Tagger events → match_events (the raw VEI layer), producing the same rows the Metrica
// XML + clips import does, so computeVEI treats both routes identically.

import type { TagEvent } from './types.ts'
import type { Template } from './template.ts'
import { splitLabel } from './template.ts'
import { VEI_CONTEXT_FLAGS, VEI_EVENT_TYPES, VEI_GROUPS, difficultyWeight } from '../vei/mapping.ts'

export type MatchEventRow = {
  match_id: string
  organisation_id: string
  player_id: string
  tagger_event_id: string
  event_type: string
  event_sub_category: string
  difficulty_weight: number
  completed: boolean
  grade: number
  timestamp_seconds: number
  clip_url: null
  attacking_third: boolean
  is_defensive_third: boolean
  is_big_chance: boolean
  is_hv_def: boolean
  is_goal: boolean
}

export type VeiSkip = 'not a VEI action' | 'no squad player' | 'not graded'

export type VeiBuild = {
  rows: MatchEventRow[]
  skipped: Record<VeiSkip, number>
  /** sent, but the player isn't in this match's lineup, so computeVEI won't count them */
  notInLineup: number
}

const VEI_CODE = new Map(Object.entries(VEI_EVENT_TYPES).map(([code, type]) => [code.toLowerCase(), { code, type }]))

// Tag templates use plural names for some codes (e.g. “Clearances”).
for (const [plural, code] of [['tackles', 'tackle'], ['interceptions', 'interception'], ['clearances', 'clearance']]) {
  VEI_CODE.set(plural, VEI_CODE.get(code)!)
}

/** Thirds from the pitch position when the coach didn't tag them (x runs own goal → opponent goal). */
const ATT_THIRD = 200 / 3
const DEF_THIRD = 100 / 3

export function buildVeiRows(
  events: TagEvent[],
  template: Template,
  ctx: { matchId: string; organisationId: string; lineupIds: Set<string> },
): VeiBuild {
  const subCatGroups = new Set(template.groups.filter(g => g.veiSubCategory).map(g => g.name))
  const skipped: Record<VeiSkip, number> = { 'not a VEI action': 0, 'no squad player': 0, 'not graded': 0 }
  const rows: MatchEventRow[] = []
  let notInLineup = 0

  for (const e of events) {
    const vei = VEI_CODE.get(e.action.toLowerCase())
    if (!vei) { skipped['not a VEI action']++; continue }
    if (!e.player_id) { skipped['no squad player']++; continue }
    if (e.grade === null) { skipped['not graded']++; continue }
    if (!ctx.lineupIds.has(e.player_id)) notInLineup++

    const labels = e.labels.map(splitLabel)
    // Defensive actions are high value without the tagger saying so. Picking up a loose
    // ball (Recovery) counts as defending, but isn't high value.
    const recovery = vei.code === 'Recovery'
    const defensive = vei.type === 'defensive_action' && !recovery
    const subCategory = labels.find(l => l.group && subCatGroups.has(l.group))?.label
      ?? (defensive ? 'HV Defensive Action' : recovery ? 'Recovery' : '')
    const context = new Set(labels.filter(l => l.group === VEI_GROUPS.context).map(l => l.label))
    const flag = (name: keyof typeof VEI_CONTEXT_FLAGS) => context.has(name)

    rows.push({
      match_id: ctx.matchId,
      organisation_id: ctx.organisationId,
      player_id: e.player_id,
      tagger_event_id: e.id,
      event_type: vei.type,
      event_sub_category: subCategory || vei.code,
      difficulty_weight: difficultyWeight(subCategory, vei.code),
      completed: e.success !== false,
      grade: e.grade,
      timestamp_seconds: e.t,
      clip_url: null,
      attacking_third: flag('Attacking Third') || (e.x !== null && e.x >= ATT_THIRD),
      is_defensive_third: flag('Defensive Third') || (e.x !== null && e.x <= DEF_THIRD),
      is_big_chance: flag('Is Big Chance') || subCategory === 'Big Chance',
      is_hv_def: !recovery && (defensive || flag('Is HV Def') || subCategory === 'HV Defensive Action'),
      is_goal: flag('Is Goal'),
    })
  }
  return { rows, skipped, notInLineup }
}
