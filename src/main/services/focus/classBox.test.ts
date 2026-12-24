import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../../ipc/errors'
import {
  detectClassBox,
  type ClassBoxDeps,
  type ClassBoxDetection,
  type ClassBoxLib,
  type ClassBoxMaloi
} from './classBox'

const maloi = (over: Partial<ClassBoxMaloi> = {}): ClassBoxMaloi => ({
  onnxPath: 'C:\\m\\a.onnx',
  focus: [1],
  warnings: [],
  ...over
})

const box = (over: Partial<ClassBoxDetection> = {}): ClassBoxDetection => ({
  classId: 1,
  score: 0.5,
  x: 0.25,
  y: 0.25,
  w: 0.5,
  h: 0.5,
  ...over
})

const frame = { data: new Uint8Array(12), width: 100, height: 200 }

function deps(over: { lib?: Partial<ClassBoxLib> } & Partial<Omit<ClassBoxDeps, 'lib'>> = {}): ClassBoxDeps {
  const { lib: libOver, ...rest } = over
  return {
    lib: {
      readMaloi: vi.fn(async () => maloi()),
      createDetector: vi.fn(async () => ({ detect: vi.fn(async () => [box()]) })),
      ...libOver
    },
    decode: vi.fn(async () => frame),
    checkModelPath: vi.fn(async () => undefined),
    ...rest
  }
}

describe('detectClassBox', () => {
  it('scales the single focus-class box into source pixels', async () => {
    const d = deps()
    const rect = await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(rect).toEqual({ x: 25, y: 50, w: 50, h: 100 })
  })

  it('unions every focus-class box into one envelope, ignoring other classes and score', async () => {
    const d = deps({
      lib: {
        createDetector: vi.fn(async () => ({
          detect: vi.fn(async () => [
            box({ classId: 9, score: 0.99, x: 0, y: 0, w: 0.05, h: 0.05 }), // not a focus class: ignored
            box({ classId: 1, score: 0.3, x: 0, y: 0, w: 0.1, h: 0.1 }), // defines the left/top edge
            box({ classId: 1, score: 0.1, x: 0.5, y: 0.5, w: 0.4, h: 0.4 }) // defines the right/bottom edge
          ])
        }))
      }
    })
    const rect = await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(rect).toEqual({ x: 0, y: 0, w: 90, h: 180 })
  })

  it('clamps a box that would overhang the image edge', async () => {
    const d = deps({
      lib: {
        createDetector: vi.fn(async () => ({
          detect: vi.fn(async () => [box({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 })])
        }))
      }
    })
    const rect = await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(rect.x + rect.w).toBeLessThanOrEqual(frame.width)
    expect(rect.y + rect.h).toBeLessThanOrEqual(frame.height)
  })

  it('unions boxes of any class when the .maloi has no "focus" classes', async () => {
    const d = deps({
      lib: {
        readMaloi: vi.fn(async () => maloi({ focus: [] })),
        createDetector: vi.fn(async () => ({
          detect: vi.fn(async () => [
            box({ classId: 9, score: 0.4, x: 0.5, y: 0.5, w: 0.4, h: 0.4 }),
            box({ classId: 1, score: 0.9, x: 0, y: 0, w: 0.1, h: 0.1 })
          ])
        }))
      }
    })
    const rect = await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(rect).toEqual({ x: 0, y: 0, w: 90, h: 180 })
  })

  it('throws NOT_FOUND when nothing detected matches a focus class', async () => {
    const d = deps({
      lib: { createDetector: vi.fn(async () => ({ detect: vi.fn(async () => [box({ classId: 9 })]) })) }
    })
    await expect(detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')).rejects.toMatchObject({
      code: 'NOT_FOUND'
    })
  })

  it('wraps a readMaloi failure as VALIDATION', async () => {
    const d = deps({ lib: { readMaloi: vi.fn(async () => Promise.reject(new Error('bad json'))) } })
    let error: unknown
    try {
      await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    } catch (e: unknown) {
      error = e
    }
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe('VALIDATION')
  })

  it('checks the .maloi model path before loading the detector', async () => {
    const createDetector = vi.fn(async () => ({ detect: vi.fn(async () => [box()]) }))
    const checkModelPath = vi.fn(async () => undefined)
    const d = deps({ lib: { createDetector }, checkModelPath })
    await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(checkModelPath).toHaveBeenCalledWith('C:\\m\\a.onnx')
    expect(checkModelPath.mock.invocationCallOrder[0]).toBeLessThan(
      createDetector.mock.invocationCallOrder[0] ?? Infinity
    )
  })

  it('forwards .maloi warnings to the logger', async () => {
    const log = vi.fn()
    const d = deps({ lib: { readMaloi: vi.fn(async () => maloi({ warnings: ['skipping group "x"'] })) }, log })
    await detectClassBox(d, 'C:\\img.jpg', 'C:\\m\\a.maloi')
    expect(log).toHaveBeenCalledWith(expect.stringContaining('skipping group "x"'))
  })
})
