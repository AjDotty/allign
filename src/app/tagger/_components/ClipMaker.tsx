'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ClipCutter, ClipError } from '@/lib/clips/cut'
import { estimateMb, orphanedFiles, planClips, type ClipJob, type ClipPlan, type ClipRow } from '@/lib/clips/plan'
import type { TagEvent } from '@/lib/tagger/types'

const BUCKET = 'player-clips'
const PAGE = 1000 // Supabase returns at most this many rows at a time

type Db = ReturnType<typeof createClient>
type Phase =
  | { name: 'loading' }
  | { name: 'ready'; plan: ClipPlan; sent: number }
  | { name: 'running'; total: number; index: number; label: string }
  | { name: 'finished'; made: number; failed: { label: string; why: string }[]; stopped: boolean; fatal: string | null }
  | { name: 'error'; text: string }

const message = (err: unknown) => (err instanceof Error ? err.message : (err as { message?: string })?.message ?? String(err))

async function loadRows(db: Db, matchId: string): Promise<ClipRow[]> {
  const all: ClipRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('match_events').select('id, tagger_event_id, clip_path, clip_start, clip_end')
      .eq('match_id', matchId).not('tagger_event_id', 'is', null).order('id').range(from, from + PAGE - 1)
    if (error) throw error
    all.push(...(data as ClipRow[]))
    if (data.length < PAGE) return all
  }
}

async function saveClip(db: Db, job: ClipJob, clip: Blob) {
  const { error: upErr } = await db.storage.from(BUCKET).upload(job.path, clip, { contentType: 'video/mp4', upsert: true })
  if (upErr) throw upErr
  const { data, error } = await db.from('match_events')
    .update({ clip_path: job.path, clip_start: job.start, clip_end: job.end }).eq('id', job.rowId).select('id')
  if (error) throw error
  if (!data.length) throw new Error('You don’t have permission to save clips for this match')
  if (job.oldPath && job.oldPath !== job.path) await db.storage.from(BUCKET).remove([job.oldPath])
}

/** Remove clips whose action has been deleted or ungraded since. Best effort. */
async function cleanUp(db: Db, organisationId: string, matchId: string) {
  const folder = `${organisationId}/${matchId}`
  const files: { path: string; createdAt: string | null }[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage.from(BUCKET).list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) return
    files.push(...data.map(f => ({ path: `${folder}/${f.name}`, createdAt: f.created_at ?? null })))
    if (data.length < PAGE) break
  }
  const used = new Set((await loadRows(db, matchId)).map(r => r.clip_path).filter((p): p is string => !!p))
  const unused = orphanedFiles(files, used)
  if (unused.length) await db.storage.from(BUCKET).remove(unused)
}

