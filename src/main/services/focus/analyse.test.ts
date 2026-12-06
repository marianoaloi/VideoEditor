import { describe, expect, it, vi, type Mock } from 'vitest'
import {
  createFocusAnalyser,
  DETECTOR_IDLE_MS,
  segmentsToRanges,
  type FocusAnalyseDeps,
  type FocusAnalyseInput,
  type FocusDetector,
  type FocusLib,
  type FocusLoadedMaloi
} from './analyse'

const maloi = (over: Partial<FocusLoadedMaloi> = {}): FocusLoadedMaloi => ({
  onnxPath: 'C:\\m\\a.onnx',
  focus: [1],
  warnings: [],
  ...over
})

interface FakeDetector extends FocusDetector {
  calls: number
  detect: Mock<FocusDetector['detect']>
}

function fakeDetector(hits: Set<number>): FakeDetector {
  const detector: FakeDetector = {
    kind: 'detector',
    inputSize: 2,
    calls: 0,
    detect: vi.fn<FocusDetector['detect']>(async (frame) => {
      detector.calls += 1
      return hits.has(frame.data[0] ?? -1) ? [{ classId: 1 }] : []
    }),
    dispose: vi.fn(async () => undefined)
  }
  return detector
}

const lib = (loaded: FocusLoadedMaloi, detector: Promise<FocusDetector>): FocusLib => ({
  readMaloi: vi.fn(async () => loaded),
  createDetector: vi.fn(() => detector),
  hasFocusClass: (boxes, focus) => boxes.some((b) => focus.includes(b.classId)),
  groupSegments: vi.fn((samples: { timeSec: number; focus: boolean }[]) => {
    const on = samples.filter((s) => s.focus).map((s) => s.timeSec)
    return on.length === 0 ? [] : [{ startSec: on[0] ?? 0, endSec: (on.at(-1) ?? 0) + 1 }]
  })
})

const deps = (l: FocusLib): FocusAnalyseDeps => ({
  lib: l,
  mtimeMs: async () => 1,
  checkModelPath: async () => undefined
})

/** Frame n carries the value n in its first byte. */
async function* frames(count: number): AsyncGenerator<Uint8Array> {
  for (let n = 0; n < count; n += 1) yield Uint8Array.of(n, 0, 0)
}

const input = (over: Partial<FocusAnalyseInput> = {}): FocusAnalyseInput => ({
  requestId: 'r1',
  maloiPath: 'C:\\m\\a.maloi',
  durationMs: 5000,
  signal: new AbortController().signal,
  onProgress: () => undefined,
  sample: () => frames(5),
  ...over
})

describe('segmentsToRanges', () => {
  it('converts to ms, clamps to the duration and drops empty ranges', () => {
    expect(
      segmentsToRanges(
        [
          { startSec: 1, endSec: 3.4 },
          { startSec: 9, endSec: 12 },
          { startSec: 4, endSec: 4 }
        ],
        10_000
      )
    ).toEqual([
      [1000, 3400],
      [9000, 10000]
    ])
  })
})

