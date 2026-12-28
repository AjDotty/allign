// Match rating shown to people: a SofaScore-style 3–10 scale built from the stored VEI
// metrics (player_match_vei). The raw VEI stays in the database; this only changes what's shown.
//
//   6.0  a neutral game (every action graded 0)
//   7    a good game
//   8–9  a strong game
//   10   an outstanding one
//   3–5  a poor one
//
// Unlike the stored VEI (percentiles within a position group, i.e. relative to the others in
// the match), the rating is absolute: it comes from the player's own grades, so it means the
// same thing in every match.
//
// Self-contained (no imports) so node:test can run it directly.

/** The player_match_vei columns the rating needs; add them to any select that shows a rating. */
export const RATING_COLUMNS =
  'minutes_played, weighted_involvement, pass_grade, carry_grade, dribble_grade, shot_grade, hvdef_grade, dribble_rate, shotvol_rate, hvdef_rate, goal_rate, bigchance_rate'

export type RatingInput = {
  minutes_played?: number | string | null
  weighted_involvement?: number | string | null
  pass_grade?: number | string | null
  carry_grade?: number | string | null
  dribble_grade?: number | string | null
  shot_grade?: number | string | null
  hvdef_grade?: number | string | null
  dribble_rate?: number | string | null
  shotvol_rate?: number | string | null
  hvdef_rate?: number | string | null
  goal_rate?: number | string | null
  bigchance_rate?: number | string | null
}

export const RATING_MIN = 3
export const RATING_MAX = 10
export const RATING_NEUTRAL = 6

const num = (v: number | string | null | undefined) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Parts of the rating, for explaining a number. */
export function ratingBreakdown(r: RatingInput) {
  const minutes = num(r.minutes_played) || 50
  const per10 = minutes / 10 // stored rates are per 10 minutes

  // Average grade (−1…+2) across the kinds of action the player actually had, weighted like
  // VEI's efficiency score (passing counts most), plus defending.
  const cats: { grade: number; weight: number; present: boolean }[] = [
    { grade: num(r.pass_grade), weight: 0.35, present: true },
    { grade: num(r.carry_grade), weight: 0.25, present: num(r.carry_grade) !== 0 },
    { grade: num(r.dribble_grade), weight: 0.25, present: num(r.dribble_rate) > 0 },
    { grade: num(r.shot_grade), weight: 0.15, present: num(r.shotvol_rate) > 0 },
    { grade: num(r.hvdef_grade), weight: 0.25, present: num(r.hvdef_rate) > 0 },
  ]
  const used = cats.filter(c => c.present)
  const weight = used.reduce((s, c) => s + c.weight, 0)
  const avgGrade = weight ? used.reduce((s, c) => s + c.grade * c.weight, 0) / weight : 0

  // −1 → −3, 0 → 0, +1 → +2, +2 → +4 (so the scale reaches 3 and 10).
  const gradeEffect = avgGrade >= 0 ? 2 * avgGrade : 3 * avgGrade

  // Few actions = less evidence: pull towards 6.0 (≈ half weight at 6 actions, ~90% at 50).
  const actions = Math.max(0, num(r.weighted_involvement) * per10)
  const confidence = actions / (actions + 6)

  const goals = Math.round(num(r.goal_rate) * per10)
  const bigChances = Math.round(num(r.bigchance_rate) * per10)

  const raw = RATING_NEUTRAL + confidence * gradeEffect + 0.5 * goals + 0.15 * bigChances
  return { avgGrade, gradeEffect, actions, confidence, goals, bigChances, raw }
}

/** The 3–10 match rating, to one decimal place. */
export function matchRating(r: RatingInput): number {
  const { raw } = ratingBreakdown(r)
  const clamped = Math.min(RATING_MAX, Math.max(RATING_MIN, raw))
  return Math.round(clamped * 10) / 10
}

/** Average of match ratings (season / multi-match views), one decimal; null when there are none. */
export function averageRating(rows: RatingInput[]): number | null {
  if (!rows.length) return null
  const sum = rows.reduce((s, r) => s + matchRating(r), 0)
  return Math.round((sum / rows.length) * 10) / 10
}

/** Average of ratings already worked out, one decimal; null when there are none. */
export const averageOf = (ratings: number[]): number | null =>
  ratings.length ? Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10 : null

/** The rating in a word, for players. Same bands as ratingColor. */
export function ratingWord(v: number): string {
  if (v >= 8.5) return 'Outstanding'
  if (v >= 7.5) return 'Strong'
  if (v >= 6.5) return 'Good'
  if (v >= 6.0) return 'Steady'
  return 'Room to grow'
}

/** "7.4"; "–" when there's no rating. */
export const formatRating = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1))

/** SofaScore-like colour bands. */
export function ratingColor(v: number | null | undefined): string {
  if (v == null) return '#9CA3AF'
  if (v >= 8.5) return '#2563EB' // outstanding
  if (v >= 7.5) return '#16A34A' // strong
  if (v >= 6.5) return '#65A30D' // good
  if (v >= 6.0) return '#CA8A04' // average
  if (v >= 5.0) return '#EA580C' // below par
  return '#DC2626'               // poor
}
