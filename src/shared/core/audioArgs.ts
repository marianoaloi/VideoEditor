/**
 * Pure ffmpeg argv builder for the Sound Cutter: cut (one output per range) and concat (one
 * combined output) of an audio file. Unlike `ffmpegArgs.ts` there is no encoder ladder, no crop/
 * scale/eq and no hwaccel: one deterministic re-encode per range. `-vn` drops any embedded cover
 * art / video stream so the output is audio-only.
 *
 * Output naming: `outputBase()` strips the source extension, so cutting `song.mp3` writes
 * `song.0.mp3`, `song.1.mp3`, ... and concat writes `song.mp3` (never overwriting the source: the
 * runner promotes parts through `promotePart`, which gives a `name (n).mp3` collision name
 * instead of replacing an existing file).
 */
import { basename, extname } from './paths'
import type { Range } from '../domain/job'

export interface AudioFfmpegStep {
  readonly kind: 'cut' | 'concat'
  /** Without the executable and without the runner prefix. `-y` is last. */
  readonly argv: string[]
  readonly output: string
  /** Duration of this step's output in ms; `null` when unknown. */
  readonly expectedMs: number | null
}

/** Thrown for jobs that cannot be turned into commands (unsupported extension, no ranges). */
export class AudioArgsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AudioArgsError'
  }
}

interface AudioCodec {
  readonly codec: string
  readonly extraArgs: readonly string[]
}

const CODEC_BY_EXT: Readonly<Record<string, AudioCodec>> = {
  '.mp3': { codec: 'libmp3lame', extraArgs: ['-b:a', '192k'] },
  '.wav': { codec: 'pcm_s16le', extraArgs: [] },
  '.flac': { codec: 'flac', extraArgs: [] },
  '.ogg': { codec: 'libvorbis', extraArgs: ['-b:a', '192k'] },
  '.oga': { codec: 'libvorbis', extraArgs: ['-b:a', '192k'] },
  '.opus': { codec: 'libopus', extraArgs: ['-b:a', '128k'] },
  '.m4a': { codec: 'aac', extraArgs: ['-b:a', '192k'] },
  '.aac': { codec: 'aac', extraArgs: ['-b:a', '192k'] },
  '.wma': { codec: 'wmav2', extraArgs: ['-b:a', '192k'] }
}

/** Throws `AudioArgsError` for an extension the Sound Cutter does not know how to re-encode. */
export function audioCodecForExtension(ext: string): AudioCodec {
  const codec = CODEC_BY_EXT[ext.toLowerCase()]
  if (codec === undefined) {
    throw new AudioArgsError(`Cutting is not supported for "${ext}" files`)
  }
  return codec
}

/** `C:\music\song.mp3` -> `C:\music\song` (strips exactly the last extension). */
export function outputBase(inputPath: string): string {
  const ext = extname(inputPath)
  return ext === '' ? inputPath : inputPath.slice(0, -ext.length)
}

function seekArgs(startMs: number, endMs: number): string[] {
  return ['-ss', `${startMs}ms`, '-t', `${endMs - startMs}ms`]
}

function cutStep(
  inputPath: string,
  base: string,
  ext: string,
  codec: AudioCodec,
  index: number,
  range: Range
): AudioFfmpegStep {
  const start = Math.min(range[0], range[1])
  const end = Math.max(range[0], range[1])
  const output = `${base}.${index}${ext}`
  const argv = [
    '-loglevel',
    'error',
    '-i',
    inputPath,
    ...seekArgs(start, end),
    '-vn',
    '-map',
    '0:a:0',
    '-c:a',
    codec.codec,
    ...codec.extraArgs,
    output,
    '-y'
  ]
  return { kind: 'cut', argv, output, expectedMs: end - start }
}

function concatStep(
  parts: readonly AudioFfmpegStep[],
  base: string,
  ext: string,
  codec: AudioCodec
): AudioFfmpegStep {
  const inputArgs = parts.flatMap((part) => ['-i', part.output])
  const graph = `${parts.map((_, i) => `[${i}:a]`).join('')}concat=n=${parts.length}:v=0:a=1[a0]`
  const output = `${base}${ext}`
  const argv = [
    '-loglevel',
    'error',
    ...inputArgs,
    '-filter_complex',
    graph,
    '-map',
    '[a0]',
    '-c:a',
    codec.codec,
    ...codec.extraArgs,
    output,
    '-y'
  ]
  const total = parts.reduce<number | null>(
    (sum, part) => (sum === null || part.expectedMs === null ? null : sum + part.expectedMs),
    0
  )
  return { kind: 'concat', argv, output, expectedMs: total }
}

export interface BuildAudioStepsOptions {
  readonly inputPath: string
  readonly ranges: readonly Range[]
  /** `false` (cut): one output per range. `true` (concat): the ranges joined into one output. */
  readonly concat: boolean
}

/** The commands to run, in order. Cut: one `cut` step per range. Concat: those, then one `concat`. */
export function buildAudioSteps(options: BuildAudioStepsOptions): AudioFfmpegStep[] {
  if (options.ranges.length === 0) {
    throw new AudioArgsError('Add at least one range before processing')
  }
  const ext = extname(options.inputPath).toLowerCase()
  const codec = audioCodecForExtension(ext)
  const base = outputBase(options.inputPath)
  const cuts = options.ranges.map((range, index) => cutStep(options.inputPath, base, ext, codec, index, range))
  if (!options.concat) return cuts
  return [...cuts, concatStep(cuts, base, ext, codec)]
}

/** Output file NAMES (not paths) the UI shows before processing: cut, one per range; concat, one. */
export function audioOutputNames(inputPath: string, rangeCount: number, concat: boolean): string[] {
  const ext = extname(inputPath).toLowerCase()
  const name = basename(outputBase(inputPath))
  if (concat) return rangeCount > 0 ? [`${name}${ext}`] : []
  return Array.from({ length: rangeCount }, (_, i) => `${name}.${i}${ext}`)
}
