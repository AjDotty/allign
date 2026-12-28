// What a player asks to have in their highlight reel, and which of their actions match.

export const REEL_ACTIONS = [
  { id: 'shot', label: 'Shots' },
  { id: 'pass', label: 'Passes' },
  { id: 'dribble', label: 'Dribbles' },
  { id: 'carry', label: 'Carries' },
  { id: 'defensive_action', label: 'Defending' },
] as const

export const REEL_FORMATS = [
  { id: '16:9', label: 'Standard', help: 'Wide (16:9), for TV, laptop or YouTube' },
  { id: '9:16', label: 'Vertical', help: 'Tall (9:16), for TikTok, Reels or Stories' },
] as const

export const REEL_QUALITY = [
  { id: 'best', label: 'Best moments only', minGrade: 1 },
  { id: 'solid', label: 'Best + solid moments', minGrade: 0 },
  { id: 'all', label: 'Everything', minGrade: -1 },
] as const

export type ReelFilters = {
  actions: string[]
  quality: string
  /** Always put goals and big chances in, whatever else is picked */
  keyMoments: boolean
}

type ReelEvent = { eventType: string; grade: number; isGoal: boolean | null; isBigChance: boolean | null }

export function reelEvents<T extends ReelEvent>(events: T[], f: ReelFilters): T[] {
  const min = REEL_QUALITY.find(q => q.id === f.quality)?.minGrade ?? -1
  return events.filter(e =>
    (f.keyMoments && (!!e.isGoal || !!e.isBigChance)) ||
    (f.actions.includes(e.eventType) && e.grade >= min))
}
