// Edge cases of focus seconds -> cut ranges (tester), through the analyser with the REAL
// @maloi/media-library grouping (via library.ts) and a fake detector: frame n carries n in byte 0.
import { describe, expect, it, vi } from 'vitest'
import { FOCUS_STEP_SEC, FOCUS_TOLERANCE_SEC } from '@shared/domain/focus'
import { createFocusAnalyser, segmentsToRanges, type FocusDetector, type FocusLib } from './analyse'
import { mediaLibrary } from './library'

const FOCUS_CLASS = 1
const OTHER_CLASS = 0

function libFor(focusSeconds: readonly number[], detected: 'focus' | 'other' = 'focus'): FocusLib {
  const hits = new Set(focusSeconds)
  const detector: FocusDetector = {
    kind: 'detector',
    inputSize: 1,
    detect: async (frame) => {
      const second = frame.data[0] ?? -1
      if (!hits.has(second)) return [{ classId: OTHER_CLASS }]
      return [{ classId: detected === 'focus' ? FOCUS_CLASS : OTHER_CLASS }]
    },
    dispose: async () => undefined
  }
  return {
    ...mediaLibrary,
    readMaloi: vi.fn(async () => ({ onnxPath: 'C:\\m\\a.onnx', focus: [FOCUS_CLASS], warnings: [] })),
    createDetector: vi.fn(async () => detector)
  }
}

async function* frames(count: number): AsyncGenerator<Uint8Array> {
  for (let n = 0; n < count; n += 1) yield Uint8Array.of(n, 0, 0)
}

async function rangesFor(focusSeconds: number[], durationMs: number, frameCount?: number) {
  const analyser = createFocusAnalyser({
    lib: libFor(focusSeconds),
    mtimeMs: async () => 1,
    checkModelPath: async () => undefined
  })
  const result = await analyser.analyse({
    sample: () => frames(frameCount ?? Math.ceil(durationMs / 1000)),
    requestId: 'r',
    maloiPath: 'C:\\m\\a.maloi',
    durationMs,
    signal: new AbortController().signal,
    onProgress: () => undefined
  })
  expect(result.outcome).toBe('done')
  return result.ranges
}

describe('focus grouping as used by key L (real library, 1 frame/s, 5 s tolerance)', () => {
  it('uses a 1 s step and a 5 s tolerance', () => {
    expect(FOCUS_STEP_SEC).toBe(1)
    expect(FOCUS_TOLERANCE_SEC).toBe(5)
  })

  it('exactly 5 seconds without focus between two focus seconds merges', async () => {
    expect(await rangesFor([2, 8], 20_000)).toEqual([[2000, 9000]])
  })

  it('6 seconds without focus splits', async () => {
    expect(await rangesFor([2, 9], 20_000)).toEqual([
      [2000, 3000],
      [9000, 10_000]
    ])
  })

  it('a single focus second gives a 1 s range; second 0 starts at 0', async () => {
    expect(await rangesFor([7], 20_000)).toEqual([[7000, 8000]])
    expect(await rangesFor([0], 20_000)).toEqual([[0, 1000]])
  })

  it('no focus second gives no range (outcome still done)', async () => {
    expect(await rangesFor([], 20_000)).toEqual([])
  })

  it('a detected class that is not a focus class does not count', async () => {
    const analyser = createFocusAnalyser({
      lib: libFor([1, 2, 3], 'other'),
      mtimeMs: async () => 1,
      checkModelPath: async () => undefined
    })
    const result = await analyser.analyse({
      sample: () => frames(5),
      requestId: 'r',
      maloiPath: 'C:\\m\\a.maloi',
      durationMs: 5000,
      signal: new AbortController().signal,
      onProgress: () => undefined
    })
    expect(result).toEqual({ outcome: 'done', ranges: [] })
  })

  it('the last range is clamped to a fractional duration', async () => {
    // 16 frames (0..15) for 15.4 s; focus at 2, 8 (merge) and 15 (split, clamped).
    expect(await rangesFor([2, 8, 15], 15_400)).toEqual([
      [2000, 9000],
      [15_000, 15_400]
    ])
  })

  it('an extra frame at the very end (ffmpeg rounding) gives no zero-length range', async () => {
    // 4 frames for a 3.0 s video: frame 3 sits at the duration; alone it is dropped.
    expect(await rangesFor([3], 3000, 4)).toEqual([])
    // Merged with an earlier one, the range ends at the duration, not past it.
    expect(await rangesFor([1, 3], 3000, 4)).toEqual([[1000, 3000]])
  })

  it('a focus run over the whole video is one range [0, duration]', async () => {
    expect(await rangesFor([0, 1, 2, 3, 4, 5], 5600)).toEqual([[0, 5600]])
  })
})

describe('segmentsToRanges edge cases', () => {
  it('rounds to whole ms and drops ranges that end up empty after clamping', () => {
    expect(segmentsToRanges([{ startSec: 0.0004, endSec: 0.0006 }], 10_000)).toEqual([[0, 1]])
    expect(segmentsToRanges([{ startSec: 5, endSec: 6 }], 5000)).toEqual([])
    expect(segmentsToRanges([{ startSec: -1, endSec: 1 }], 5000)).toEqual([[0, 1000]])
  })
})
