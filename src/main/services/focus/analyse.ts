/**
 * The focus-class analysis: .maloi -> detector (cached) -> one frame per second -> seconds with a
 * `focus` class -> groups with a tolerance -> cut ranges in ms. The library and ffmpeg are
 * injected so this file is testable without models or ffmpeg.
 */
import type { Range } from '@shared/domain/job'
import type { DetectorKind } from '@shared/core/focusSampler'
import {
  FOCUS_STEP_SEC,
  FOCUS_TOLERANCE_SEC,
  type FocusOutcome,
  type FocusProgress
} from '@shared/domain/focus'
import { appError } from '../../ipc/errors'

// ---- the part of @maloi/media-library this service uses (structural; see library.ts) ----------
export interface FocusFrame {
  data: Uint8Array
  width: number
  height: number
}
export interface FocusBox {
  classId: number
}
export interface FocusDetector {
  readonly kind: DetectorKind
  readonly inputSize: number
  detect(frame: FocusFrame): Promise<FocusBox[]>
  dispose(): Promise<void>
}
export interface FocusLoadedMaloi {
  readonly onnxPath: string
  readonly focus: number[]
  readonly warnings: string[]
}
export interface FocusSegment {
  startSec: number
  endSec: number
}
export interface FocusLib {
  readMaloi(maloiPath: string): Promise<FocusLoadedMaloi>
  createDetector(maloi: FocusLoadedMaloi): Promise<FocusDetector>
  hasFocusClass(boxes: FocusBox[], focus: number[]): boolean
  groupSegments(
    samples: { timeSec: number; focus: boolean }[],
    options: { stepSec: number; toleranceSec: number; durationSec?: number }
  ): FocusSegment[]
}

export interface FocusAnalyseDeps {
  readonly lib: FocusLib
  /** mtime of a file in ms (cache key); rejects when the file is missing. */
  mtimeMs(file: string): Promise<number>
  /** Throws when the model path inside the .maloi is not acceptable. */
  checkModelPath(onnxPath: string): Promise<void>
  log?(message: string): void
}

export interface FocusSampleOptions {
  inputSize: number
  kind: DetectorKind
  stepSec: number
  signal: AbortSignal
}

export interface FocusAnalyseInput {
  /** Frames of the video being analysed (frame n = second n). */
  readonly sample: (options: FocusSampleOptions) => AsyncIterable<Uint8Array>
  readonly requestId: string
  readonly maloiPath: string
  readonly durationMs: number
  readonly signal: AbortSignal
  readonly onProgress: (progress: FocusProgress) => void
}

export interface FocusAnalysis {
  readonly outcome: FocusOutcome
  readonly ranges: Range[]
}

const PROGRESS_INTERVAL_MS = 100
/** An unused detector (and its ONNX session) is released after this long. */
export const DETECTOR_IDLE_MS = 5 * 60_000

/** Segments in seconds -> ranges in ms, clamped to the duration; empty ranges are dropped. */
export function segmentsToRanges(segments: readonly FocusSegment[], durationMs: number): Range[] {
  const ranges: Range[] = []
  for (const segment of segments) {
    const start = Math.max(0, Math.round(segment.startSec * 1000))
    const end = Math.min(durationMs, Math.round(segment.endSec * 1000))
    if (start < end) ranges.push([start, end])
  }
  return ranges
}

export interface FocusAnalyser {
  analyse(input: FocusAnalyseInput): Promise<FocusAnalysis>
  dispose(): Promise<void>
}

