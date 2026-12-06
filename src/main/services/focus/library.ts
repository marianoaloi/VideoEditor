/** The only importer of `@maloi/media-library` (main process only; never from the renderer). */
import {
  createDetectorFromMaloi,
  groupFocusSegments,
  hasFocusClass,
  readMaloi
} from '@maloi/media-library'
import type { FocusLib } from './analyse'

export const mediaLibrary: FocusLib = {
  readMaloi: (maloiPath) => readMaloi(maloiPath),
  createDetector: (maloi) =>
    createDetectorFromMaloi(maloi as Awaited<ReturnType<typeof readMaloi>>),
  hasFocusClass: (boxes, focus) => hasFocusClass(boxes as never, focus),
  groupSegments: (samples, options) => groupFocusSegments(samples, options)
}
