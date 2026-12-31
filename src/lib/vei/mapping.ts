// VEI mapping shared by every route into match_events (Metrica XML import and the
// in-app tagger), so both produce identical rows for the same action.

/** Difficulty weight per sub-category (falls back to the code name, then 1.0). */
export const DIFFICULTY_WEIGHTS: Record<string, number> = {
  'Safety Pass': 0.6, 'Forward Pass': 0.8, 'Switch': 1.0,
  'Cross': 1.0, 'Through Ball': 1.2, 'Progressive Pass': 1.3,
  'Line-Breaking Pass': 1.4, 'Dribble into Space': 0.8,
  'Progressive Dribble': 1.1, 'Dribble Under Pressure': 1.3,
  'Skill Move': 1.4, 'Holding Carry': 0.7,
  'Carry into Attacking Third': 1.1, 'Progressive Carry': 1.2,
  'Carry Under Pressure': 1.3, 'Blocked Shot': 0.8,
  'Shot Off Target': 0.9, 'Header Shot': 1.0, 'Shot on Target': 1.1,
  'Big Chance': 1.3, 'Clearance': 0.8, 'Aerial Duel': 0.9,
  'Block': 1.0, 'Tackle': 1.1, 'Interception': 1.2,
  'HV Defensive Action': 1.4, 'Recovery': 0.8, 'Pass': 0.8, 'Shot': 1.0,
  'Dribble': 1.0, 'Carry': 1.0, 'Header': 1.0,
}

/** Codes that count towards VEI, and the match_events.event_type each one becomes. */
export const VEI_EVENT_TYPES: Record<string, string> = {
  'Pass': 'pass', 'Shot': 'shot', 'Carry': 'carry',
  'Dribble': 'dribble', 'Tackle': 'defensive_action',
  'Interception': 'defensive_action', 'Header': 'shot',
  'Clearance': 'defensive_action', 'Block': 'defensive_action',
  'HV Defensive Action': 'defensive_action',
  'Recovery': 'defensive_action',
}

/** Metrica import behaviour: unknown codes are treated as passes. */
export const mapCodeToEventType = (code: string): string => VEI_EVENT_TYPES[code] || 'pass'

export const difficultyWeight = (subCategory: string, code: string): number =>
  DIFFICULTY_WEIGHTS[subCategory || code] ?? DIFFICULTY_WEIGHTS[code] ?? 1.0

/** Label groups in the Allign Metrica template that carry VEI data. */
export const VEI_GROUPS = {
  players: 'VEI Players',
  grade: 'VEI Grade',
  minutes: 'VEI Minutes',
  position: 'VEI Position',
  context: 'VEI Context',
} as const

/** VEI Context labels → match_events flag columns. */
export const VEI_CONTEXT_FLAGS: Record<string, 'attacking_third' | 'is_defensive_third' | 'is_big_chance' | 'is_hv_def' | 'is_goal'> = {
  'Attacking Third': 'attacking_third',
  'Defensive Third': 'is_defensive_third',
  'Is Big Chance': 'is_big_chance',
  'Is HV Def': 'is_hv_def',
  'Is Goal': 'is_goal',
}
