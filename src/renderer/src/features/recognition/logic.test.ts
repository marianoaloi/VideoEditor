import { describe, expect, it } from 'vitest'
import type { RecognitionItem } from '@shared/domain/recognition'
import {
  activeItem,
  activeItemIndex,
  currentItem,
  descriptionLine,
  panelCount,
  visiblePanels
} from './logic'

function item(partial: Partial<RecognitionItem>): RecognitionItem {
  return {
    id: 'i',
    path: 'C:\\in\\a.png',
    status: 'pending',
    deleted: false,
    kind: 'image',
    version: 0,
    manualBoxes: null,
    aiBoxes: null,
    ...partial
  }
}

describe('panelCount (spec §4.2)', () => {
  it('is 1 for zero or one item, 4 otherwise', () => {
    expect(panelCount(0)).toBe(1)
    expect(panelCount(1)).toBe(1)
    expect(panelCount(2)).toBe(4)
    expect(panelCount(10)).toBe(4)
  })
})

describe('visiblePanels / currentItem', () => {
  const items = [item({ id: 'a' }), item({ id: 'b' }), item({ id: 'c' })]

  it('shows up to panelCount items starting at position', () => {
    expect(visiblePanels(items, 0).map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(visiblePanels(items, 2).map((i) => i.id)).toEqual(['c'])
  })

  it('currentItem is always the first visible panel, never the active one (fixes spec §7 bug 2)', () => {
    expect(currentItem(items, 0)?.id).toBe('a')
    expect(currentItem(items, 1)?.id).toBe('b')
    expect(currentItem(items, 3)).toBeNull()
  })
})

describe('activeItemIndex / activeItem (spec §4.3 tagging target)', () => {
  const items = [item({ id: 'a' }), item({ id: 'b' }), item({ id: 'c' })]

  it('is position + activePanel, unlike navigation which ignores activePanel', () => {
    expect(activeItemIndex(0, 0)).toBe(0)
    expect(activeItemIndex(0, 2)).toBe(2)
    expect(activeItemIndex(1, 1)).toBe(2)
  })

  it('activeItem resolves that index, or null past the end', () => {
    expect(activeItem(items, 0, 2)?.id).toBe('c')
    expect(activeItem(items, 0, 5)).toBeNull()
  })
})

describe('descriptionLine (spec §4.2)', () => {
  it('shows the path, position and total', () => {
    const items = [item({ path: 'C:\\in\\a.png' }), item({ path: 'C:\\in\\b.png' })]
    expect(descriptionLine(items, 0)).toBe('C:\\in\\a.png  1/2')
  })

  it('appends [DELETED] for a deleted item', () => {
    const items = [item({ path: 'C:\\in\\a.png', deleted: true })]
    expect(descriptionLine(items, 0)).toBe('C:\\in\\a.png  1/1 [DELETED]')
  })

  it('is empty past the end of the list', () => {
    expect(descriptionLine([], 0)).toBe('')
  })
})