describe('createFocusAnalyser', () => {
  it('maps focus seconds to ranges and reports progress', async () => {
    const detector = fakeDetector(new Set([1, 2]))
    const progress: unknown[] = []
    const result = await createFocusAnalyser(deps(lib(maloi(), Promise.resolve(detector)))).analyse(
      input({ onProgress: (p) => progress.push(p) })
    )
    expect(result).toEqual({ outcome: 'done', ranges: [[1000, 3000]] })
    expect(progress.at(-1)).toEqual({ requestId: 'r1', doneSec: 5, totalSec: 5 })
  })

  it('reports noFocusClasses without loading a detector', async () => {
    const l = lib(maloi({ focus: [] }), Promise.resolve(fakeDetector(new Set())))
    const result = await createFocusAnalyser(deps(l)).analyse(input())
    expect(result.outcome).toBe('noFocusClasses')
    expect(l.createDetector).not.toHaveBeenCalled()
  })

  it('returns done with no ranges when nothing is detected', async () => {
    const l = lib(maloi(), Promise.resolve(fakeDetector(new Set())))
    expect(await createFocusAnalyser(deps(l)).analyse(input())).toEqual({
      outcome: 'done',
      ranges: []
    })
  })

  it('caches the detector per maloi path and mtime', async () => {
    const l = lib(maloi(), Promise.resolve(fakeDetector(new Set())))
    const analyser = createFocusAnalyser(deps(l))
    await analyser.analyse(input())
    await analyser.analyse(input())
    expect(l.createDetector).toHaveBeenCalledTimes(1)
    let mtime = 1
    const analyser2 = createFocusAnalyser({ ...deps(l), mtimeMs: async () => mtime })
    await analyser2.analyse(input())
    mtime = 2
    await analyser2.analyse(input())
    expect(l.createDetector).toHaveBeenCalledTimes(3)
  })

  it('does not cache a failed load', async () => {
    const good = fakeDetector(new Set())
    const l = lib(maloi(), Promise.resolve(good))
    vi.mocked(l.createDetector)
      .mockReturnValueOnce(Promise.reject(new Error('bad onnx')))
      .mockReturnValue(Promise.resolve(good))
    const analyser = createFocusAnalyser(deps(l))
    await expect(analyser.analyse(input())).rejects.toThrow(/Could not load the model: bad onnx/)
    expect((await analyser.analyse(input())).outcome).toBe('done')
  })

  it('stops when aborted', async () => {
    const controller = new AbortController()
    const detector = fakeDetector(new Set())
    detector.detect.mockImplementation(async () => {
      detector.calls += 1
      controller.abort()
      return []
    })
    const result = await createFocusAnalyser(deps(lib(maloi(), Promise.resolve(detector)))).analyse(
      input({ signal: controller.signal })
    )
    expect(result).toEqual({ outcome: 'cancelled', ranges: [] })
    expect(detector.calls).toBe(1)
  })

  it('logs the maloi warnings and wraps read errors', async () => {
    const log = vi.fn()
    const l = lib(maloi({ warnings: ['w1'] }), Promise.resolve(fakeDetector(new Set())))
    await createFocusAnalyser({ ...deps(l), log }).analyse(input())
    expect(log).toHaveBeenCalledWith(expect.stringContaining('w1'))
    vi.mocked(l.readMaloi).mockRejectedValueOnce(new Error('syntax'))
    await expect(createFocusAnalyser(deps(l)).analyse(input())).rejects.toThrow(
      /Could not read the .maloi/
    )
  })

  it('rejects an unacceptable model path', async () => {
    const l = lib(maloi(), Promise.resolve(fakeDetector(new Set())))
    const analyser = createFocusAnalyser({
      ...deps(l),
      checkModelPath: async () => {
        throw new Error('UNC')
      }
    })
    await expect(analyser.analyse(input())).rejects.toThrow('UNC')
    expect(l.createDetector).not.toHaveBeenCalled()
  })

  it('maps a load failure to NOT_FOUND only for ENOENT', async () => {
    const l = lib(maloi(), Promise.resolve(fakeDetector(new Set())))
    vi.mocked(l.createDetector).mockReturnValueOnce(
      Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' }))
    )
    await expect(createFocusAnalyser(deps(l)).analyse(input())).rejects.toMatchObject({
      code: 'NOT_FOUND'
    })
    vi.mocked(l.createDetector).mockReturnValueOnce(Promise.reject(new Error('corrupt')))
    await expect(createFocusAnalyser(deps(l)).analyse(input())).rejects.toMatchObject({
      code: 'PROCESS_FAILED'
    })
  })

  describe('idle eviction', () => {
    it('disposes the detector 5 minutes after the last use and reloads on demand', async () => {
      vi.useFakeTimers()
      try {
        const detector = fakeDetector(new Set())
        const l = lib(maloi(), Promise.resolve(detector))
        const analyser = createFocusAnalyser(deps(l))
        await analyser.analyse(input())
        await vi.advanceTimersByTimeAsync(DETECTOR_IDLE_MS - 1000)
        expect(detector.dispose).not.toHaveBeenCalled()
        await analyser.analyse(input()) // a use resets the timer
        await vi.advanceTimersByTimeAsync(DETECTOR_IDLE_MS - 1000)
        expect(detector.dispose).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(2000)
        expect(detector.dispose).toHaveBeenCalledOnce()
        await analyser.analyse(input())
        expect(l.createDetector).toHaveBeenCalledTimes(2)
        await analyser.dispose()
        expect(vi.getTimerCount()).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
