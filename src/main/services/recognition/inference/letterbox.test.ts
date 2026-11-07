import { describe, expect, it } from 'vitest'
import { computeLetterbox, deletterboxToBox } from './letterbox'

describe('computeLetterbox', () => {
  it('scales a wider-than-tall image to fit the target, padding top/bottom', () => {
    const geometry = computeLetterbox(640, 320, 640)
    expect(geometry).toMatchObject({
      scale: 1,
      resizedWidth: 640,
      resizedHeight: 320,
      padX: 0,
      padY: 160
    })
  })

  it('scales a taller-than-wide image to fit the target, padding left/right', () => {
    const geometry = computeLetterbox(320, 640, 640)
    expect(geometry).toMatchObject({
      scale: 1,
      resizedWidth: 320,
      resizedHeight: 640,
      padY: 0,
      padX: 160
    })
  })

  it('downscales a larger image proportionally', () => {
    const geometry = computeLetterbox(1280, 640, 640)
    expect(geometry.scale).toBeCloseTo(0.5)
    expect(geometry).toMatchObject({ resizedWidth: 640, resizedHeight: 320, padY: 160 })
  })
})

describe('deletterboxToBox', () => {
  it('maps a letterboxed detection back to normalised coordinates of the original image', () => {
    // 1280x640 original, scale 0.5, padY 160: a box centered at (320,320) size 100x100 in the
    // 640x640 letterboxed frame sits at (320,320) scaled back = (640,640) minus the pad.
    const geometry = computeLetterbox(1280, 640, 640)
    const box = deletterboxToBox(320, 320, 100, 100, geometry, { width: 1280, height: 640 })
    expect(box.cx).toBeCloseTo(640 / 1280)
    expect(box.cy).toBeCloseTo((320 - 160) / 0.5 / 640)
    expect(box.w).toBeCloseTo(100 / 0.5 / 1280)
    expect(box.h).toBeCloseTo(100 / 0.5 / 640)
  })

  it('round-trips a box through letterbox geometry at scale 1 with no padding', () => {
    const geometry = computeLetterbox(640, 640, 640)
    const box = deletterboxToBox(320, 320, 64, 64, geometry, { width: 640, height: 640 })
    expect(box).toEqual({ cx: 0.5, cy: 0.5, w: 0.1, h: 0.1 })
  })
})
