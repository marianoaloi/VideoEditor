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

export interface FocusFrameAtOptions {
  inputSize: number
  kind: DetectorKind
  atSec: number
  signal: AbortSignal
}

export interface FocusQuickFindInput {
  /** One frame at `atSec`, or `null` past the end of the video. */
  readonly frameAt: (options: FocusFrameAtOptions) => Promise<Uint8Array | null>
  readonly requestId: string
  readonly maloiPath: string
  readonly durationMs: number
  readonly signal: AbortSignal
  readonly onProgress: (progress: FocusProgress) => void
}

export interface FocusQuickFindResult {
  readonly outcome: FocusOutcome
  /** `null` unless `outcome` is `done` and a focus second was found. */
  readonly range: Range | null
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
  quickFind(input: FocusQuickFindInput): Promise<FocusQuickFindResult>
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

  /** Loads the `.maloi`, checks the model path and returns its cached detector; `null` means
   *  the model has no `focus` classes (the caller reports `noFocusClasses`). */
  const prepareDetector = async (
    maloiPath: string
  ): Promise<{ detector: FocusDetector; focus: number[] } | null> => {
    const maloi = await deps.lib.readMaloi(maloiPath).catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause)
      throw appError('VALIDATION', `Could not read the .maloi file: ${message}`, {
        path: maloiPath
      })
    })
    for (const warning of maloi.warnings) deps.log?.(`[focus] ${maloiPath}: ${warning}`)
    if (maloi.focus.length === 0) return null
    await deps.checkModelPath(maloi.onnxPath)
    const [maloiMtime, onnxMtime] = await Promise.all([
      deps.mtimeMs(maloiPath),
      deps.mtimeMs(maloi.onnxPath)
    ])
    const key = `${maloiPath}|${maloiMtime}|${maloi.onnxPath}|${onnxMtime}`
    const detector = await detectorFor(key, maloi)
    return { detector, focus: maloi.focus }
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
    const prepared = await prepareDetector(input.maloiPath)
    if (prepared === null) return { outcome: 'noFocusClasses', ranges: [] }
    const samples = await scan(prepared.detector, prepared.focus, input)
    if (samples === null) return { outcome: 'cancelled', ranges: [] }
    const segments = deps.lib.groupSegments(samples, {
      stepSec: FOCUS_STEP_SEC,
      toleranceSec: FOCUS_TOLERANCE_SEC,
      durationSec: input.durationMs / 1000
    })
    return { outcome: 'done', ranges: segmentsToRanges(segments, input.durationMs) }
  }

  /**
   * Fast single-range search (key K): scans forward from second 0 for the first focus second
   * (the start), then backward from the last second for the last one (the end) — one contiguous
   * range, even across internal gaps, without analysing the seconds in between.
   */
  const quickFind = async (input: FocusQuickFindInput): Promise<FocusQuickFindResult> => {
    const prepared = await prepareDetector(input.maloiPath)
    if (prepared === null) return { outcome: 'noFocusClasses', range: null }
    const { detector, focus } = prepared
    const totalSec = Math.max(0, Math.ceil(input.durationMs / 1000) - 1)
    const totalFrames = totalSec + 1
    let checked = 0

    /** `null` means the seek landed past the end of the video. */
    const isFocusAt = async (atSec: number): Promise<boolean | null> => {
      const data = await input.frameAt({
        inputSize: detector.inputSize,
        kind: detector.kind,
        atSec,
        signal: input.signal
      })
      checked += 1
      input.onProgress({
        requestId: input.requestId,
        doneSec: Math.min(checked, totalFrames),
        totalSec: totalFrames
      })
      if (data === null) return null
      const frame = { data, width: detector.inputSize, height: detector.inputSize }
      const boxes = await detector.detect(frame).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : String(cause)
        throw appError('INTERNAL', `Detection failed at ${atSec}s: ${message}`)
      })
      return deps.lib.hasFocusClass(boxes, focus)
    }

    let start: number | null = null
    for (let sec = 0; sec <= totalSec; sec += 1) {
      if (input.signal.aborted) return { outcome: 'cancelled', range: null }
      const focusHere = await isFocusAt(sec)
      if (input.signal.aborted) return { outcome: 'cancelled', range: null }
      if (focusHere === null) break
      if (focusHere) {
        start = sec
        break
      }
    }
    if (start === null) return { outcome: 'done', range: null }

    let end = start
    for (let sec = totalSec; sec > start; sec -= 1) {
      if (input.signal.aborted) return { outcome: 'cancelled', range: null }
      const focusHere = await isFocusAt(sec)
      if (input.signal.aborted) return { outcome: 'cancelled', range: null }
      if (focusHere === true) {
        end = sec
        break
      }
    }
    const [range] = segmentsToRanges([{ startSec: start, endSec: end + 1 }], input.durationMs)
    return { outcome: 'done', range: range ?? null }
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
    async quickFind(input) {
      clearIdle()
      try {
        return await quickFind(input)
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
