import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { InferenceEngine, RawDetection } from './engine'
import { predictImage } from './predict'

let base: string

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'recognition-predict-'))
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

function stubEngine(detections: RawDetection[]): InferenceEngine {
  return { inputSize: 640, predict: async () => detections }
}

describe('predictImage', () => {
  it('turns the engine detections into normalised, NMS-filtered Box[]', async () => {
    const file = path.join(base, 'a.png')
    await sharp({ create: { width: 640, height: 640, channels: 3, background: '#336699' } })
      .png()
      .toFile(file)
    const engine = stubEngine([
      { classId: 0, confidence: 0.9, cx: 320, cy: 320, w: 64, h: 64 },
      { classId: 0, confidence: 0.4, cx: 322, cy: 322, w: 64, h: 64 } // near-duplicate, lower score
    ])
    const boxes = await predictImage(engine, file)
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({ classId: 0, confidence: 0.9, source: 'ai' })
    expect(boxes[0].cx).toBeCloseTo(0.5, 1)
    expect(boxes[0].cy).toBeCloseTo(0.5, 1)
  })

  it('is empty when the engine finds nothing', async () => {
    const file = path.join(base, 'b.png')
    await sharp({ create: { width: 100, height: 100, channels: 3, background: '#000000' } })
      .png()
      .toFile(file)
    const boxes = await predictImage(stubEngine([]), file)
    expect(boxes).toEqual([])
  })
})
