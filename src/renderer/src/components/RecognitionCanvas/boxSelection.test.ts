import { describe, expect, it } from 'vitest'
import {
  EMPTY_PENDING_BOX,
  movePendingBox,
  pressPendingBox,
  releasePendingBox
} from './boxSelection'

const bounds = { width: 200, height: 100 }

describe('boxSelection (spec §4.3 draw box)', () => {
  it('a press then move spans a rectangle between the two points', () => {
    const pressed = pressPendingBox({ x: 10, y: 10 }, bounds)
    const moved = movePendingBox(pressed, { x: 50, y: 40 }, bounds)
    expect(moved.rect).toEqual({ x: 10, y: 10, w: 40, h: 30 })
  })

  it('works when dragging up/left from the anchor', () => {
    const pressed = pressPendingBox({ x: 50, y: 40 }, bounds)
    const moved = movePendingBox(pressed, { x: 10, y: 10 }, bounds)
    expect(moved.rect).toEqual({ x: 10, y: 10, w: 40, h: 30 })
  })

  it('clamps the drag point to the image bounds', () => {
    const pressed = pressPendingBox({ x: 10, y: 10 }, bounds)
    const moved = movePendingBox(pressed, { x: 500, y: 500 }, bounds)
    expect(moved.rect).toEqual({ x: 10, y: 10, w: 190, h: 90 })
  })

  it('release keeps the rectangle when the drag is large enough', () => {
    const pressed = pressPendingBox({ x: 10, y: 10 }, bounds)
    const moved = movePendingBox(pressed, { x: 50, y: 40 }, bounds)
    expect(releasePendingBox(moved)).toEqual({ anchor: null, rect: { x: 10, y: 10, w: 40, h: 30 } })
  })

  it('a plain click (no real drag) is discarded, not a 0-size box', () => {
    const pressed = pressPendingBox({ x: 10, y: 10 }, bounds)
    const moved = movePendingBox(pressed, { x: 10, y: 10 }, bounds)
    expect(releasePendingBox(moved)).toEqual(EMPTY_PENDING_BOX)
  })

  it('a tiny drag under the minimum edge is also discarded', () => {
    const pressed = pressPendingBox({ x: 10, y: 10 }, bounds)
    const moved = movePendingBox(pressed, { x: 11, y: 11 }, bounds)
    expect(releasePendingBox(moved)).toEqual(EMPTY_PENDING_BOX)
  })

  it('move before a press is a no-op', () => {
    expect(movePendingBox(EMPTY_PENDING_BOX, { x: 5, y: 5 }, bounds)).toBe(EMPTY_PENDING_BOX)
  })
})
