// Cuts short clips out of a match video, on this computer. The video is read in small pieces
// (never loaded whole) and never uploaded; only the finished clips leave the browser.
//
// Browser only. mediabunny is loaded on first use, so it doesn't slow the tagger down.

import type { Conversion, Input, InputVideoTrack, VideoCodec } from 'mediabunny'
import { CLIP_BITRATE } from './plan'

/** Something the person can act on; the message is shown as it is. */
export class ClipError extends Error {}

const MAX_SIDE = 1080 // shorter side, so 1080p for a normal wide video

export class ClipCutter {
  private constructor(
    private input: Input,
    private track: InputVideoTrack,
    private duration: number,
    private codec: VideoCodec,
  ) {}
  private running: Conversion | null = null

  /** `codec` is H.264 so clips play on every phone; browser tests without H.264 pass another. */
  static async open(file: File, codec: VideoCodec = 'avc'): Promise<ClipCutter> {
    const mb = await import('mediabunny')
    if (typeof VideoEncoder === 'undefined') throw new ClipError('This browser can’t make clips. Please use an up-to-date Chrome or Edge on a computer.')
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
    try {
      const track = await input.getPrimaryVideoTrack().catch(() => null)
      if (!track) throw new ClipError(`“${file.name}” can’t be read as a video. MP4 and MOV files work best.`)
      if (!(await track.canDecode())) throw new ClipError(`This browser can’t open the video format used in “${file.name}”. Try Chrome or Edge, or convert the video to a standard MP4 (H.264).`)
      if (!(await mb.canEncodeVideo(codec, { width: 1920, height: 1080, quality: new mb.Quality({ bitrate: CLIP_BITRATE }) }))) {
        throw new ClipError('This browser can’t make clips. Please use an up-to-date Chrome or Edge on a computer.')
      }
      return new ClipCutter(input, track, await track.computeDuration(), codec)
    } catch (err) {
      input.dispose()
      throw err
    }
  }

  async cut(start: number, end: number): Promise<Blob> {
    const mb = await import('mediabunny')
    const stop = Math.min(end, this.duration)
    if (stop - start < 0.2) throw new ClipError('This action is after the end of the open video. Check you’ve opened the right file.')

    const [w, h] = [await this.track.getDisplayWidth(), await this.track.getDisplayHeight()]
    const size = Math.min(w, h) <= MAX_SIDE ? {} : w >= h ? { height: MAX_SIDE } : { width: MAX_SIDE }

    const target = new mb.BufferTarget()
    const conversion = await mb.Conversion.init({
      input: this.input,
      output: new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target }),
      tracks: 'primary',
      trim: { start, end: stop },
      video: { ...size, codec: this.codec, quality: new mb.Quality({ bitrate: CLIP_BITRATE }), keyFrameInterval: 1, forceTranscode: true },
      audio: { discard: true }, // children's names and touchline talk stay private
      tags: {}, // no camera or location details either
      showWarnings: false,
    })
    if (!conversion.isValid) throw new ClipError('This browser couldn’t convert the video. Please try Chrome or Edge.')
    this.running = conversion
    try {
      await conversion.execute()
    } finally {
      this.running = null
    }
    if (!target.buffer) throw new Error('The clip came out empty')
    return new Blob([target.buffer], { type: 'video/mp4' })
  }

  close() {
    void this.running?.cancel()
    this.input.dispose()
  }
}
