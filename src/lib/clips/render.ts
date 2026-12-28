// Makes a highlight reel straight from the match video, on the admin's computer. The match video
// is read in small pieces and never uploaded; only the finished reel is.
// Browser only; mediabunny is loaded on first use.

import type { Input, InputVideoTrack } from 'mediabunny'
import { ClipError } from './cut'
import { centreCrop, reelBitrate, reelSeconds, type ReelPiece } from './reel'

export type ReelFormat = '16:9' | '9:16'
export type ReelTitle = { name: string; match: string; rating: string | null }

const SIZES: Record<ReelFormat, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
}
/**
 * Vertical video: the picture fills this height, with the player's name above and the match below.
 * A full-height crop would keep only the middle third of the pitch view and often lose the player.
 */
const VERTICAL_PICTURE = 1350
const TITLE_SECONDS = 2.5
const TITLE_FPS = 25
const USE_CHROME = 'This browser can’t make videos. Please use an up-to-date Chrome or Edge on a computer.'

/** An opened match video (the whole match, or one half) */
export class MatchVideo {
  private constructor(private input: Input, readonly track: InputVideoTrack, readonly duration: number, readonly offset: number) {}

  /** `offset`: match time at which this file starts (second-half files) */
  static async open(file: File, offset = 0): Promise<MatchVideo> {
    if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') throw new ClipError(USE_CHROME)
    const mb = await import('mediabunny')
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
    try {
      const track = await input.getPrimaryVideoTrack().catch(() => null)
      if (!track) throw new ClipError(`“${file.name}” can’t be read as a video. MP4 and MOV files work best.`)
      if (!(await track.canDecode())) throw new ClipError(`This browser can’t open the video format used in “${file.name}”. Try Chrome or Edge, or convert it to a standard MP4 (H.264).`)
      return new MatchVideo(input, track, await track.computeDuration(), offset)
    } catch (err) {
      input.dispose()
      throw err
    }
  }

  close() { this.input.dispose() }
}

export async function renderReel({ pieces, videoAt, format, title, signal, onProgress }: {
  pieces: ReelPiece[]
  /** which open video shows this moment of the match */
  videoAt: (matchTime: number) => MatchVideo
  format: ReelFormat
  title: ReelTitle
  signal: AbortSignal
  onProgress: (fraction: number) => void
}): Promise<Blob> {
  const mb = await import('mediabunny')
  const { width, height } = SIZES[format]
  const total = TITLE_SECONDS + reelSeconds(pieces)
  const quality = new mb.Quality({ bitrate: reelBitrate(total) })
  if (!(await mb.canEncodeVideo('avc', { width, height, quality }))) throw new ClipError(USE_CHROME)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new ClipError(USE_CHROME)

  const target = new mb.BufferTarget()
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new mb.CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 })
  output.addVideoTrack(source)

  try {
    await output.start()
    await document.fonts?.ready
    drawTitle(ctx, width, height, title)
    for (let i = 0; i < Math.round(TITLE_SECONDS * TITLE_FPS); i++) {
      signal.throwIfAborted()
      await source.add(i / TITLE_FPS, 1 / TITLE_FPS)
    }
    let clock = Math.round(TITLE_SECONDS * TITLE_FPS) / TITLE_FPS // where the next frame goes

    const top = (height - VERTICAL_PICTURE) / 2
    ctx.fillStyle = '#111111'
    ctx.fillRect(0, 0, width, height)
    if (format === '9:16') {
      line(ctx, title.name, width, top / 2, 68, 700, '#FFFFFF')
      line(ctx, title.match, width, height - top / 2, 40, 500, '#D1D5DB')
    }

    let used = 0
    for (const piece of pieces) {
      signal.throwIfAborted()
      const video = videoAt(piece.from)
      const from = Math.max(0, piece.from - video.offset)
      const end = Math.min(piece.to - video.offset, video.duration)
      if (end - from < 0.2) continue // after the end of the video
      for await (const frame of new mb.VideoSampleSink(video.track).samples(from, end)) {
        try {
          signal.throwIfAborted()
          // The first frame may start just before the cut point.
          const at = Math.max(0, frame.timestamp - from)
          const until = Math.min(end, frame.timestamp + frame.duration) - from
          if (until - at <= 0.0005) continue
          if (format === '9:16') {
            const c = centreCrop(frame.displayWidth, frame.displayHeight, width, VERTICAL_PICTURE)
            frame.draw(ctx, c.x, c.y, c.width, c.height, 0, top, width, VERTICAL_PICTURE)
          } else {
            const scale = Math.min(width / frame.displayWidth, height / frame.displayHeight)
            const w = frame.displayWidth * scale
            const h = frame.displayHeight * scale
            frame.draw(ctx, (width - w) / 2, (height - h) / 2, w, h)
          }
          await source.add(clock + at, until - at)
          onProgress(Math.min(1, (clock + at) / total))
        } finally {
          frame.close()
        }
      }
      clock += end - from
      used++
    }
    if (!used) throw new ClipError('None of these moments are in the open video. Check you’ve opened the right file.')

    signal.throwIfAborted()
    await output.finalize()
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
    throw err
  }
  if (!target.buffer) throw new Error('The video came out empty')
  return new Blob([target.buffer], { type: 'video/mp4' })
}

function line(ctx: CanvasRenderingContext2D, text: string, width: number, y: number, size: number, weight: number, color: string) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let px = size
  do { ctx.font = `${weight} ${px}px Inter, Arial, sans-serif` } while (ctx.measureText(text).width > width * 0.86 && (px -= 4) > 20)
  ctx.fillStyle = color
  ctx.fillText(text, width / 2, y)
}

function drawTitle(ctx: CanvasRenderingContext2D, width: number, height: number, t: ReelTitle) {
  ctx.fillStyle = '#111111'
  ctx.fillRect(0, 0, width, height)
  line(ctx, t.name, width, height / 2 - 130, 104, 700, '#FFFFFF')
  line(ctx, t.match, width, height / 2 - 20, 48, 500, '#D1D5DB')
  if (!t.rating) return
  line(ctx, t.rating, width, height / 2 + 130, 128, 700, '#FFFFFF')
  line(ctx, 'VEI RATING', width, height / 2 + 225, 32, 600, '#9CA3AF')
}
