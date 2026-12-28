import { describe, expect, it } from 'vitest'
import type { RecognitionItem } from '@shared/domain/recognition'
import {
  activeItem,
  activeItemIndex,
  autoReviewStatusColor,
  autoReviewStatusLabel,
  classNameById,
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

describe('panelCount (spec §4.2, settings §2 "Images shown side by side")', () => {
  it('is 1 for zero or one item, the configured max otherwise', () => {
    expect(panelCount(0, 4)).toBe(1)
    expect(panelCount(1, 4)).toBe(1)
    expect(panelCount(2, 4)).toBe(4)
    expect(panelCount(10, 4)).toBe(4)
    expect(panelCount(10, 1)).toBe(1)
    expect(panelCount(10, 6)).toBe(6)
  })
})

describe('visiblePanels / currentItem', () => {
  const items = [item({ id: 'a' }), item({ id: 'b' }), item({ id: 'c' })]

  it('shows up to the configured panel count, starting at position', () => {
    expect(visiblePanels(items, 0, 4).map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(visiblePanels(items, 2, 4).map((i) => i.id)).toEqual(['c'])
    expect(visiblePanels(items, 0, 1).map((i) => i.id)).toEqual(['a'])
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

describe('autoReviewStatusLabel / autoReviewStatusColor (spec §4.7)', () => {
  it('formats each diff kind exactly as the spec table, 1-based position', () => {
    expect(autoReviewStatusLabel({ kind: 'empty', fileCount: 0, aiCount: 0, position: 4 })).toBe(
      'Empty tags recognitions - 5'
    )
    expect(autoReviewStatusLabel({ kind: 'count', fileCount: 2, aiCount: 3, position: 0 })).toBe(
      'Diff qtd tags f:2 IA:3 - 1'
    )
    expect(autoReviewStatusLabel({ kind: 'class', fileCount: 1, aiCount: 1, position: 1 })).toBe(
      'Diff type tags - 2'
    )
    expect(autoReviewStatusLabel({ kind: 'geometry', fileCount: 1, aiCount: 1, position: 1 })).toBe(
      'Diff size of tags - 2'
    )
  })

  it('gives a distinct colour per kind', () => {
    const colors = (['empty', 'count', 'class', 'geometry'] as const).map(autoReviewStatusColor)
    expect(new Set(colors).size).toBe(4)
  })
})

describe('classNameById', () => {
  it('maps each class id to its name', () => {
    const classes = [
      { id: 0, class: 'person', key: 'Q' },
      { id: 1, class: 'car' }
    ]
    expect(classNameById(classes)).toEqual({ 0: 'person', 1: 'car' })
  })

  it('is empty for no classes', () => {
    expect(classNameById([])).toEqual({})
  })
})
