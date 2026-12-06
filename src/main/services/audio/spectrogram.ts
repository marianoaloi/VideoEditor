/**
 * Spectrogram PNG for the Sound Cutter (`ffmpeg -lavfi showspectrumpic`): the whole file, linearly
 * across the image width, so the renderer can overlay the range slider directly on top of it.
 * Cached by path + size + mtime, so reopening the same (unchanged) file skips ffmpeg.
 */
import { createHash } from 'node:crypto'
import { mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '../../ipc/errors'
import { isSuccess, run } from '../process/run'

export const DEFAULT_SPECTROGRAM_WIDTH = 1600
export const DEFAULT_SPECTROGRAM_HEIGHT = 300

export interface SpectrogramOptions {
  readonly ffmpegPath: string
  readonly inputPath: string
  /** Directory the PNGs are cached in; the caller ensures it is on the `media://` allowlist. */
  readonly cacheDir: string
  readonly widthPx?: number
  readonly heightPx?: number
  readonly signal?: AbortSignal
}

export interface SpectrogramResult {
  readonly imagePath: string
}

function cacheKey(inputPath: string, mtimeMs: number, sizeBytes: number, width: number, height: number): string {
  return createHash('sha1').update(`${inputPath}|${mtimeMs}|${sizeBytes}|${width}x${height}`).digest('hex')
}

async function cachedFile(imagePath: string): Promise<boolean> {
  try {
    const info = await stat(imagePath)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

/** Renders (or reuses) the spectrogram PNG. Throws `PROCESS_FAILED` / `CANCELLED`. */
export async function generateSpectrogram(options: SpectrogramOptions): Promise<SpectrogramResult> {
  const width = options.widthPx ?? DEFAULT_SPECTROGRAM_WIDTH
  const height = options.heightPx ?? DEFAULT_SPECTROGRAM_HEIGHT
  const source = await stat(options.inputPath)
  await mkdir(options.cacheDir, { recursive: true })
  const key = cacheKey(options.inputPath, source.mtimeMs, source.size, width, height)
  const imagePath = path.join(options.cacheDir, `${key}.png`)
  if (await cachedFile(imagePath)) return { imagePath }

  const result = await run({
    command: options.ffmpegPath,
    args: [
      '-loglevel',
      'error',
      '-i',
      options.inputPath,
      '-lavfi',
      `showspectrumpic=s=${width}x${height}:legend=0`,
      '-frames:v',
      '1',
      imagePath,
      '-y'
    ],
    timeoutMs: 120_000,
    ...(options.signal === undefined ? {} : { signal: options.signal })
  })
  if (result.status === 'cancelled') {
    throw new AppError('CANCELLED', 'Cancelled', { path: options.inputPath })
  }
  if (!isSuccess(result)) {
    throw new AppError(
      'PROCESS_FAILED',
      result.stderr.trim() || 'ffmpeg could not draw the spectrogram',
      { path: options.inputPath, exitCode: result.exitCode }
    )
  }
  return { imagePath }
}
