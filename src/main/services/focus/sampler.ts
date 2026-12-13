/**
 * Streams one RGB24 frame per second out of ffmpeg. Backpressure comes from consuming stdout with
 * `for await` (the pipe is paused while the caller is inferring); `signal` or an early `return`
 * of the consumer kills ffmpeg.
 */
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process'
import {
  buildFocusFrameArgs,
  buildFocusSamplerArgs,
  createFrameSplitter,
  frameByteLength
} from '@shared/core/focusSampler'
import type { DetectorKind } from '@shared/core/focusSampler'
import { appError } from '../../ipc/errors'
import { killProcessTree } from '../process/run'

export type SpawnFn = (command: string, args: readonly string[]) => ChildProcess

export interface SampleOptions {
  readonly ffmpegPath: string
  readonly videoPath: string
  readonly inputSize: number
  readonly kind: DetectorKind
  readonly stepSec: number
  readonly signal?: AbortSignal
  /** Injectable for tests. */
  readonly spawn?: SpawnFn
}

const STDERR_TAIL = 2000

const defaultSpawn: SpawnFn = (command, args) =>
  nodeSpawn(command, [...args], {
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32', // own process group, so the tree kill reaches ffmpeg shims
    stdio: ['ignore', 'pipe', 'pipe']
  })

function watchExit(child: ChildProcess): Promise<{ code: number | null; error?: Error }> {
  return new Promise((resolve) => {
    child.once('error', (error: Error) => resolve({ code: null, error }))
    child.once('close', (code: number | null) => resolve({ code }))
  })
}

/** Yields frames of `inputSize * inputSize * 3` bytes; frame n is second `n * stepSec`. */
export async function* sampleFrames(options: SampleOptions): AsyncGenerator<Uint8Array> {
  const args = buildFocusSamplerArgs(options)
  const child = (options.spawn ?? defaultSpawn)(options.ffmpegPath, args)
  const exit = watchExit(child)
  let stderr = ''
  child.stderr?.on('data', (data: Buffer) => {
    stderr = (stderr + data.toString('utf8')).slice(-STDERR_TAIL)
  })
  const kill = (): void => {
    if ((child.exitCode ?? null) !== null || (child.signalCode ?? null) !== null) return
    // The whole tree: a PATH shim (e.g. Chocolatey) would otherwise leave the real ffmpeg running.
    if (child.pid === undefined) child.kill()
    else killProcessTree(child)
  }
  const onAbort = (): void => kill()
  options.signal?.addEventListener('abort', onAbort, { once: true })
  if (options.signal?.aborted === true) kill()

  const splitter = createFrameSplitter(frameByteLength(options.inputSize))
  let finished = false
  try {
    if (child.stdout === null) throw appError('INTERNAL', 'ffmpeg has no output pipe')
    for await (const chunk of child.stdout as AsyncIterable<Uint8Array>) {
      for (const frame of splitter.push(chunk)) {
        if (options.signal?.aborted === true) return // buffered frames are dropped at once
        yield frame
      }
    }
    finished = true
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
    if (!finished) kill()
  }
  const { code, error } = await exit
  if (options.signal?.aborted === true) return
  if (error !== undefined) {
    throw appError('PROCESS_FAILED', `Could not start ffmpeg: ${error.message}`)
  }
  if (code !== 0) {
    throw appError(
      'PROCESS_FAILED',
      `ffmpeg failed while sampling the video (exit ${String(code)})`,
      {
        stderr: stderr.trim()
      }
    )
  }
}

export interface FrameAtOptions {
  readonly ffmpegPath: string
  readonly videoPath: string
  readonly inputSize: number
  readonly kind: DetectorKind
  readonly atSec: number
  readonly signal?: AbortSignal
  /** Injectable for tests. */
  readonly spawn?: SpawnFn
}

/** One RGB24 `inputSize x inputSize x 3` frame at `atSec`, or `null` past the end of the video. */
export async function sampleFrameAt(options: FrameAtOptions): Promise<Uint8Array | null> {
  const args = buildFocusFrameArgs(options)
  const child = (options.spawn ?? defaultSpawn)(options.ffmpegPath, args)
  const exit = watchExit(child)
  let stderr = ''
  child.stderr?.on('data', (data: Buffer) => {
    stderr = (stderr + data.toString('utf8')).slice(-STDERR_TAIL)
  })
  const kill = (): void => {
    if ((child.exitCode ?? null) !== null || (child.signalCode ?? null) !== null) return
    if (child.pid === undefined) child.kill()
    else killProcessTree(child)
  }
  const onAbort = (): void => kill()
  options.signal?.addEventListener('abort', onAbort, { once: true })
  if (options.signal?.aborted === true) kill()

  const needed = frameByteLength(options.inputSize)
  const chunks: Uint8Array[] = []
  let total = 0
  let finished = false
  try {
    if (child.stdout === null) throw appError('INTERNAL', 'ffmpeg has no output pipe')
    for await (const chunk of child.stdout as AsyncIterable<Uint8Array>) {
      if (options.signal?.aborted === true) return null
      chunks.push(chunk)
      total += chunk.length
    }
    finished = true
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
    if (!finished) kill()
  }
  const { code, error } = await exit
  if (options.signal?.aborted === true) return null
  if (total < needed) {
    if (error !== undefined) {
      throw appError('PROCESS_FAILED', `Could not start ffmpeg: ${error.message}`)
    }
    if (code !== 0) {
      throw appError('PROCESS_FAILED', `ffmpeg failed while sampling a frame (exit ${String(code)})`, {
        stderr: stderr.trim()
      })
    }
    return null // the seek landed past the end of the video: no frame to decode
  }
  const joined = new Uint8Array(needed)
  let offset = 0
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, needed - offset)
    joined.set(chunk.subarray(0, take), offset)
    offset += take
    if (offset >= needed) break
  }
  return joined
}
