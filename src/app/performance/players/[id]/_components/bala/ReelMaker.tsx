'use client'

import { useEffect, useRef, useState } from 'react'
import { MAX_REEL_SECONDS, cropFor, layOut, pickClips, reelSeconds, type ReelClip } from '@/lib/clips/reel'
import { canMakeReel, renderReel, type ReelFormat } from '@/lib/clips/render'
import type { ReelFilters } from '@/lib/vei/highlights'
import type { BalaEvent, BalaMatch } from './BalaDashboard'
import ReelFields, { CloseButton, ReelDialog, actionsIn } from './ReelFields'
import { ACTION_LABELS, blackButton, fmtClock, fmtDate, mutedLabel, pill } from './shared'

type Clip = ReelClip & { label: string }
type Made = { format: ReelFormat; url: string; file: File }

const FORMAT_NAMES: Record<ReelFormat, string> = { '16:9': 'Standard', '9:16': 'Vertical' }
const NO_SUPPORT = 'This device can’t make videos. Try an up-to-date phone or a computer with Chrome, or ask the team to make it for you here.'

/** The actions that can go in a reel: those with a clip cut in the tagger. */
export const reelClips = (events: BalaEvent[]): Clip[] => events.flatMap(e =>
  e.clipUrl && e.clipStart !== null && e.clipEnd !== null
    ? [{ id: e.id, eventType: e.eventType, grade: e.grade, isGoal: e.isGoal, isBigChance: e.isBigChance, clipUrl: e.clipUrl, clipStart: e.clipStart, clipEnd: e.clipEnd, label: `${e.subCategory || ACTION_LABELS[e.eventType] || e.eventType}${e.isGoal ? ' ⚽' : ''}` }]
    : [])

