'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { clipRange } from '@/lib/clips/plan'
import { REEL_BUCKET, planReel, reelPath, type ReelClip } from '@/lib/clips/reel'
import { MatchVideo, renderReel, type ReelFormat } from '@/lib/clips/render'
import { halfOf } from '@/lib/tagger/filters'
import { REEL_ACTIONS, REEL_FORMATS, REEL_QUALITY, type ReelFilters } from '@/lib/vei/highlights'
import { blackButton, card, fmtDate, mutedLabel, pill } from '../players/[id]/_components/bala/shared'

export type HighlightJob = {
  id: string; playerId: string; playerName: string; rating: string | null
  formats: string[]; filters: ReelFilters; note: string | null; ready: boolean
}
export type RequestMatch = {
  id: string; date: string; label: string; videoFile: string | null; secondHalfStart: number | null; requests: HighlightJob[]
}
type Db = ReturnType<typeof createClient>

const message = (err: unknown) => (err instanceof Error ? err.message : (err as { message?: string })?.message ?? String(err))
const formatName = (f: string) => REEL_FORMATS.find(x => x.id === f)?.label ?? f

/** The player's graded actions in a match, with the stretch of video each one covers. */
async function loadClips(db: Db, matchId: string, playerId: string): Promise<ReelClip[]> {
  const { data: rows, error } = await db.from('match_events')
    .select('id, event_type, grade, is_goal, is_big_chance, timestamp_seconds, tagger_event_id')
    .eq('match_id', matchId).eq('player_id', playerId)
  if (error) throw error
  const tagIds = rows.flatMap(r => (r.tagger_event_id ? [r.tagger_event_id as string] : []))
  const { data: tags, error: tagErr } = tagIds.length
    ? await db.from('events').select('id, t, clip_start, clip_end').in('id', tagIds)
    : { data: [], error: null }
  if (tagErr) throw tagErr
  const num = (v: unknown) => (v == null ? null : Number(v))
  const byId = new Map(tags.map(t => [t.id as string, { t: Number(t.t), clip_start: num(t.clip_start), clip_end: num(t.clip_end) }]))
  return rows.flatMap(r => {
    const tag = byId.get(r.tagger_event_id) ?? (r.timestamp_seconds == null ? null : { t: Number(r.timestamp_seconds), clip_start: null, clip_end: null })
    if (!tag) return []
    const { start, end } = clipRange(tag)
    return [{ id: r.id, eventType: r.event_type, grade: Number(r.grade ?? 0), isGoal: r.is_goal, isBigChance: r.is_big_chance, clipStart: start, clipEnd: end }]
  })
}

export default function HighlightRequests({ organisationId, matches }: { organisationId: string; matches: RequestMatch[] }) {
  const [busy, setBusy] = useState<string | null>(null) // one match at a time
  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', fontFamily: 'Inter, sans-serif', padding: 'clamp(12px, 4vw, 32px)', color: '#111111' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Highlight requests</h1>
        <p style={{ fontSize: 14, color: '#6B7280', margin: '8px 0 24px', lineHeight: 1.5 }}>
          Choose the full match video and Allign makes every reel players have asked for. Each one then appears on the player’s page to download.
        </p>
        {!matches.length && <div style={{ ...card, color: '#6B7280', fontSize: 14 }}>No one has asked for a reel yet.</div>}
        {matches.map(m => (
          <MatchCard key={m.id} match={m} organisationId={organisationId} locked={busy !== null && busy !== m.id} onBusy={on => setBusy(on ? m.id : null)} />
        ))}
      </div>
    </div>
  )
}

