/** Pure helpers of the focus-class sampler: ffmpeg arguments and frame sizes. */

export type DetectorKind = 'detector' | 'classifier'

export interface FocusSamplerOptions {
  readonly videoPath: string
  /** Model input side S (frames are S x S). */
  readonly inputSize: number
  readonly kind: DetectorKind
  readonly stepSec: number
}

/** Anamorphic sources: apply the sample aspect ratio first so the picture is not distorted. */
const SQUARE_PIXELS = 'scale=iw*sar:ih,setsar=1'

/** Letterbox (detector) keeps the aspect ratio with grey padding; stretch (classifier) does not. */
export function focusScaleFilter(kind: DetectorKind, size: number): string {
  if (kind === 'classifier') return `scale=${size}:${size}`
  return (
    `scale=${size}:${size}:force_original_aspect_ratio=decrease,` +
    `pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x727272`
  )
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`)
}

/** Arguments for ffmpeg: one RGB24 frame per `stepSec`, raw on stdout. */
export function buildFocusSamplerArgs(options: FocusSamplerOptions): string[] {
  assertPositive('inputSize', options.inputSize)
  assertPositive('stepSec', options.stepSec)
  const size = Math.round(options.inputSize)
  const fps = options.stepSec === 1 ? 'fps=1' : `fps=1/${options.stepSec}`
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-an',
    '-sn',
    '-dn',
    '-i',
    options.videoPath,
    '-vf',
    `${fps},${SQUARE_PIXELS},${focusScaleFilter(options.kind, size)}`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    'pipe:1'
  ]
}

export function frameByteLength(size: number): number {
  return size * size * 3
}

export interface FocusFrameAtOptions {
  readonly videoPath: string
  readonly inputSize: number
  readonly kind: DetectorKind
  readonly atSec: number
}

/** Arguments for ffmpeg: exactly one RGB24 frame at `atSec` (input-side seek), raw on stdout. */
export function buildFocusFrameArgs(options: FocusFrameAtOptions): string[] {
  assertPositive('inputSize', options.inputSize)
  if (!Number.isFinite(options.atSec) || options.atSec < 0) {
    throw new RangeError('atSec must be a non-negative number')
  }
  const size = Math.round(options.inputSize)
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-ss',
    String(options.atSec),
    '-an',
    '-sn',
    '-dn',
    '-i',
    options.videoPath,
    '-vf',
    `${SQUARE_PIXELS},${focusScaleFilter(options.kind, size)}`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-vframes',
    '1',
    'pipe:1'
  ]
}

export interface FrameSplitter {
  /** Feeds a chunk; returns the complete frames it finished (copies, safe to keep). */
  push(chunk: Uint8Array): Uint8Array[]
}

/** Re-assembles fixed-size frames from arbitrarily split chunks; a trailing partial frame is dropped. */
export function createFrameSplitter(frameBytes: number): FrameSplitter {
  assertPositive('frameBytes', frameBytes)
  let pending = new Uint8Array(0)
  return {
    push(chunk) {
      const joined = new Uint8Array(pending.length + chunk.length)
      joined.set(pending, 0)
      joined.set(chunk, pending.length)
      const frames: Uint8Array[] = []
      let offset = 0
      while (joined.length - offset >= frameBytes) {
        frames.push(joined.slice(offset, offset + frameBytes))
        offset += frameBytes
      }
      pending = joined.slice(offset)
      return frames
    }
  }
}