/** The player picks, arranges and frames their clips; the video is made on their own device. */
export default function ReelMaker({ playerName, match, events, onAskTeam, onClose }: {
  playerName: string; match: BalaMatch; events: BalaEvent[]
  onAskTeam: (reason: string | null) => void; onClose: () => void
}) {
  const [all] = useState(() => reelClips(events)) // fixed while open, so a page refresh can't swap clips mid-way
  const [step, setStep] = useState<'choose' | 'arrange' | 'making' | 'done'>('choose')
  const [filters, setFilters] = useState<ReelFilters>({ actions: actionsIn(all).map(a => a.id), quality: 'best', keyMoments: true })
  const [formats, setFormats] = useState<string[]>(['16:9'])
  const [chosen, setChosen] = useState<Clip[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [positions, setPositions] = useState<Record<string, number>>({})
  const [withTitle, setWithTitle] = useState(true)
  const [progress, setProgress] = useState<{ format: ReelFormat; fraction: number } | null>(null)
  const [made, setMade] = useState<Made[]>([])
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const urls = useRef<string[]>([])

  useEffect(() => {
    let cancelled = false
    void canMakeReel().then(ok => { if (!cancelled && !ok) onAskTeam(NO_SUPPORT) })
    return () => { cancelled = true }
  }, [onAskTeam])
  // Closing stops any work and frees the finished videos.
  useEffect(() => () => { abort.current?.abort(); urls.current.forEach(u => URL.revokeObjectURL(u)) }, [])

  const picked = pickClips(all, filters)
  const pieces = layOut(chosen)
  const shapes = (['16:9', '9:16'] as const).filter(f => formats.includes(f))
  const vertical = formats.includes('9:16')
  const active = pieces.find(p => p.clip.id === activeId) ?? pieces[0] ?? null
  const seconds = Math.round(reelSeconds(pieces))

  function move(id: string, by: -1 | 1) {
    // Swap with the neighbour the player sees (clips folded into another one aren't listed).
    const other = pieces[pieces.findIndex(p => p.clip.id === id) + by]?.clip.id
    if (!other) return
    setChosen(list => {
      const next = [...list]
      const [a, b] = [next.findIndex(c => c.id === id), next.findIndex(c => c.id === other)]
      ;[next[a], next[b]] = [next[b], next[a]]
      return next
    })
  }

  async function make() {
    const ctl = new AbortController()
    abort.current = ctl
    setError(null)
    setStep('making')
    // Keep a phone's screen on: a locked phone pauses the work. Not available everywhere.
    const wake = await navigator.wakeLock?.request('screen').catch(() => null)
    const done: Made[] = []
    try {
      for (const format of shapes) {
        setProgress({ format, fraction: 0 })
        const blob = await renderReel({
          pieces, format, positions, signal: ctl.signal,
          title: withTitle ? { name: playerName, match: `${match.label} · ${fmtDate(match.date)}`, rating: match.rating.toFixed(1) } : null,
          onProgress: fraction => setProgress({ format, fraction }),
        })
        const name = `${playerName} highlights ${match.date} ${format === '16:9' ? 'standard' : 'vertical'}.mp4`.replace(/[^\w .-]+/g, '')
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        done.push({ format, url, file: new File([blob], name, { type: 'video/mp4' }) })
      }
      if (ctl.signal.aborted) return
      setMade(done)
      setStep('done')
    } catch (err) {
      setStep('arrange')
      if (!ctl.signal.aborted) setError(`Couldn’t make your reel. ${err instanceof Error ? err.message : ''}`.trim())
    } finally {
      void wake?.release().catch(() => {})
      setProgress(null)
    }
  }

  return (
    <ReelDialog title="Create your highlight reel" subtitle={`${match.label} · ${fmtDate(match.date)}`} locked={step === 'making'} onClose={onClose}>
      <>
          {step === 'choose' && (
            <>
              <ReelFields events={all} filters={filters} onFilters={setFilters} formats={formats} onFormats={setFormats} />
              <div aria-live="polite" style={{ fontSize: 13, color: '#6B7280', marginTop: 20 }}>
                {picked.clips.length === 0 ? 'No clips match. Try adding more.'
                  : formats.length === 0 ? 'Pick a video shape.'
                  : `${picked.clips.length} clip${picked.clips.length === 1 ? '' : 's'} chosen.${picked.leftOut ? ` Reels can be up to ${MAX_REEL_SECONDS / 60} minutes, so we picked your best and left out ${picked.leftOut}.` : ''}`}
              </div>
              <Footer>
                <button type="button" onClick={() => onAskTeam(null)} style={linkButton}>Ask the team to make it</button>
                <button
                  type="button" disabled={!picked.clips.length || !formats.length}
                  onClick={() => { setChosen(picked.clips); setActiveId(null); setError(null); setStep('arrange') }}
                  style={{ ...blackButton, opacity: picked.clips.length && formats.length ? 1 : 0.4 }}
                >Next</button>
              </Footer>
            </>
          )}

          {step === 'arrange' && (
            <>
              {active && (
                <Preview
                  key={active.clip.id} url={active.clip.clipUrl} from={active.from} vertical={vertical}
                  position={positions[active.clip.id] ?? 0.5}
                  onPosition={v => setPositions(p => ({ ...p, [active.clip.id]: v }))}
                />
              )}
              <div style={{ ...mutedLabel, margin: '18px 0 8px' }}>Your clips · {fmtClock(seconds)}</div>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, border: '1px solid #E5E7EB', borderRadius: 10, maxHeight: 230, overflowY: 'auto' }}>
                {pieces.map(({ clip }, i) => {
                  const on = active?.clip.id === clip.id
                  const what = `${clip.label} at ${fmtClock(clip.clipStart)}`
                  return (
                    <li key={clip.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #F3F4F6', background: on ? '#F3F4F6' : '#FFFFFF' }}>
                      <button type="button" aria-pressed={on} onClick={() => setActiveId(clip.id)} style={{ flex: 1, minWidth: 0, textAlign: 'left', border: 'none', background: 'none', padding: '6px 0', fontSize: 13, color: '#111111', cursor: 'pointer', fontFamily: 'inherit' }}>
                        <span style={{ color: '#6B7280', marginRight: 8 }}>{i + 1}</span><strong>{clip.label}</strong>
                        <span style={{ color: '#6B7280', marginLeft: 8 }}>{fmtClock(clip.clipStart)}</span>
                      </button>
                      <button type="button" aria-label={`Move ${what} earlier`} disabled={i === 0} onClick={() => move(clip.id, -1)} style={small(i === 0)}>↑</button>
                      <button type="button" aria-label={`Move ${what} later`} disabled={i === pieces.length - 1} onClick={() => move(clip.id, 1)} style={small(i === pieces.length - 1)}>↓</button>
                      <button type="button" aria-label={`Remove ${what}`} onClick={() => setChosen(list => list.filter(c => c.id !== clip.id))} style={small(false)}>✕</button>
                    </li>
                  )
                })}
                {!pieces.length && <li style={{ padding: 20, fontSize: 13, color: '#6B7280', textAlign: 'center' }}>No clips left. Go back to choose some.</li>}
              </ol>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={withTitle} onChange={e => setWithTitle(e.target.checked)} style={{ accentColor: '#111111', width: 16, height: 16 }} />
                Start with my name, match and VEI rating
              </label>
              {error && <p role="alert" style={{ fontSize: 13, color: '#DC2626', margin: '12px 0 0' }}>{error}</p>}
              <Footer>
                <button type="button" onClick={() => setStep('choose')} style={pill(false)}>Back</button>
                <button type="button" disabled={!pieces.length} onClick={() => void make()} style={{ ...blackButton, opacity: pieces.length ? 1 : 0.4 }}>Create reel</button>
              </Footer>
            </>
          )}

          {step === 'making' && (
            <div style={{ padding: '32px 0 8px', textAlign: 'center' }}>
              <div aria-live="polite" style={{ fontSize: 16, fontWeight: 600 }}>
                Making your {shapes.length > 1 && progress ? `${FORMAT_NAMES[progress.format].toLowerCase()} ` : ''}video…
              </div>
              <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress?.fraction ?? 0) * 100)} style={{ height: 8, borderRadius: 4, background: '#F3F4F6', margin: '18px 0 10px' }}>
                <div style={{ width: `${(progress?.fraction ?? 0) * 100}%`, height: '100%', borderRadius: 4, background: '#111111' }} />
              </div>
              <p style={{ fontSize: 13, color: '#6B7280', margin: '0 0 20px' }}>Keep this page open and your screen on.</p>
              <button type="button" onClick={() => abort.current?.abort()} style={pill(false)}>Cancel</button>
            </div>
          )}

          {step === 'done' && (
            <>
              <div role="status" style={{ fontSize: 14, margin: '16px 0 12px' }}>{made.length > 1 ? 'Your reels are ready.' : 'Your reel is ready.'} Save {made.length > 1 ? 'them' : 'it'} now, as {made.length > 1 ? 'they aren’t' : 'it isn’t'} kept in Allign.</div>
              {made.map(m => <Finished key={m.format} made={m} />)}
              <p style={{ fontSize: 12, color: '#6B7280', margin: '4px 0 0', lineHeight: 1.5 }}>Other players may be in your video. Check with a parent or coach before posting it online.</p>
              <Footer>
                <button type="button" onClick={() => setStep('arrange')} style={pill(false)}>Make changes</button>
                <CloseButton>Done</CloseButton>
              </Footer>
            </>
          )}
      </>
    </ReelDialog>
  )
}

