/** One image through the inference pipeline: decode -> letterbox -> engine -> de-letterbox -> NMS. */
import { readFile } from 'node:fs/promises'
import { nonMaxSuppression } from '@shared/core/nms'
import type { Box } from '@shared/domain/recognition'
import { loadOriented } from '../../media/imageOps'
import type { InferenceEngine } from './engine'
import { deletterboxToBox, letterboxToTensor } from './letterbox'

/**
 * Predicts the boxes of one image. Decodes with `loadOriented` (EXIF baked into pixels, nothing
 * written back to disk) — fixes spec §7 bug 4's destructive EXIF rewrite during inference.
 */
export async function predictImage(engine: InferenceEngine, filePath: string): Promise<Box[]> {
  const original = await readFile(filePath)
  const raw = await loadOriented(original)
  const { tensor, geometry } = await letterboxToTensor(raw, engine.inputSize)
  const detections = await engine.predict(tensor)
  const boxes: Box[] = detections.map((detection, index) => ({
    id: `ai-${index}`,
    classId: detection.classId,
    confidence: detection.confidence,
    source: 'ai',
    ...deletterboxToBox(detection.cx, detection.cy, detection.w, detection.h, geometry, raw)
  }))
  return nonMaxSuppression(boxes)
}
