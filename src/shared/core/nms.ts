/** Non-max suppression over raw model detections, per class (pure; reuses `boxMath`'s IoU). */
import type { Box } from '../domain/recognition'
import { iou } from './boxMath'

const DEFAULT_IOU_THRESHOLD = 0.45

/** Keeps the highest-confidence box of each overlapping cluster, within each class separately. */
export function nonMaxSuppression(
  detections: readonly Box[],
  iouThreshold = DEFAULT_IOU_THRESHOLD
): Box[] {
  const byClass = new Map<number, Box[]>()
  for (const detection of detections) {
    const list = byClass.get(detection.classId) ?? []
    list.push(detection)
    byClass.set(detection.classId, list)
  }

  const kept: Box[] = []
  for (const list of byClass.values()) {
    const sorted = [...list].sort((a, b) => b.confidence - a.confidence)
    const suppressed = new Set<number>()
    for (let i = 0; i < sorted.length; i += 1) {
      if (suppressed.has(i)) continue
      const box = sorted[i]
      kept.push(box)
      for (let j = i + 1; j < sorted.length; j += 1) {
        if (!suppressed.has(j) && iou(box, sorted[j]) > iouThreshold) suppressed.add(j)
      }
    }
  }
  return kept
}