/** The clip as it will look; for vertical video, with a frame the player slides to stay in shot. */
function Preview({ url, from, vertical, position, onPosition }: { url: string; from: number; vertical: boolean; position: number; onPosition: (v: number) => void }) {
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 16, h: 9 })
  const [failed, setFailed] = useState(false)
  const crop = cropFor(size.w, size.h, 9, 16, position)
  const left = (crop.x / size.w) * 100
  const width = (crop.width / size.w) * 100
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', background: '#000000' }}>
        <video
          // Starting at `from` also makes phones show a picture before play is pressed.
          src={`${url}#t=${Math.max(0.05, from).toFixed(2)}`} controls muted playsInline preload="metadata"
          onLoadedMetadata={e => { const v = e.currentTarget; if (v.videoWidth) setSize({ w: v.videoWidth, h: v.videoHeight }) }}
          onError={() => setFailed(true)}
          style={{ width: '100%', aspectRatio: `${size.w} / ${size.h}`, display: 'block' }}
        />
        {vertical && (
          <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${left}%`, width: `${width}%`, border: '2px solid #FFFFFF', boxShadow: '0 0 0 9999px rgba(0,0,0,0.5)' }} />
          </div>
        )}
      </div>
      {failed && <div role="alert" style={{ fontSize: 13, color: '#92400E', marginTop: 8 }}>This clip didn’t load. Refresh the page and try again.</div>}
      {vertical && (
        <label style={{ display: 'block', fontSize: 13, color: '#374151', marginTop: 10 }}>
          Vertical video: slide the frame so you stay in shot
          <input type="range" min={0} max={1} step={0.01} value={position} onChange={e => onPosition(Number(e.target.value))} style={{ width: '100%', marginTop: 6, accentColor: '#111111' }} />
        </label>
      )}
    </div>
  )
}

function Finished({ made }: { made: Made }) {
  const [canShare] = useState(() => !!navigator.canShare?.({ files: [made.file] }))
  return (
    <div style={{ border: '1px solid #E5E7EB', borderRadius: 10, overflow: 'hidden', marginBottom: 14 }}>
      <video src={made.url} controls playsInline style={{ width: '100%', maxHeight: '45dvh', background: '#000000', display: 'block' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 12, flexWrap: 'wrap' }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{FORMAT_NAMES[made.format]} <span style={{ color: '#6B7280', fontWeight: 400 }}>{Math.max(1, Math.round(made.file.size / 1_000_000))} MB</span></span>
        {canShare && (
          // Closing the share sheet rejects too; there's nothing to report.
          <button type="button" onClick={() => void navigator.share({ files: [made.file] }).catch(() => {})} style={pill(false)}>Share</button>
        )}
        <a href={made.url} download={made.file.name} style={{ ...pill(true), textDecoration: 'none' }}>Save video</a>
      </div>
    </div>
  )
}

const Footer = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 20 }}>{children}</div>
)
const linkButton: React.CSSProperties = { border: 'none', background: 'none', padding: 0, fontSize: 13, color: '#6B7280', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }
const small = (off: boolean): React.CSSProperties => ({ width: 32, height: 32, flexShrink: 0, border: '1px solid #E5E7EB', borderRadius: 8, background: '#FFFFFF', color: '#111111', fontSize: 13, cursor: off ? 'default' : 'pointer', opacity: off ? 0.35 : 1, fontFamily: 'inherit' })
