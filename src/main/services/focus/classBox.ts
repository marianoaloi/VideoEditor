/**
 * "Strip by class" (Image Triage's crop dialog, Strip Image's sibling): .maloi -> detector -> the
 * envelope (bounding box) of every detection whose class is in the model's "focus" list, in
 * source pixels; a .maloi with no "focus" classes at all uses every detection of ANY class
 * instead. Each edge of the result is the most extreme point among those detections (leftmost,
 * topmost, rightmost, bottommost), not any single detection's box. The detector and image decoder
 * are injected so this file is testable without models or `sharp`.
 */
import { clampRect, type Rect } from '@shared/domain/geometry'
import { appError } from '../../ipc/errors'

export interface ClassBoxFrame {
  readonly data: Uint8Array
  readonly width: number
  readonly height: number
}

/** Normalised 0..1 to the frame, top-left origin (media_library's `DetectionBox`). */
export interface ClassBoxDetection {
  readonly classId: number
  readonly score: number
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface ClassBoxMaloi {
  readonly onnxPath: string
  readonly focus: readonly number[]
  readonly warnings: readonly string[]
}

export interface ClassBoxDetector {
  detect(frame: ClassBoxFrame): Promise<ClassBoxDetection[]>
  /** Not called by `detectClassBox`: the detector may be cached and shared across calls; its
   *  owner (the IPC registration) disposes it, typically only when the whole service shuts down. */
  dispose?(): Promise<void>
}

export interface ClassBoxLib {
  readMaloi(maloiPath: string): Promise<ClassBoxMaloi>
  /** Cached/shared is fine: the caller owns the detector's lifetime, not this function. */
  createDetector(maloi: ClassBoxMaloi): Promise<ClassBoxDetector>
}

export interface ClassBoxDeps {
  readonly lib: ClassBoxLib
  /** Decodes an (EXIF-oriented) image file into a tightly packed RGB24 frame. */
  readonly decode: (file: string) => Promise<ClassBoxFrame>
  /** Throws when the model path inside the .maloi is not acceptable. */
  readonly checkModelPath: (onnxPath: string) => Promise<void>
  log?(message: string): void
}

/** Normalised 0..1 envelope: the leftmost, topmost, rightmost and bottommost edges. */
interface Envelope {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/**
 * The envelope of every detection whose class is one of `focus`, or, when `focus` is empty (the
 * .maloi defines none), the envelope of every detection of any class. `null` with no candidates.
 */
function envelopeBox(boxes: readonly ClassBoxDetection[], focus: readonly number[]): Envelope | null {
  const candidates = focus.length === 0 ? boxes : boxes.filter((box) => focus.includes(box.classId))
  if (candidates.length === 0) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const box of candidates) {
    left = Math.min(left, box.x)
    top = Math.min(top, box.y)
    right = Math.max(right, box.x + box.w)
    bottom = Math.max(bottom, box.y + box.h)
  }
  return { left, top, right, bottom }
}

export async function detectClassBox(
  deps: ClassBoxDeps,
  imagePath: string,
  maloiPath: string
): Promise<Rect> {
  const maloi = await deps.lib.readMaloi(maloiPath).catch((cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause)
    throw appError('VALIDATION', `Could not read the .maloi file: ${message}`, { path: maloiPath })
  })
  for (const warning of maloi.warnings) deps.log?.(`[classBox] ${maloiPath}: ${warning}`)
  await deps.checkModelPath(maloi.onnxPath)
  const detector = await deps.lib.createDetector(maloi).catch((cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause)
    throw appError('PROCESS_FAILED', `Could not load the model: ${message}`, {
      path: maloi.onnxPath
    })
  })
  const frame = await deps.decode(imagePath)
  const boxes = await detector.detect(frame).catch((cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause)
    throw appError('INTERNAL', `Detection failed: ${message}`, { path: imagePath })
  })
  const envelope = envelopeBox(boxes, maloi.focus)
  if (envelope === null) {
    throw appError('NOT_FOUND', 'No box detected in this image', { path: imagePath })
  }
  const rect: Rect = {
    x: Math.round(envelope.left * frame.width),
    y: Math.round(envelope.top * frame.height),
    w: Math.round((envelope.right - envelope.left) * frame.width),
    h: Math.round((envelope.bottom - envelope.top) * frame.height)
  }
  return clampRect(rect, { width: frame.width, height: frame.height })
}
