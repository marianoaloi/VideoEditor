/**
 * Focus IPC: `focus:analyse` (ffmpeg 1 fps + `.maloi` detector -> cut ranges, key L),
 * `focus:quickFind` (single-frame seeks from both ends -> one cut range, key K), `focus:cancel`,
 * `focus:detectClassBox` ("Strip by class", Image Triage's crop dialog: one still image instead
 * of sampled frames, the box kept instead of discarded).
 */
import { stat } from 'node:fs/promises'
import sharp from 'sharp'
import type { MainContext } from '../../ipc/context'
import { handle } from '../../ipc/handle'
import { resolveGuardedPath } from '../../ipc/pathGuard'
import { requireTool } from '../ffmpeg/locate'
import { createFocusAnalyser, type FocusLib } from './analyse'
import { detectClassBox, type ClassBoxDeps, type ClassBoxDetector, type ClassBoxFrame } from './classBox'
import { guardMaloiPath, guardOnnxPath } from './guard'
import { classBoxLibrary } from './library'
import { sampleFrameAt, sampleFrames, type SpawnFn } from './sampler'

export interface FocusIpcDeps {
  readonly lib: FocusLib
  readonly classBox?: ClassBoxDeps
  readonly spawn?: SpawnFn
}

/** Decodes an (EXIF-oriented) image file into the tightly packed RGB24 frame the detector wants. */
async function decodeImageFrame(file: string): Promise<ClassBoxFrame> {
  const { data, info } = await sharp(file, { failOn: 'none' })
    .rotate()
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

interface Running {
  readonly controller: AbortController
  /** Resolves when the run has fully stopped. */
  readonly done: Promise<void>
}

export function registerFocusIpc(ctx: MainContext, deps: FocusIpcDeps): { dispose(): void } {
  const running = new Map<string, Running>()
  const analyser = createFocusAnalyser({
    lib: deps.lib,
    mtimeMs: async (file) => (await stat(file)).mtimeMs,
    checkModelPath: guardOnnxPath,
    log: (message) => console.warn(message)
  })

  // One detector per .maloi model, reused across "Strip by class" calls (recognition/ipc.ts's
  // `engineFor` precedent): loading an ONNX session on every click would be needlessly slow.
  const classBoxDetectors = new Map<string, Promise<ClassBoxDetector>>()
  const classBoxDeps: ClassBoxDeps = deps.classBox ?? {
    lib: {
      readMaloi: (maloiPath) => classBoxLibrary.readMaloi(maloiPath),
      createDetector: (maloi) => {
        let detector = classBoxDetectors.get(maloi.onnxPath)
        if (detector === undefined) {
          detector = classBoxLibrary.createDetector(maloi)
          classBoxDetectors.set(maloi.onnxPath, detector)
          detector.catch(() => classBoxDetectors.delete(maloi.onnxPath))
        }
        return detector
      }
    },
    decode: decodeImageFrame,
    checkModelPath: guardOnnxPath,
    log: (message) => console.warn(message)
  }

  handle('focus:analyse', async (req) => {
    // Synchronously, before any await: abort every earlier run (a reloaded renderer must never
    // be blocked by an orphan) and take the slot, so an immediate cancel is not lost.
    const previous = [...running.values()]
    for (const earlier of previous) earlier.controller.abort()
    const controller = new AbortController()
    let finish: () => void = () => undefined
    const done = new Promise<void>((resolve) => (finish = resolve))
    const entry: Running = { controller, done }
    running.set(req.requestId, entry)
    try {
      // The detector is shared: the aborted runs must have stopped before this one starts.
      await Promise.all(previous.map((earlier) => earlier.done))
      const videoPath = await resolveGuardedPath(ctx, req.videoPath)
      const maloiPath = await guardMaloiPath(ctx, req.maloiPath)
      const ffmpeg = requireTool('ffmpeg', ctx.settings.get().ffmpeg)
      if (controller.signal.aborted)
        return { requestId: req.requestId, outcome: 'cancelled', ranges: [] }
      const result = await analyser.analyse({
        sample: (options) =>
          sampleFrames({
            ...options,
            ffmpegPath: ffmpeg.path,
            videoPath,
            ...(deps.spawn === undefined ? {} : { spawn: deps.spawn })
          }),
        requestId: req.requestId,
        maloiPath,
        durationMs: req.durationMs,
        signal: controller.signal,
        onProgress: (progress) => ctx.sendEvent('focus:progress', progress)
      })
      return { requestId: req.requestId, ...result }
    } finally {
      if (running.get(req.requestId) === entry) running.delete(req.requestId)
      finish()
    }
  })

  handle('focus:quickFind', async (req) => {
    // Synchronously, before any await: abort every earlier run (L and K share the detector and
    // the `running` map, so either one cancels the other).
    const previous = [...running.values()]
    for (const earlier of previous) earlier.controller.abort()
    const controller = new AbortController()
    let finish: () => void = () => undefined
    const done = new Promise<void>((resolve) => (finish = resolve))
    const entry: Running = { controller, done }
    running.set(req.requestId, entry)
    try {
      await Promise.all(previous.map((earlier) => earlier.done))
      const videoPath = await resolveGuardedPath(ctx, req.videoPath)
      const maloiPath = await guardMaloiPath(ctx, req.maloiPath)
      const ffmpeg = requireTool('ffmpeg', ctx.settings.get().ffmpeg)
      if (controller.signal.aborted)
        return { requestId: req.requestId, outcome: 'cancelled', range: null }
      const result = await analyser.quickFind({
        frameAt: (options) =>
          sampleFrameAt({
            ...options,
            ffmpegPath: ffmpeg.path,
            videoPath,
            ...(deps.spawn === undefined ? {} : { spawn: deps.spawn })
          }),
        requestId: req.requestId,
        maloiPath,
        durationMs: req.durationMs,
        signal: controller.signal,
        onProgress: (progress) => ctx.sendEvent('focus:progress', progress)
      })
      return { requestId: req.requestId, ...result }
    } finally {
      if (running.get(req.requestId) === entry) running.delete(req.requestId)
      finish()
    }
  })

  handle('focus:cancel', (req) => {
    running.get(req.requestId)?.controller.abort()
  })

  handle('focus:detectClassBox', async (req) => {
    const imagePath = await resolveGuardedPath(ctx, req.imagePath)
    const maloiPath = await guardMaloiPath(ctx, req.maloiPath)
    return detectClassBox(classBoxDeps, imagePath, maloiPath)
  })

  return {
    dispose: () => {
      for (const entry of running.values()) entry.controller.abort()
      void analyser.dispose()
      for (const entry of classBoxDetectors.values()) {
        void entry.then((detector) => detector.dispose?.()).catch(() => undefined)
      }
      classBoxDetectors.clear()
    }
  }
}
