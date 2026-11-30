'use client'

// Local-file video player for the tagger.
//
// Everything that touches the <video> element lives here, behind the VideoHandle
// interface, so the Tauri wrap can swap this component for a native player without
// touching the tagger. The file is played from an object URL; it is never uploaded.

import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { fmtTime } from '@/lib/tagger/types'

export type VideoHandle = {
  getTime(): number
  getDuration(): number
  seek(t: number): void
  skip(delta: number): void
  play(): void
  pause(): void
  toggle(): void
  isPaused(): boolean
  getRate(): number
  setRate(r: number): void
  stepFrame(dir: 1 | -1): void
  /** Seek to start, play, and pause again at end. */
  playRange(start: number, end: number | null): void
}

export type Marker = { t: number; color: string; id: string }

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

type Props = {
  ref?: Ref<VideoHandle>
  file: File | null
  fps: number
  markers?: Marker[]
  onMarkerClick?: (id: string) => void
  onLoaded?: (duration: number) => void
  onPickFile?: () => void
  /** `handle` resolves to a file handle where the browser supports it (so the file can be reopened later) */
  onDropFile?: (file: File, handle?: Promise<FileSystemHandle | null>) => void
  emptyLabel?: string
}

export default function VideoPlayer({ ref, file, fps, markers = [], onMarkerClick, onLoaded, onPickFile, onDropFile, emptyLabel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const rangeEnd = useRef<number | null>(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [paused, setPaused] = useState(true)
  const [rate, setRateState] = useState(1)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Object URL for the local file; revoked when the file changes.
  // The <video> element is always mounted; the effect owns its src.
  useEffect(() => {
    const el = videoRef.current
    if (!el || !file) return
    const u = URL.createObjectURL(file)
    el.src = u
    return () => { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(u) }
  }, [file])

  // Smooth clock while playing (timeupdate only fires ~4×/s).
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const v = videoRef.current
      if (v) {
        setTime(v.currentTime)
        if (rangeEnd.current !== null && v.currentTime >= rangeEnd.current) {
          v.pause()
          rangeEnd.current = null
        }
      }
      raf = requestAnimationFrame(tick)
    }
    if (!paused) raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [paused])

  const v = () => videoRef.current
  const clampT = useCallback((t: number) => {
    const d = videoRef.current?.duration
    return Math.max(0, Number.isFinite(d) && d ? Math.min(d, t) : t)
  }, [])

  useImperativeHandle(ref, () => ({
    getTime: () => v()?.currentTime ?? 0,
    getDuration: () => v()?.duration || 0,
    seek: t => { const el = v(); if (el) { el.currentTime = clampT(t); setTime(el.currentTime) } },
    skip: d => { const el = v(); if (el) { el.currentTime = clampT(el.currentTime + d); setTime(el.currentTime) } },
    play: () => { rangeEnd.current = null; void v()?.play() },
    pause: () => v()?.pause(),
    toggle: () => { const el = v(); if (!el) return; rangeEnd.current = null; if (el.paused) void el.play(); else el.pause() },
    isPaused: () => v()?.paused ?? true,
    getRate: () => v()?.playbackRate ?? 1,
    setRate: r => { const el = v(); if (el) { el.playbackRate = r; setRateState(r) } },
    stepFrame: dir => {
      const el = v(); if (!el) return
      el.pause()
      el.currentTime = clampT(el.currentTime + dir / fps)
      setTime(el.currentTime)
    },
    playRange: (start, end) => {
      const el = v(); if (!el) return
      el.currentTime = clampT(start)
      setTime(el.currentTime)
      rangeEnd.current = end
      void el.play()
    },
  }), [clampT, fps])

  const pct = (t: number) => (duration ? (t / duration) * 100 : 0)

  return (
    <div
      onDragOver={e => { if (onDropFile) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault(); setDragOver(false)
        const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|mkv|webm)$/i.test(f.name)
        // getAsFileSystemHandle must be called during the drop event itself.
        const items = Array.from(e.dataTransfer.items).filter(i => i.kind === 'file')
        const i = items.findIndex(it => { const f = it.getAsFile(); return !!f && isVideo(f) })
        if (i < 0 || !onDropFile) return
        const item = items[i] as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }
        onDropFile(item.getAsFile()!, item.getAsFileSystemHandle?.())
      }}
      style={{ background: '#000', borderRadius: '10px', overflow: 'hidden', outline: dragOver ? '3px solid #3B82F6' : 'none' }}
    >
      <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000' }}>
        <video
            ref={videoRef}
            preload="auto"
            playsInline
            onClick={() => { const el = v(); if (el) { if (el.paused) void el.play(); else el.pause() } }}
            onLoadedMetadata={e => {
              setError(null)
              const d = e.currentTarget.duration
              setDuration(d)
              e.currentTarget.playbackRate = rate
              onLoaded?.(d)
            }}
            onPlay={() => setPaused(false)}
            onPause={e => { setPaused(true); setTime(e.currentTarget.currentTime) }}
            onSeeked={e => setTime(e.currentTarget.currentTime)}
            onRateChange={e => setRateState(e.currentTarget.playbackRate)}
            onError={() => file && setError('This browser can’t play this file. Try Chrome or Safari, or re-export as H.264/HEVC MP4.')}
            style={{ width: '100%', height: '100%', display: file ? 'block' : 'none', objectFit: 'contain' }}
          />
        {!file && (
          <button
            type="button"
            onClick={onPickFile}
            style={{
              position: 'absolute', inset: 0, width: '100%', background: 'transparent', border: 'none',
              color: '#9CA3AF', fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            {emptyLabel ?? 'Drop a match video here or click to open (it stays on this computer)'}
          </button>
        )}
        {error && (
          <div style={{ position: 'absolute', left: 12, right: 12, bottom: 12, background: '#EF4444', color: '#fff', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' }}>
            {error}
          </div>
        )}
      </div>

      {/* Scrub bar with event markers */}
      <div style={{ background: '#111', padding: '10px 12px 12px' }}>
        <div style={{ position: 'relative', height: '22px' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 9, height: 4, background: '#374151', borderRadius: 2 }} />
          <div style={{ position: 'absolute', left: 0, width: `${pct(time)}%`, top: 9, height: 4, background: '#F9FAFB', borderRadius: 2 }} />
          <MarkerStrip markers={markers} duration={duration} onMarkerClick={onMarkerClick} />
          <input
            type="range"
            aria-label="Scrub"
            min={0}
            max={duration || 0}
            step={0.01}
            value={time}
            onChange={e => { const el = v(); if (el) { el.currentTime = Number(e.target.value); setTime(el.currentTime) } }}
            onKeyDown={e => e.preventDefault()}
            style={{ position: 'absolute', left: 0, right: 0, top: 4, width: '100%', opacity: 0, cursor: 'pointer', height: 16, margin: 0 }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', color: '#F9FAFB', fontSize: '13px', flexWrap: 'wrap' }}>
          <Btn onClick={() => { const el = v(); if (el) el.currentTime = clampT(el.currentTime - 10) }} title="Back 10 s">−10</Btn>
          <Btn onClick={() => { const el = v(); if (el) el.currentTime = clampT(el.currentTime - 5) }} title="Back 5 s (←)">−5</Btn>
          <Btn onClick={() => { const el = v(); if (el) { el.pause(); el.currentTime = clampT(el.currentTime - 1 / fps) } }} title="Previous frame (,)">‹</Btn>
          <Btn onClick={() => { const el = v(); if (!el) return; rangeEnd.current = null; if (el.paused) void el.play(); else el.pause() }} title="Play / pause (Space)" wide>
            {paused ? 'Play' : 'Pause'}
          </Btn>
          <Btn onClick={() => { const el = v(); if (el) { el.pause(); el.currentTime = clampT(el.currentTime + 1 / fps) } }} title="Next frame (.)">›</Btn>
          <Btn onClick={() => { const el = v(); if (el) el.currentTime = clampT(el.currentTime + 5) }} title="Forward 5 s (→)">+5</Btn>
          <Btn onClick={() => { const el = v(); if (el) el.currentTime = clampT(el.currentTime + 10) }} title="Forward 10 s">+10</Btn>
          <span style={{ fontVariantNumeric: 'tabular-nums', marginLeft: '8px' }}>
            {fmtTime(time)} <span style={{ color: '#6B7280' }}>/ {fmtTime(duration)}</span>
          </span>
          <span style={{ flex: 1 }} />
          <select
            aria-label="Speed"
            value={rate}
            onChange={e => { const el = v(); const r = Number(e.target.value); if (el) el.playbackRate = r; setRateState(r) }}
            onKeyDown={e => e.preventDefault()}
            style={{ background: '#1F2937', color: '#F9FAFB', border: '1px solid #374151', borderRadius: '6px', padding: '4px 6px', fontFamily: 'inherit' }}
          >
            {SPEEDS.map(s => <option key={s} value={s}>{s}×</option>)}
          </select>
        </div>
      </div>
    </div>
  )
}

function Btn({ children, onClick, title, wide }: { children: React.ReactNode; onClick: () => void; title: string; wide?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      onKeyDown={e => { if (e.key === ' ') e.preventDefault() }}
      style={{
        background: '#1F2937', color: '#F9FAFB', border: '1px solid #374151', borderRadius: '6px',
        padding: '4px 10px', minWidth: wide ? 64 : 36, fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      {children}
    </button>
  )
}

// Memoised so the 60 fps clock doesn't re-render hundreds of markers.
const MarkerStrip = memo(function MarkerStrip({ markers, duration, onMarkerClick }: { markers: Marker[]; duration: number; onMarkerClick?: (id: string) => void }) {
  if (!duration) return null
  return (
    <>
      {markers.map(m => (
        <div
          key={m.id}
          title={fmtTime(m.t)}
          onClick={() => onMarkerClick?.(m.id)}
          style={{
            position: 'absolute', left: `calc(${(m.t / duration) * 100}% - 1px)`, top: 2, width: 2, height: 7,
            background: m.color, cursor: onMarkerClick ? 'pointer' : 'default', zIndex: 2,
          }}
        />
      ))}
    </>
  )
})
