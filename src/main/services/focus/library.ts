/** The only importer of `@maloi/media-library` (main process only; never from the renderer). */
import {
  createDetectorFromMaloi,
  groupFocusSegments,
  hasFocusClass,
  readMaloi
} from '@maloi/media-library'
import type { FocusLib } from './analyse'
import type { ClassBoxLib } from './classBox'

export const mediaLibrary: FocusLib = {
  readMaloi: (maloiPath) => readMaloi(maloiPath),
  createDetector: (maloi) =>
    createDetectorFromMaloi(maloi as Awaited<ReturnType<typeof readMaloi>>),
  hasFocusClass: (boxes, focus) => hasFocusClass(boxes as never, focus),
  groupSegments: (samples, options) => groupFocusSegments(samples, options)
}

/**
 * Unlike `mediaLibrary` above, this keeps each detection's box geometry (`x, y, w, h`): "Strip by
 * class" draws it as the crop selection instead of only checking which second has a focus class.
 */
export const classBoxLibrary: ClassBoxLib = {
  readMaloi: (maloiPath) => readMaloi(maloiPath),
  createDetector: (maloi) =>
    createDetectorFromMaloi(maloi as Awaited<ReturnType<typeof readMaloi>>)
}