/** "Create clips": cuts a clip for every graded action and uploads it for the players' page. */
export default function ClipMaker({ matchId, organisationId, events, halves, secondHalfStart, files, refresh, onClose }: {
  matchId: string; organisationId: string; events: TagEvent[]; halves: boolean; secondHalfStart: number | null
  files: { 1: File | null; 2: File | null }; onClose: () => void
  /** changes after "Send to VEI", so newly sent actions are counted */
  refresh?: unknown
}) {
  const [db] = useState(() => createClient())
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [reload, setReload] = useState(0)
  const run = useRef<{ stopped: boolean; cutters: Partial<Record<1 | 2, ClipCutter>> } | null>(null)
  const running = phase.name === 'running'

  function stop() {
    if (!run.current) return
    run.current.stopped = true
    Object.values(run.current.cutters).forEach(c => c?.close())
  }

  // Work out what's left to do. Re-planned when tags, times or the open video change, but not mid-run.
  useEffect(() => {
    if (run.current) return
    let cancelled = false
    void loadRows(db, matchId).then(
      rows => {
        if (cancelled || run.current) return
        const plan = planClips(rows, events, { organisationId, matchId, halves, secondHalfStart, open: { 1: !!files[1], 2: !!files[2] } })
        setPhase(p => (p.name === 'finished' && !reload ? p : { name: 'ready', plan, sent: rows.length }))
      },
      err => { if (!cancelled) setPhase({ name: 'error', text: `Couldn’t check this match’s clips: ${message(err)}` }) },
    )
    return () => { cancelled = true }
  }, [db, matchId, organisationId, events, halves, secondHalfStart, files, reload, refresh])

  // Leaving the match or the page stops the run; anything already saved stays saved.
  useEffect(() => () => {
    if (!run.current) return
    run.current.stopped = true
    Object.values(run.current.cutters).forEach(c => c?.close())
  }, [])
  useEffect(() => {
    if (!running) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [running])

  async function start(jobs: ClipJob[]) {
    const me = { stopped: false, cutters: {} as Partial<Record<1 | 2, ClipCutter>> }
    run.current = me
    const failed: { label: string; why: string }[] = []
    let made = 0
    let inARow = 0
    let fatal: string | null = null

    for (const [i, job] of jobs.entries()) {
      if (me.stopped) break
      setPhase({ name: 'running', total: jobs.length, index: i + 1, label: job.label })
      try {
        if (!me.cutters[job.half]) {
          try {
            me.cutters[job.half] = await ClipCutter.open(files[job.half]!)
          } catch (err) { fatal = message(err); break } // nothing from this video will work
          if (me.stopped) break
        }
        const clip = await me.cutters[job.half]!.cut(job.fileStart, job.fileEnd)
        if (me.stopped) break
        await saveClip(db, job, clip)
        made++
        inARow = 0
      } catch (err) {
        if (me.stopped) break
        failed.push({ label: job.label, why: message(err) })
        // One bad action shouldn't end the run, but a lost connection or full storage should.
        if (!(err instanceof ClipError) && ++inARow >= 3) { fatal = `Stopped after 3 clips in a row failed: ${message(err)}`; break }
      }
    }

    Object.values(me.cutters).forEach(c => c?.close())
    if (!me.stopped && !fatal) await cleanUp(db, organisationId, matchId).catch(() => {})
    run.current = null
    setPhase({ name: 'finished', made, failed, stopped: me.stopped, fatal })
  }

  const again = () => { setPhase({ name: 'loading' }); setReload(n => n + 1) }

  return (
    <section aria-label="Create clips" style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: '14px 16px', marginBottom: 12, fontSize: 13, color: '#374151' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <strong style={{ fontSize: 14, color: '#111' }}>Create clips</strong>
        <span style={{ flex: 1 }} />
        {!running && <button type="button" onClick={onClose} style={btn}>Close</button>}
      </div>

      {phase.name === 'loading' && <div>Checking what’s needed…</div>}
      {phase.name === 'error' && <div role="alert" style={{ color: '#B91C1C' }}>{phase.text}</div>}

      {phase.name === 'ready' && (
        phase.sent === 0 ? <div>No graded actions yet. Grade the match and press “Send to VEI” first.</div> : (
          <>
            <div>
              {phase.plan.done > 0 && `${phase.plan.done} already made. `}
              {phase.plan.jobs.length > 0
                ? `${phase.plan.jobs.length} to make, using about ${estimateMb(phase.plan.jobs)} MB of storage.`
                : phase.plan.missingVideo === 0 && 'Every graded action has its clip.'}
            </div>
            {phase.plan.missingVideo > 0 && (
              <div style={{ color: '#92400E', marginTop: 6 }}>
                {phase.plan.missingVideo} more need{phase.plan.missingVideo === 1 ? 's' : ''} {halves ? 'the other half’s video' : 'the match video'}. Open it to include them.
              </div>
            )}
            {phase.plan.jobs.length > 0 && (
              <>
                <div style={{ color: '#6B7280', marginTop: 6 }}>
                  Cutting from {[files[1], files[2]].filter((f): f is File => !!f).map(f => `“${f.name}”`).join(' and ')}. Clips have no sound, and players see them as soon as they’re made.
                </div>
                <button type="button" onClick={() => void start(phase.plan.jobs)} style={{ ...btn, ...black, marginTop: 10 }}>
                  Make {phase.plan.jobs.length} clip{phase.plan.jobs.length === 1 ? '' : 's'}
                </button>
              </>
            )}
          </>
        )
      )}

      {phase.name === 'running' && (
        <>
          <div aria-live="polite">Clip {phase.index} of {phase.total} <span style={{ color: '#6B7280' }}>· {phase.label}</span></div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={phase.total} aria-valuenow={phase.index - 1} style={{ height: 6, borderRadius: 3, background: '#F3F4F6', margin: '8px 0 10px' }}>
            <div style={{ width: `${((phase.index - 1) / phase.total) * 100}%`, height: '100%', borderRadius: 3, background: '#111' }} />
          </div>
          <button type="button" onClick={stop} style={btn}>Stop</button>
          <span style={{ color: '#6B7280', marginLeft: 10 }}>Keep this tab open. You can stop and carry on later.</span>
        </>
      )}

      {phase.name === 'finished' && (
        <>
          <div role="status">
            {phase.made} clip{phase.made === 1 ? '' : 's'} made{phase.stopped ? ', then stopped' : ''}.
            {phase.failed.length > 0 && ` ${phase.failed.length} didn’t work.`}
          </div>
          {phase.fatal && <div role="alert" style={{ color: '#B91C1C', marginTop: 6 }}>{phase.fatal}</div>}
          {phase.failed.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, listStyle: 'disc', maxHeight: 120, overflowY: 'auto', color: '#6B7280' }}>
              {phase.failed.map((f, i) => <li key={i}>{f.label}: {f.why}</li>)}
            </ul>
          )}
          <button type="button" onClick={again} style={{ ...btn, marginTop: 10 }}>{phase.stopped || phase.fatal || phase.failed.length ? 'Carry on' : 'Check again'}</button>
        </>
      )}
    </section>
  )
}

/** Show / hide one action's clip on the player's page. Renders nothing when there's no clip. */
export function ClipVisibility({ eventId }: { eventId: string }) {
  const [db] = useState(() => createClient())
  const [row, setRow] = useState<{ id: string; clip_hidden: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void db.from('match_events').select('id, clip_hidden').eq('tagger_event_id', eventId).not('clip_path', 'is', null).maybeSingle()
      .then(({ data }) => { if (!cancelled) setRow(data) })
    return () => { cancelled = true }
  }, [db, eventId])

  if (!row) return null

  async function set(hidden: boolean) {
    if (!row) return
    setError(null)
    setRow({ ...row, clip_hidden: hidden })
    const { data, error: err } = await db.from('match_events').update({ clip_hidden: hidden }).eq('id', row.id).select('id')
    if (err || !data?.length) { setRow({ ...row, clip_hidden: !hidden }); setError('Couldn’t save that. Try again.') }
  }

  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', marginTop: 12, cursor: 'pointer' }}>
      <input type="checkbox" checked={row.clip_hidden} onChange={e => void set(e.target.checked)} style={{ accentColor: '#111' }} />
      Hide this clip from the player
      {error && <span role="alert" style={{ color: '#B91C1C' }}>{error}</span>}
    </label>
  )
}

const btn: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 500, background: '#fff', color: '#111', cursor: 'pointer', fontFamily: 'inherit' }
const black: React.CSSProperties = { background: '#111', color: '#fff', borderColor: '#111' }
