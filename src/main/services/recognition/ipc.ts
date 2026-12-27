/**
 * Recognition IPC: open folder, config discovery, label I/O, accept/ignore/restore, tools,
 * batched AI inference.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseYoloLabels } from '@shared/core/yoloFormat'
import type { MainContext } from '../../ipc/context'
import { handle } from '../../ipc/handle'
import { assertRealInside } from '../../ipc/pathGuard'
import { samePath } from '../fileops/fsutil'
import { createJournal } from '../fileops/journal'
import { discoverClassConfig } from './config'
import { assertPathInRecognitionRoot, createRecognitionDataset } from './dataset'
import { createRecognitionInferenceTasks } from './inference/batch'
import { loadOnnxEngine, type InferenceEngine } from './inference/engine'
import { RECOGNITION_IMAGES_DIR, RECOGNITION_LABELS_DIR } from './scan'
import { cleanNames, cropImage, expandGif, paintImage, rotate90 } from './tools'

async function readIfExists(file: string): Promise<string | null> {
  return readFile(file, 'utf8').catch((error: unknown) => {
    if (Reflect.get(error as object, 'code') === 'ENOENT') return null
    throw error
  })
}

/**
 * An image's label text: the `<stem>.txt` next to it, else, for an image in an `images/` folder
 * (YOLO dataset layout), `../labels/<stem>.txt`. Opening `images/` itself puts `labels/` outside
 * the session root, so that path is guarded against the dataset folder instead.
 */
async function readLabelText(imagePath: string): Promise<string | null> {
  const dir = path.dirname(imagePath)
  const name = `${path.basename(imagePath, path.extname(imagePath))}.txt`
  const sidecar = await readIfExists(path.join(dir, name))
  const dataset = path.dirname(dir)
  if (sidecar !== null || !samePath(dir, path.join(dataset, RECOGNITION_IMAGES_DIR))) return sidecar
  const label = path.join(dataset, RECOGNITION_LABELS_DIR, name)
  await assertRealInside(dataset, label)
  return readIfExists(label)
}

export function registerRecognitionIpc(ctx: MainContext): { dispose(): void } {
  // A separate `createJournal(ctx)` instance, not the shared `journal` service slot: Recognition
  // does not depend on `fileops` being registered first (see `dataset.ts`'s header comment).
  const journal = createJournal(ctx)
  const dataset = createRecognitionDataset(ctx, journal)

  // One engine per model path, loaded once and reused across predict calls.
  const engines = new Map<string, Promise<InferenceEngine>>()
  const engineFor = (modelPath: string): Promise<InferenceEngine> => {
    let engine = engines.get(modelPath)
    if (engine === undefined) {
      engine = loadOnnxEngine(modelPath)
      engines.set(modelPath, engine)
    }
    return engine
  }
  const inferenceTasks = createRecognitionInferenceTasks({
    emit: (progress) => ctx.sendEvent('recognition:predictProgress', progress)
  })

  handle('recognition:openFolder', (req) => dataset.openFolder(req.dir, req.recursive))
  handle('recognition:loadConfig', (req) => discoverClassConfig(req.dir, req.explicitPath))

  handle('recognition:readLabels', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    const text = await readLabelText(req.path)
    return text === null ? null : parseYoloLabels(text, req.classCount)
  })

  handle('recognition:accept', (req) =>
    dataset.accept(req.sessionId, req.path, req.boxes, req.deleted, req.split)
  )
  handle('recognition:ignore', (req) => dataset.ignore(req.sessionId, req.path))
  handle('recognition:restore', (req) => dataset.restore(req.sessionId, req.path))

  handle('recognition:rotate90', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    return rotate90(ctx, req.path, req.boxes)
  })
  handle('recognition:crop', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    return cropImage(ctx, req.path, req.crop, req.boxes)
  })
  handle('recognition:paint', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    return paintImage(ctx, req.path, req.strokes)
  })
  handle('recognition:expandGif', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    return expandGif(req.path)
  })
  handle('recognition:cleanNames', (req) => cleanNames(dataset.rootOf(req.sessionId)))

  handle('recognition:predict', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    for (const imagePath of req.paths) await assertPathInRecognitionRoot(root, imagePath)
    const engine = await engineFor(req.modelPath)
    return inferenceTasks.predict(req.taskId, req.paths, engine)
  })
  handle('recognition:cancelTask', (req) => inferenceTasks.cancel(req.taskId))

  return { dispose: () => dataset.dispose() }
}