function MatchCard({ match, organisationId, locked, onBusy }: { match: RequestMatch; organisationId: string; locked: boolean; onBusy: (on: boolean) => void }) {
  const router = useRouter()
  const [db] = useState(() => createClient())
  const [halves, setHalves] = useState(false)
  const [files, setFiles] = useState<{ 1: File | null; 2: File | null }>({ 1: null, 2: null })
  const [redo, setRedo] = useState<string[]>([])
  const [finished, setFinished] = useState<string[]>([])
  const [failed, setFailed] = useState<Record<string, string>>({})
  const [now, setNow] = useState<{ id: string; text: string; fraction: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const running = now !== null

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (!running) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [running])

  const isReady = (r: HighlightJob) => finished.includes(r.id) || (r.ready && !redo.includes(r.id))
  const waiting = match.requests.filter(r => !isReady(r))
  const videos = waiting.reduce((n, r) => n + r.formats.length, 0)
  const canStart = waiting.length > 0 && !!files[1] && (!halves || !!files[2]) && !locked
  const wrongName = !halves && files[1] && match.videoFile && files[1].name !== match.videoFile

  async function start() {
    const ctl = new AbortController()
    abort.current = ctl
    onBusy(true)
    setError(null)
    setFailed({})
    setNow({ id: waiting[0].id, text: 'Opening the video…', fraction: 0 })
    const open: MatchVideo[] = []
    try {
      open.push(await MatchVideo.open(files[1]!))
      if (halves) open.push(await MatchVideo.open(files[2]!, match.secondHalfStart ?? 0))
      const videoAt = (t: number) => (halves ? open[halfOf(t, match.secondHalfStart) - 1] : open[0])

      for (const r of waiting) {
        try {
          const pieces = planReel(await loadClips(db, match.id, r.playerId), r.filters)
          if (!pieces.length) throw new Error('No actions match what they asked for')
          for (const [i, format] of r.formats.entries()) {
            const text = `${r.playerName} · ${formatName(format)}`
            const blob = await renderReel({
              pieces, videoAt, format: format as ReelFormat, signal: ctl.signal,
              title: { name: r.playerName, match: `${match.label} · ${fmtDate(match.date)}`, rating: r.rating },
              onProgress: f => setNow({ id: r.id, text, fraction: (i + f) / r.formats.length }),
            })
            setNow({ id: r.id, text: `${text} · saving`, fraction: (i + 1) / r.formats.length })
            const { error: upErr } = await db.storage.from(REEL_BUCKET)
              .upload(reelPath(organisationId, r.id, format), blob, { contentType: 'video/mp4', upsert: true })
            if (upErr) throw upErr
            ctl.signal.throwIfAborted()
          }
          const { error: doneErr } = await db.rpc('finish_highlight_reel', { p_request_id: r.id })
          if (doneErr) throw new Error(doneErr.code === 'PGRST202' ? 'The latest database update hasn’t been run yet' : doneErr.message)
          setFinished(list => [...list, r.id])
        } catch (err) {
          if (ctl.signal.aborted) break
          setFailed(f => ({ ...f, [r.id]: message(err) })) // carry on with the other players
        }
      }
    } catch (err) {
      setError(message(err))
    } finally {
      open.forEach(v => v.close())
      setNow(null)
      onBusy(false)
      if (!ctl.signal.aborted) router.refresh()
    }
  }

  const pick = (half: 1 | 2, label: string) => (
    <label style={{ ...pill(false), display: 'inline-block', cursor: running || locked ? 'default' : 'pointer', opacity: running || locked ? 0.5 : 1 }}>
      {files[half] ? `✓ ${files[half].name}` : label}
      <input
        type="file" accept="video/*,.mkv" disabled={running || locked} aria-label={label}
        onChange={e => { const f = e.target.files?.[0]; if (f) setFiles(s => ({ ...s, [half]: f })) }}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
      />
    </label>
  )

  return (
    <section style={card} aria-label={match.label}>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{match.label}</h2>
      <div style={{ fontSize: 13, color: '#6B7280', marginTop: 4 }}>{fmtDate(match.date)}</div>

      <ul style={{ listStyle: 'none', margin: '16px 0 0', padding: 0 }}>
        {match.requests.map(r => (
          <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: '1px solid #F3F4F6' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link href={`/performance/players/${r.playerId}`} style={{ fontSize: 14, fontWeight: 600, color: '#111111' }}>{r.playerName}</Link>
              <div style={{ fontSize: 13, color: '#6B7280', marginTop: 2 }}>{describe(r)}</div>
              {r.note && <div style={{ fontSize: 13, color: '#374151', marginTop: 4 }}>“{r.note}”</div>}
              {failed[r.id] && <div role="alert" style={{ fontSize: 13, color: '#DC2626', marginTop: 4 }}>Didn’t work: {failed[r.id]}</div>}
            </div>
            {isReady(r) ? (
              <>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#15803D' }}>✓ Ready</span>
                <button type="button" disabled={running} onClick={() => { setRedo(x => [...x, r.id]); setFinished(x => x.filter(id => id !== r.id)) }} style={pill(false)}>Make again</button>
              </>
            ) : <span style={{ fontSize: 13, color: '#6B7280' }}>{now?.id === r.id ? 'Making…' : 'Waiting'}</span>}
          </li>
        ))}
      </ul>

      {now ? (
        <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 16 }}>
          <div aria-live="polite" style={{ fontSize: 14, fontWeight: 600 }}>{now.text}</div>
          <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(now.fraction * 100)} style={{ height: 8, borderRadius: 4, background: '#F3F4F6', margin: '10px 0 14px' }}>
            <div style={{ width: `${now.fraction * 100}%`, height: '100%', borderRadius: 4, background: '#111111' }} />
          </div>
          <button type="button" onClick={() => abort.current?.abort()} style={pill(false)}>Stop</button>
          <span style={{ fontSize: 13, color: '#6B7280', marginLeft: 12 }}>Keep this tab open until it’s finished.</span>
        </div>
      ) : waiting.length > 0 && (
        <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 16 }}>
          <div style={{ ...mutedLabel, marginBottom: 8 }}>Match video</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {pick(1, halves ? 'Choose first half' : 'Choose match video')}
            {halves && pick(2, 'Choose second half')}
            {match.secondHalfStart !== null && (
              <label style={{ fontSize: 13, color: '#374151', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={halves} disabled={locked} onChange={e => setHalves(e.target.checked)} style={{ accentColor: '#111111' }} /> One file per half
              </label>
            )}
          </div>
          {wrongName
            ? <p style={{ fontSize: 13, color: '#92400E', margin: '10px 0 0' }}>This match was tagged with “{match.videoFile}”. Only carry on if this is the same video with a new name.</p>
            : !files[1] && match.videoFile && <p style={{ fontSize: 13, color: '#6B7280', margin: '10px 0 0' }}>This match was tagged with “{match.videoFile}”.</p>}
          {error && <p role="alert" style={{ fontSize: 13, color: '#DC2626', margin: '10px 0 0' }}>{error}</p>}
          <button type="button" disabled={!canStart} onClick={() => void start()} style={{ ...blackButton, marginTop: 16, opacity: canStart ? 1 : 0.4, cursor: canStart ? 'pointer' : 'default' }}>
            Make {videos} video{videos === 1 ? '' : 's'}
          </button>
        </div>
      )}
    </section>
  )
}

function describe(r: HighlightJob) {
  const actions = REEL_ACTIONS.filter(a => r.filters.actions.includes(a.id)).map(a => a.label.toLowerCase())
  return [
    r.formats.map(formatName).join(' + '),
    REEL_QUALITY.find(q => q.id === r.filters.quality)?.label,
    actions.length === REEL_ACTIONS.length ? 'all actions' : actions.join(', '),
  ].filter(Boolean).join(' · ')
}