export function createFocusAnalyser(deps: FocusAnalyseDeps): FocusAnalyser {
  let cached: { key: string; detector: Promise<FocusDetector> } | null = null

  const evict = async (): Promise<void> => {
    const old = cached
    cached = null
    if (old === null) return
    const detector = await old.detector.catch(() => null)
    await detector?.dispose().catch(() => undefined)
  }

  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const clearIdle = (): void => {
    if (idleTimer !== null) clearTimeout(idleTimer)
    idleTimer = null
  }
  const armIdle = (): void => {
    clearIdle()
    idleTimer = setTimeout(() => {
      idleTimer = null
      void evict()
    }, DETECTOR_IDLE_MS)
    idleTimer.unref()
  }

  const detectorFor = async (key: string, maloi: FocusLoadedMaloi): Promise<FocusDetector> => {
    if (cached?.key !== key) {
      await evict()
      const detector = deps.lib.createDetector(maloi)
      const entry = { key, detector }
      cached = entry
      // A failed load must not stay cached: the next L retries.
      detector.catch(() => {
        if (cached === entry) cached = null
      })
    }
    const current = cached
    if (current === null) throw appError('INTERNAL', 'The model was released while loading')
    try {
      return await current.detector
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      const missing =
        typeof cause === 'object' && cause !== null && Reflect.get(cause, 'code') === 'ENOENT'
      throw appError(
        missing ? 'NOT_FOUND' : 'PROCESS_FAILED',
        `Could not load the model: ${message}`,
        {
          path: maloi.onnxPath
        }
      )
    }
  }

  const scan = async (
    detector: FocusDetector,
    focus: number[],
    input: FocusAnalyseInput
  ): Promise<{ timeSec: number; focus: boolean }[] | null> => {
    const totalSec = Math.ceil(input.durationMs / 1000)
    const samples: { timeSec: number; focus: boolean }[] = []
    let lastEmit = 0
    const frames = input.sample({
      inputSize: detector.inputSize,
      kind: detector.kind,
      stepSec: FOCUS_STEP_SEC,
      signal: input.signal
    })
    for await (const data of frames) {
      if (input.signal.aborted) return null
      const frame = { data, width: detector.inputSize, height: detector.inputSize }
      const boxes = await detector.detect(frame).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : String(cause)
        throw appError('INTERNAL', `Detection failed at ${samples.length}s: ${message}`)
      })
      samples.push({
        timeSec: samples.length * FOCUS_STEP_SEC,
        focus: deps.lib.hasFocusClass(boxes, focus)
      })
      const now = Date.now()
      if (now - lastEmit >= PROGRESS_INTERVAL_MS) {
        lastEmit = now
        input.onProgress({ requestId: input.requestId, doneSec: samples.length, totalSec })
      }
    }
    if (input.signal.aborted) return null
    input.onProgress({ requestId: input.requestId, doneSec: totalSec, totalSec })
    return samples
  }

  const analyse = async (input: FocusAnalyseInput): Promise<FocusAnalysis> => {
    const maloi = await deps.lib.readMaloi(input.maloiPath).catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause)
      throw appError('VALIDATION', `Could not read the .maloi file: ${message}`, {
        path: input.maloiPath
      })
    })
    for (const warning of maloi.warnings) deps.log?.(`[focus] ${input.maloiPath}: ${warning}`)
    if (maloi.focus.length === 0) return { outcome: 'noFocusClasses', ranges: [] }
    await deps.checkModelPath(maloi.onnxPath)
    const [maloiMtime, onnxMtime] = await Promise.all([
      deps.mtimeMs(input.maloiPath),
      deps.mtimeMs(maloi.onnxPath)
    ])
    const key = `${input.maloiPath}|${maloiMtime}|${maloi.onnxPath}|${onnxMtime}`
    const detector = await detectorFor(key, maloi)
    const samples = await scan(detector, maloi.focus, input)
    if (samples === null) return { outcome: 'cancelled', ranges: [] }
    const segments = deps.lib.groupSegments(samples, {
      stepSec: FOCUS_STEP_SEC,
      toleranceSec: FOCUS_TOLERANCE_SEC,
      durationSec: input.durationMs / 1000
    })
    return { outcome: 'done', ranges: segmentsToRanges(segments, input.durationMs) }
  }

  return {
    async analyse(input) {
      clearIdle()
      try {
        return await analyse(input)
      } finally {
        if (cached !== null) armIdle()
      }
    },
    async dispose() {
      clearIdle()
      await evict()
    }
  }
}
