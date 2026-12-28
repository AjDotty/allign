// Planning a highlight reel: which actions, in what order, and which part of the match video.
// No browser code here, so node:test can run it directly.

import { reelEvents, type ReelFilters } from '../vei/highlights.ts'

/** Longest reel, in seconds */
export const MAX_REEL_SECONDS = 120
/** Extra footage around each action, so it doesn't start or stop too abruptly */
const LEAD_IN_SECONDS = 1
const LEAD_OUT_SECONDS = 2
/** Leftovers shorter than this (after overlap is removed) just carry on from the action before. */
const MIN_PIECE_SECONDS = 1.5
/** Supabase's free plan refuses files over 50 MB; this leaves room for the encoder overshooting. */
const MAX_REEL_BYTES = 42_000_000

/** Private storage bucket shared with the tagger's clips */
export const REEL_BUCKET = 'player-clips'

/** Where a finished reel is stored. The first folder is what the storage rules check. */
export const reelPath = (organisationId: string, requestId: string, format: string) =>
  `${organisationId}/reels/${requestId}/${format.replace(':', 'x')}.mp4`

/** An action that could go in a reel. Times are match time, in seconds. */
export type ReelClip = {
  id: string
  eventType: string
  grade: number
  isGoal: boolean | null
  isBigChance: boolean | null
  clipStart: number
  clipEnd: number
}

/** A stretch of the match to show, in match time */
export type ReelPiece = { from: number; to: number }

/** Actions seconds apart share footage, so the later one starts where the earlier one ends. */
export function layOut(clips: ReelClip[]): ReelPiece[] {
  const pieces: ReelPiece[] = []
  let covered = -Infinity
  for (const c of [...clips].sort((a, b) => a.clipStart - b.clipStart || a.clipEnd - b.clipEnd)) {
    const from = Math.max(c.clipStart, covered)
    if (c.clipEnd - from < MIN_PIECE_SECONDS) {
      const last = pieces.at(-1)
      if (last && from === covered && c.clipEnd > covered) covered = last.to = c.clipEnd
      continue
    }
    pieces.push({ from, to: c.clipEnd })
    covered = c.clipEnd
  }
  return pieces
}

export const reelSeconds = (pieces: ReelPiece[]) => pieces.reduce((s, p) => s + p.to - p.from, 0)

const importance = (c: ReelClip) => (c.isGoal ? 100 : 0) + (c.isBigChance ? 10 : 0) + c.grade

/** What a request asked for, in match order. When there's too much, the best actions that fit. */
export function planReel(clips: ReelClip[], filters: ReelFilters, max = MAX_REEL_SECONDS): ReelPiece[] {
  const padded = clips.map(c => ({ ...c, clipStart: Math.max(0, c.clipStart - LEAD_IN_SECONDS), clipEnd: c.clipEnd + LEAD_OUT_SECONDS }))
  let kept: ReelClip[] = []
  for (const c of reelEvents(padded, filters).sort((a, b) => importance(b) - importance(a) || a.clipStart - b.clipStart)) {
    const next = [...kept, c]
    if (reelSeconds(layOut(next)) <= max) kept = next
  }
  return layOut(kept)
}

/** Best quality that keeps the file small enough to store */
export const reelBitrate = (seconds: number) => Math.min(6_000_000, Math.floor((MAX_REEL_BYTES * 8) / seconds))

/** The middle of a frame, cut to the shape of the space it has to fill */
export function centreCrop(width: number, height: number, outWidth: number, outHeight: number) {
  const scale = Math.min(width / outWidth, height / outHeight)
  const w = outWidth * scale
  const h = outHeight * scale
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h }
}
