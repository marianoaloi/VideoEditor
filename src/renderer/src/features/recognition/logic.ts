/**
 * Pure Recognition viewer logic (spec §4.2-§4.4).
 *
 * `position` is the single item index that accept/ignore/restore act on; `activePanel` only
 * affects per-image tagging (`activeItemIndex`). This resolves spec §7 bug 2 (navigation and
 * tagging used different, inconsistent panels) by never letting navigation follow the active
 * panel: the first visible panel is always "the current image", full stop.
 */
import type { ClassEntry, RecognitionItem, TagDiffKind } from '@shared/domain/recognition'

/**
 * 1 panel for a single-file/single-item session; `maxPanels` otherwise (spec §4.2, settings
 * §2's "Images shown side by side", 1..6: many to compare boxes across pictures, or just 1 to
 * focus on a single busy image).
 */
export function panelCount(itemCount: number, maxPanels: number): number {
  return itemCount <= 1 ? 1 : maxPanels
}

export function visiblePanels(
  items: readonly RecognitionItem[],
  position: number,
  maxPanels: number
): RecognitionItem[] {
  return items.slice(position, position + panelCount(items.length, maxPanels))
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

/** `classId -> class name`, for labelling a box on the canvas (spec §3.3's configured classes). */
export function classNameById(classes: readonly ClassEntry[]): Record<number, string> {
  const map: Record<number, string> = {}
  for (const entry of classes) map[entry.id] = entry.class
  return map
}

/** `<path> <pos>/<total> [DELETED]` (spec §4.2's description label). */
export function descriptionLine(items: readonly RecognitionItem[], position: number): string {
  const item = currentItem(items, position)
  if (item === null) return ''
  const suffix = item.deleted ? ' [DELETED]' : ''
  return `${item.path}  ${position + 1}/${items.length}${suffix}`
}

export interface AutoReviewStopInfo {
  kind: Exclude<TagDiffKind, null>
  fileCount: number
  aiCount: number
  position: number
}

/** The status label auto-review shows when it stops (spec §4.7's table, 1-based position). */
export function autoReviewStatusLabel(stop: AutoReviewStopInfo): string {
  const n = stop.position + 1
  switch (stop.kind) {
    case 'empty':
      return `Empty tags recognitions - ${n}`
    case 'count':
      return `Diff qtd tags f:${stop.fileCount} IA:${stop.aiCount} - ${n}`
    case 'class':
      return `Diff type tags - ${n}`
    case 'geometry':
      return `Diff size of tags - ${n}`
  }
}

/** Background colour for `autoReviewStatusLabel` (spec §4.7's table). */
export function autoReviewStatusColor(kind: Exclude<TagDiffKind, null>): string {
  switch (kind) {
    case 'empty':
      return '#000000'
    case 'count':
      return '#f44336' // red
    case 'class':
      return '#90ee90' // light green
    case 'geometry':
      return '#ffeb3b' // yellow
  }
}
