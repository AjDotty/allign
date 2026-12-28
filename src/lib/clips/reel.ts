// Planning a highlight reel: which clips, in what order, and which part of each to use.
// No browser code here, so node:test can run it directly.

import { reelEvents, type ReelFilters } from '../vei/highlights.ts'

/** Longest reel, in seconds: short enough to share, and for a phone to make. */
export const MAX_REEL_SECONDS = 120
/** Leftovers shorter than this (after overlap is removed) aren't worth a cut. */
const MIN_PIECE_SECONDS = 1.5

/** An action whose clip can go in a reel. Times are match time, in seconds. */
export type ReelClip = {
  id: string
  eventType: string
  grade: number
  isGoal: boolean | null
  isBigChance: boolean | null
  clipUrl: string
  clipStart: number
  clipEnd: number
}

export type ReelPiece<T extends ReelClip = ReelClip> = {
  clip: T
  /** Part of the clip file to use, in seconds */
  from: number
  to: number
}

/**
 * Cut points for clips in the order the player put them. Actions seconds apart share footage, so
 * the later one starts where the earlier one ends; one that would add next to nothing is left out.
 */
export function layOut<T extends ReelClip>(clips: T[]): ReelPiece<T>[] {
  const from = new Map<string, number>()
  let covered = -Infinity
  for (const c of [...clips].sort((a, b) => a.clipStart - b.clipStart || a.clipEnd - b.clipEnd)) {
    const start = Math.max(c.clipStart, covered)
    if (c.clipEnd - start < MIN_PIECE_SECONDS) continue
    from.set(c.id, start - c.clipStart)
    covered = c.clipEnd
  }
  return clips.filter(c => from.has(c.id)).map(c => ({ clip: c, from: from.get(c.id)!, to: c.clipEnd - c.clipStart }))
}

export const reelSeconds = (pieces: ReelPiece[]) => pieces.reduce((s, p) => s + p.to - p.from, 0)

const importance = (c: ReelClip) => (c.isGoal ? 100 : 0) + (c.isBigChance ? 10 : 0) + c.grade

/** Clips matching the filters, in match order. When there are too many, the best ones that fit. */
export function pickClips<T extends ReelClip>(clips: T[], filters: ReelFilters, max = MAX_REEL_SECONDS): { clips: T[]; leftOut: number } {
  const matching = reelEvents(clips, filters)
  let kept: T[] = []
  for (const c of [...matching].sort((a, b) => importance(b) - importance(a) || a.clipStart - b.clipStart)) {
    const next = [...kept, c]
    if (reelSeconds(layOut(next)) <= max) kept = next
  }
  return { clips: kept.sort((a, b) => a.clipStart - b.clipStart), leftOut: matching.length - kept.length }
}

/** The part of a frame that fills the reel's shape. `position`: 0 = far left, 1 = far right. */
export function cropFor(width: number, height: number, outWidth: number, outHeight: number, position: number) {
  const scale = Math.min(width / outWidth, height / outHeight)
  const w = outWidth * scale
  const h = outHeight * scale
  return { x: (width - w) * Math.min(1, Math.max(0, position)), y: (height - h) / 2, width: w, height: h }
}
