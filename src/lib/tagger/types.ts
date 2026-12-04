// Shared tagger types. Column names match the `events` table exactly.

export type TagEvent = {
  id: string
  match_id: string
  t: number
  clip_start: number | null
  clip_end: number | null
  action: string
  team: string | null
  player: string | null
  /** squad player (players.id); null for opposition players or free-text names */
  player_id: string | null
  success: boolean | null
  grade: number | null
  labels: string[]
  comment: string | null
  x: number | null
  y: number | null
  end_x: number | null
  end_y: number | null
  error_linked: boolean
}

export const EVENT_COLUMNS = [
  'id', 'match_id', 't', 'clip_start', 'clip_end', 'action', 'team', 'player', 'player_id', 'success', 'grade',
  'labels', 'comment', 'x', 'y', 'end_x', 'end_y', 'error_linked',
] as const satisfies readonly (keyof TagEvent)[]

export type Venue = {
  id: string
  name: string
  length_m: number
  width_m: number
  format: string | null
  confirmed: boolean
}

export type TaggerMatch = {
  id: string
  date: string | null
  opponent: string | null
  home_away: string | null
  venue_id: string | null
  home_team: string | null
  away_team: string | null
  video_file: string | null
  second_half_start: number | null
  /** review hand-over: null = being tagged */
  tagging_status?: 'submitted' | 'reviewed' | null
  submitted_at?: string | null
  submitted_by_name?: string | null
  reviewed_at?: string | null
}

export type Code = {
  action: string
  key: string        // KeyboardEvent.key, lower-case for letters
  color: string
  preRoll: number    // seconds before t
  postRoll: number   // seconds after t
  /** second click on the pitch sets an end point */
  hasEnd: boolean
}

/** A player in this match's lineup (or the club roster when there's no lineup). */
export type SquadPlayer = {
  id: string
  name: string
  shirt_number: number | null
  position_group: string | null
  /** team they played for in this match when both teams are in the lineup; null = our club */
  team: string | null
  inLineup: boolean
}

/** "GMFB FC v De Zerbi Ball" for fixtures with both teams set, else "vs Opponent". */
export function matchLabel(m: Pick<TaggerMatch, 'home_team' | 'away_team' | 'opponent'>): string {
  return m.home_team && m.away_team ? `${m.home_team} v ${m.away_team}` : `vs ${m.opponent ?? 'Unknown'}`
}

export const GRADES = [-1, 0, 1, 2] as const

export const round2 = (v: number) => Math.round(v * 100) / 100

/** Postgres numeric comes back from PostgREST as a number or string; normalise. */
export function normaliseEvent(r: Record<string, unknown>): TagEvent {
  const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
  return {
    id: String(r.id),
    match_id: String(r.match_id),
    t: Number(r.t),
    clip_start: n(r.clip_start),
    clip_end: n(r.clip_end),
    action: String(r.action ?? ''),
    team: (r.team as string) ?? null,
    player: (r.player as string) ?? null,
    player_id: (r.player_id as string) ?? null,
    success: (r.success as boolean | null) ?? null,
    grade: n(r.grade),
    labels: (r.labels as string[]) ?? [],
    comment: (r.comment as string) ?? null,
    x: n(r.x), y: n(r.y), end_x: n(r.end_x), end_y: n(r.end_y),
    error_linked: Boolean(r.error_linked),
  }
}

export function fmtTime(s: number): string {
  if (!Number.isFinite(s)) return '0:00'
  const sign = s < 0 ? '-' : ''
  s = Math.abs(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const ss = sec.toFixed(2).padStart(5, '0')
  return h > 0 ? `${sign}${h}:${String(m).padStart(2, '0')}:${ss}` : `${sign}${m}:${ss}`
}
