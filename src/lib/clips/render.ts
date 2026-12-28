// Makes a highlight reel straight from the match video, on the admin's computer. The match video
// is read in small pieces and never uploaded; only the finished reel is.
// Browser only; mediabunny is loaded on first use.

import type { Input, InputVideoTrack } from 'mediabunny'
import { ClipError } from './cut'
import logoFile from './allign-logo.png'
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
/** Where Veo prints its logo, as fractions of the picture. Vertical videos crop it out already. */
const VEO_MARK = { left: 0.878, top: 0.88, right: 0.975, bottom: 0.95 }
/** Allign's watermark sits on the same spot */
const MARK_CENTRE = { x: (VEO_MARK.left + VEO_MARK.right) / 2, y: (VEO_MARK.top + VEO_MARK.bottom) / 2 }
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

  const logo = new Image()
  logo.src = logoFile.src
  await logo.decode().catch(() => { throw new ClipError('Couldn’t load the Allign logo. Check your connection and try again.') })
  const patch = document.createElement('canvas')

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
      // The middle, because the extra second at the start can reach back into the other half's file.
      const video = videoAt((piece.from + piece.to) / 2)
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
            drawWatermark(ctx, logo, width - 120, top + VERTICAL_PICTURE - 120)
          } else {
            const scale = Math.min(width / frame.displayWidth, height / frame.displayHeight)
            const w = frame.displayWidth * scale
            const h = frame.displayHeight * scale
            const left = (width - w) / 2
            const topEdge = (height - h) / 2
            frame.draw(ctx, left, topEdge, w, h)
            coverVeoMark(ctx, patch, left, topEdge, w, h)
            drawWatermark(ctx, logo, left + w * MARK_CENTRE.x, topEdge + h * MARK_CENTRE.y)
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

/**
 * Fills Veo's logo with the pitch around it: the picture just above and just below, mirrored so
 * the edges line up, fading from one to the other.
 */
function coverVeoMark(ctx: CanvasRenderingContext2D, patch: HTMLCanvasElement, left: number, top: number, width: number, height: number) {
  const x = Math.round(left + width * VEO_MARK.left)
  const y = Math.round(top + height * VEO_MARK.top)
  const w = Math.round(width * (VEO_MARK.right - VEO_MARK.left))
  const h = Math.round(height * (VEO_MARK.bottom - VEO_MARK.top))
  const below = Math.floor(top + height) - (y + h) // a little shorter than the logo, so it's stretched
  if (patch.width !== w) patch.width = w
  if (patch.height !== h) patch.height = h
  const p = patch.getContext('2d')
  if (!p || below < 1) return

  const fade = (x1: number, y1: number, stops: [number, number][], mode: GlobalCompositeOperation) => {
    const g = p.createLinearGradient(0, 0, x1, y1)
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(0,0,0,${alpha})`)
    p.globalCompositeOperation = mode
    p.fillStyle = g
    p.fillRect(0, 0, w, h)
  }
  const mirrored = (sourceY: number, sourceHeight: number) => {
    p.setTransform(1, 0, 0, -1, 0, h)
    p.drawImage(ctx.canvas, x, sourceY, w, sourceHeight, 0, 0, w, h)
    p.setTransform(1, 0, 0, 1, 0, 0)
  }
  p.globalCompositeOperation = 'source-over'
  p.clearRect(0, 0, w, h)
  mirrored(y - h, h)
  fade(0, h, [[0, 1], [1, 0]], 'destination-in')
  p.globalCompositeOperation = 'destination-over'
  mirrored(y + h, below)
  fade(w, 0, [[0, 0], [0.08, 1], [0.92, 1], [1, 0]], 'destination-in') // soft left and right edges
  ctx.drawImage(patch, x, y)
}

/** The Allign logo with its name underneath, centred on a point: white and see-through */
function drawWatermark(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, x: number, y: number) {
  const h = 118
  const w = (h * logo.naturalWidth) / logo.naturalHeight
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.shadowColor = 'rgba(0,0,0,0.45)' // keeps it readable on bright grass
  ctx.shadowBlur = 6
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(logo, x - w / 2, y - 84, w, h)
  ctx.font = '700 38px Inter, Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText('Allign', x, y + 62)
  ctx.restore()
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
