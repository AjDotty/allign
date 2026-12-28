// Which clips a match still needs, and where in the video files to cut them from.
// No browser code here, so node:test can run it directly.

import { halfOf } from '../tagger/filters.ts'

/** Target bitrate for clips, and what it means for storage. */
export const CLIP_BITRATE = 4_000_000

/** A graded action in the VEI layer (match_events) that came from the tagger. */
export type ClipRow = {
  id: string
  tagger_event_id: string
  clip_path: string | null
  clip_start: number | string | null
  clip_end: number | string | null
}

export type ClipTag = { id: string; t: number; clip_start: number | null; clip_end: number | null; action: string; player: string | null }

export type ClipJob = {
  rowId: string
  label: string
  /** Match time the clip covers (seconds) */
  start: number
  end: number
  /** Which open file to cut from, and the times inside that file */
  half: 1 | 2
  fileStart: number
  fileEnd: number
  path: string
  /** The clip being replaced, when the action's times have changed */
  oldPath: string | null
}

export type ClipPlan = { jobs: ClipJob[]; done: number; missingVideo: number }

/** Same clip as the tagger's replay button: the tag's own times, else 5 s before to 3 s after. */
export function clipRange(e: { t: number; clip_start: number | null; clip_end: number | null }) {
  const start = Math.max(0, e.clip_start ?? e.t - 5)
  const end = e.clip_end ?? e.t + 3
  return end > start ? { start, end } : { start: Math.max(0, e.t - 5), end: e.t + 3 }
}

const same = (a: number | string | null, b: number) => a !== null && Math.abs(Number(a) - b) < 0.005

export function planClips(rows: ClipRow[], tags: ClipTag[], ctx: {
  organisationId: string
  matchId: string
  /** one video file per half (else one file for the whole match) */
  halves: boolean
  secondHalfStart: number | null
  open: { 1: boolean; 2: boolean }
}): ClipPlan {
  const byId = new Map(tags.map(t => [t.id, t]))
  const plan: ClipPlan = { jobs: [], done: 0, missingVideo: 0 }

  for (const row of rows) {
    const tag = byId.get(row.tagger_event_id)
    if (!tag) continue // deleted since it was sent
    const { start, end } = clipRange(tag)
    if (row.clip_path && same(row.clip_start, start) && same(row.clip_end, end)) { plan.done++; continue }

    const half = ctx.halves ? (halfOf(tag.t, ctx.secondHalfStart) as 1 | 2) : 1
    if (!ctx.open[half]) { plan.missingVideo++; continue }
    const offset = half === 2 ? (ctx.secondHalfStart ?? 0) : 0

    plan.jobs.push({
      rowId: row.id,
      label: [tag.player, tag.action].filter(Boolean).join(' · '),
      start, end, half,
      fileStart: Math.max(0, start - offset),
      fileEnd: end - offset,
      // The times are in the name, so a re-cut never shares a file with the clip it replaces.
      path: `${ctx.organisationId}/${ctx.matchId}/${row.id}-${Math.round(start * 100)}-${Math.round(end * 100)}.mp4`,
      oldPath: row.clip_path,
    })
  }
  plan.jobs.sort((a, b) => a.start - b.start)
  return plan
}

/** Rough upload size in MB. */
export const estimateMb = (jobs: ClipJob[]) =>
  Math.round(jobs.reduce((s, j) => s + (j.fileEnd - j.fileStart), 0) * CLIP_BITRATE / 8 / 1_000_000)

/**
 * Files nothing points at any more (deleted or ungraded actions). Recent files are left alone:
 * another computer may have just uploaded one and not saved it to its action yet.
 */
export function orphanedFiles(files: { path: string; createdAt: string | null }[], used: Set<string>, now = Date.now()): string[] {
  return files
    .filter(f => !used.has(f.path) && f.createdAt !== null && now - Date.parse(f.createdAt) > 60 * 60 * 1000)
    .map(f => f.path)
}
