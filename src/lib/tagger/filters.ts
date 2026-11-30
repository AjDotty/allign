import type { TagEvent } from './types'

export type Filters = {
  action: string        // '' = any
  half: '' | '1' | '2'
  team: string
  player: string
  success: '' | 'yes' | 'no' | 'unmarked'
  grade: '' | '-1' | '0' | '1' | '2' | 'none'
  ungradedOnly: boolean
}

export const EMPTY_FILTERS: Filters = { action: '', half: '', team: '', player: '', success: '', grade: '', ungradedOnly: false }

/** Half 2 = at or after the match's second-half start (null → everything is half 1). */
export const halfOf = (t: number, secondHalfStart: number | null) =>
  secondHalfStart !== null && t >= secondHalfStart ? 2 : 1

export function applyFilters(events: TagEvent[], f: Filters, secondHalfStart: number | null): TagEvent[] {
  return events.filter(e =>
    (!f.action || e.action === f.action) &&
    (!f.half || halfOf(e.t, secondHalfStart) === Number(f.half)) &&
    (!f.team || (f.team === '(none)' ? !e.team : e.team === f.team)) &&
    (!f.player || (f.player === '(none)' ? !e.player : e.player === f.player)) &&
    (!f.success || (f.success === 'yes' ? e.success === true : f.success === 'no' ? e.success === false : e.success === null)) &&
    (!f.grade || (f.grade === 'none' ? e.grade === null : e.grade === Number(f.grade))) &&
    (!f.ungradedOnly || e.grade === null),
  )
}

export const isFiltered = (f: Filters) => JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS)
