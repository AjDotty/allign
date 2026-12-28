// Joins clips into one video on the player's own phone or computer. Nothing is uploaded.
// Browser only; mediabunny is loaded on first use.

import { cropFor, type ReelPiece } from './reel'

export type ReelFormat = '16:9' | '9:16'
export type ReelTitle = { name: string; match: string; rating: string }

const SIZES: Record<ReelFormat, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
}
const BITRATE = 6_000_000
const TITLE_SECONDS = 2.5
const TITLE_FPS = 25

/** Can this device make a video at all? (Playing the clips works everywhere.) */
export async function canMakeReel(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return false
  try {
    const mb = await import('mediabunny')
    const quality = new mb.Quality({ bitrate: BITRATE })
    return (await mb.canEncodeVideo('avc', { ...SIZES['16:9'], quality })) && (await mb.canEncodeVideo('avc', { ...SIZES['9:16'], quality }))
  } catch { return false }
}

export async function renderReel({ pieces, format, positions, title, signal, onProgress }: {
  pieces: ReelPiece[]
  format: ReelFormat
  /** clip id → where the player is across the picture (0–1), for vertical video */
  positions: Record<string, number>
  title: ReelTitle | null
  signal: AbortSignal
  onProgress: (fraction: number) => void
}): Promise<Blob> {
  const mb = await import('mediabunny')
  const { width, height } = SIZES[format]
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('This device couldn’t start making the video')

  const target = new mb.BufferTarget()
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new mb.CanvasSource(canvas, { codec: 'avc', quality: new mb.Quality({ bitrate: BITRATE }), keyFrameInterval: 2 })
  output.addVideoTrack(source)

  const total = pieces.reduce((s, p) => s + p.to - p.from, 0) + (title ? TITLE_SECONDS : 0)
  let clock = 0 // where the next frame goes in the finished video

  try {
    await output.start()

    if (title) {
      await document.fonts?.ready
      drawTitle(ctx, width, height, title)
      for (let i = 0; i < TITLE_SECONDS * TITLE_FPS; i++) {
        signal.throwIfAborted()
        await source.add(i / TITLE_FPS, 1 / TITLE_FPS)
      }
      clock = TITLE_SECONDS
    }

    for (const piece of pieces) {
      signal.throwIfAborted()
      const res = await fetch(piece.clip.clipUrl, { signal })
      if (!res.ok) throw new Error('A clip didn’t load. Refresh the page and try again.')
      const input = new mb.Input({ source: new mb.BlobSource(await res.blob()), formats: mb.ALL_FORMATS })
      try {
        const track = await input.getPrimaryVideoTrack()
        if (!track || !(await track.canDecode())) throw new Error('This device can’t open one of the clips')
        // The file can be a touch shorter than planned (e.g. an action right at the end of the match video).
        const end = Math.min(piece.to, await track.computeDuration())
        const frames = new mb.VideoSampleSink(track).samples(piece.from, end)
        for await (const frame of frames) {
          try {
            signal.throwIfAborted()
            // The first frame may start just before the cut point.
            const at = Math.max(0, frame.timestamp - piece.from)
            const until = Math.min(end, frame.timestamp + frame.duration) - piece.from
            if (until - at <= 0.0005) continue
            if (format === '9:16') {
              const c = cropFor(frame.displayWidth, frame.displayHeight, width, height, positions[piece.clip.id] ?? 0.5)
              frame.draw(ctx, c.x, c.y, c.width, c.height, 0, 0, width, height)
            } else {
              ctx.fillStyle = '#000000'
              ctx.fillRect(0, 0, width, height)
              frame.drawWithFit(ctx, { fit: 'contain' })
            }
            await source.add(clock + at, until - at)
            onProgress(Math.min(1, (clock + at) / total))
          } finally {
            frame.close()
          }
        }
        clock += Math.max(0, end - piece.from)
      } finally {
        input.dispose()
      }
    }

    signal.throwIfAborted()
    await output.finalize()
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
    throw err
  }
  if (!target.buffer) throw new Error('The video came out empty')
  onProgress(1)
  return new Blob([target.buffer], { type: 'video/mp4' })
}

function drawTitle(ctx: CanvasRenderingContext2D, width: number, height: number, t: ReelTitle) {
  ctx.fillStyle = '#111111'
  ctx.fillRect(0, 0, width, height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const line = (text: string, y: number, size: number, weight: number, color: string) => {
    let px = size
    do { ctx.font = `${weight} ${px}px Inter, Arial, sans-serif` } while (ctx.measureText(text).width > width * 0.86 && (px -= 4) > 20)
    ctx.fillStyle = color
    ctx.fillText(text, width / 2, y)
  }
  line(t.name, height / 2 - 130, 104, 700, '#FFFFFF')
  line(t.match, height / 2 - 20, 48, 500, '#D1D5DB')
  line(t.rating, height / 2 + 130, 128, 700, '#FFFFFF')
  line('VEI RATING', height / 2 + 225, 32, 600, '#9CA3AF')
}
