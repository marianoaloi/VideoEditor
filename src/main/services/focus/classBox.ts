/**
 * "Strip by class" (Image Triage's crop dialog, Strip Image's sibling): .maloi -> detector -> the
 * highest-confidence box whose class is in the model's "focus" list, in source pixels. The
 * detector and image decoder are injected so this file is testable without models or `sharp`.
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

/** The highest-confidence detection whose class is one of `focus`, or `null`. */
function bestFocusBox(
  boxes: readonly ClassBoxDetection[],
  focus: readonly number[]
): ClassBoxDetection | null {
  let best: ClassBoxDetection | null = null
  for (const box of boxes) {
    if (!focus.includes(box.classId)) continue
    if (best === null || box.score > best.score) best = box
  }
  return best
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
  if (maloi.focus.length === 0) {
    throw appError('VALIDATION', 'The .maloi file has no "focus" classes', { path: maloiPath })
  }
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
  const best = bestFocusBox(boxes, maloi.focus)
  if (best === null) {
    throw appError('NOT_FOUND', 'No focus class found in this image', { path: imagePath })
  }
  const rect: Rect = {
    x: Math.round(best.x * frame.width),
    y: Math.round(best.y * frame.height),
    w: Math.round(best.w * frame.width),
    h: Math.round(best.h * frame.height)
  }
  return clampRect(rect, { width: frame.width, height: frame.height })
}
