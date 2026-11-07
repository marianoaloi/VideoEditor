/**
 * Pure Recognition viewer logic (spec §4.2-§4.4).
 *
 * `position` is the single item index that accept/ignore/restore act on; `activePanel` only
 * affects per-image tagging (`activeItemIndex`). This resolves spec §7 bug 2 (navigation and
 * tagging used different, inconsistent panels) by never letting navigation follow the active
 * panel: the first visible panel is always "the current image", full stop.
 */
import type { RecognitionItem } from '@shared/domain/recognition'

/** 1 panel for a single-file/single-item session; 4 otherwise (spec §4.2). */
export function panelCount(itemCount: number): 1 | 4 {
  return itemCount <= 1 ? 1 : 4
}

export function visiblePanels(
  items: readonly RecognitionItem[],
  position: number
): RecognitionItem[] {
  return items.slice(position, position + panelCount(items.length))
}

export function currentItem(
  items: readonly RecognitionItem[],
  position: number
): RecognitionItem | null {
  return items[position] ?? null
}

/** The item per-image tagging (drawing, class buttons, reclass) applies to. */
export function activeItemIndex(position: number, activePanel: number): number {
  return position + activePanel
}

export function activeItem(
  items: readonly RecognitionItem[],
  position: number,
  activePanel: number
): RecognitionItem | null {
  return items[activeItemIndex(position, activePanel)] ?? null
}

/** `<path> <pos>/<total> [DELETED]` (spec §4.2's description label). */
export function descriptionLine(items: readonly RecognitionItem[], position: number): string {
  const item = currentItem(items, position)
  if (item === null) return ''
  const suffix = item.deleted ? ' [DELETED]' : ''
  return `${item.path}  ${position + 1}/${items.length}${suffix}`
}
