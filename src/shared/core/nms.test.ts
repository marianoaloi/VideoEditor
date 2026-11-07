import { describe, expect, it } from 'vitest'
import type { Box } from '../domain/recognition'
import { nonMaxSuppression } from './nms'

function box(partial: Partial<Box>): Box {
  return {
    id: 'b',
    classId: 0,
    cx: 0.5,
    cy: 0.5,
    w: 0.2,
    h: 0.2,
    confidence: 0.9,
    source: 'ai',
    ...partial
  }
}

describe('nonMaxSuppression', () => {
  it('keeps only the highest-confidence box among heavily overlapping detections', () => {
    const detections = [
      box({ id: 'low', confidence: 0.5 }),
      box({ id: 'high', confidence: 0.95 }),
      box({ id: 'mid', confidence: 0.7 })
    ]
    expect(nonMaxSuppression(detections).map((b) => b.id)).toEqual(['high'])
  })

  it('keeps non-overlapping detections of the same class', () => {
    const detections = [
      box({ id: 'left', cx: 0.1, cy: 0.1, confidence: 0.9 }),
      box({ id: 'right', cx: 0.9, cy: 0.9, confidence: 0.8 })
    ]
    const kept = nonMaxSuppression(detections).map((b) => b.id)
    expect(kept.sort()).toEqual(['left', 'right'])
  })

  it('suppresses independently per class: overlapping boxes of different classes both survive', () => {
    const detections = [
      box({ id: 'a', classId: 0, confidence: 0.9 }),
      box({ id: 'b', classId: 1, confidence: 0.8 })
    ]
    const kept = nonMaxSuppression(detections).map((b) => b.id)
    expect(kept.sort()).toEqual(['a', 'b'])
  })

  it('a higher IoU threshold keeps boxes that would otherwise be suppressed', () => {
    const a = box({ id: 'a', cx: 0.5, cy: 0.5, w: 0.3, h: 0.3, confidence: 0.9 })
    const b = box({ id: 'b', cx: 0.55, cy: 0.5, w: 0.3, h: 0.3, confidence: 0.8 })
    expect(
      nonMaxSuppression([a, b], 0.9)
        .map((x) => x.id)
        .sort()
    ).toEqual(['a', 'b'])
    expect(nonMaxSuppression([a, b], 0.1).map((x) => x.id)).toEqual(['a'])
  })

  it('is empty for no detections', () => {
    expect(nonMaxSuppression([])).toEqual([])
  })
})
