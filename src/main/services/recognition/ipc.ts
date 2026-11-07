/** Recognition IPC: open folder, config discovery, label I/O, accept/ignore/restore, tools. */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseYoloLabels } from '@shared/core/yoloFormat'
import type { MainContext } from '../../ipc/context'
import { handle } from '../../ipc/handle'
import { createJournal } from '../fileops/journal'
import { discoverClassConfig } from './config'
import { assertPathInRecognitionRoot, createRecognitionDataset } from './dataset'
import { cleanNames, cropImage, expandGif, rotate90 } from './tools'

export function registerRecognitionIpc(ctx: MainContext): { dispose(): void } {
  // A separate `createJournal(ctx)` instance, not the shared `journal` service slot: Recognition
  // does not depend on `fileops` being registered first (see `dataset.ts`'s header comment).
  const journal = createJournal(ctx)
  const dataset = createRecognitionDataset(ctx, journal)

  handle('recognition:openFolder', (req) => dataset.openFolder(req.dir, req.recursive))
  handle('recognition:loadConfig', (req) => discoverClassConfig(req.dir, req.explicitPath))

  handle('recognition:readLabels', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    const sidecar = path.join(
      path.dirname(req.path),
      `${path.basename(req.path, path.extname(req.path))}.txt`
    )
    const text = await readFile(sidecar, 'utf8').catch((error: unknown) => {
      if (Reflect.get(error as object, 'code') === 'ENOENT') return null
      throw error
    })
    return text === null ? null : parseYoloLabels(text, req.classCount)
  })

  handle('recognition:accept', (req) =>
    dataset.accept(req.sessionId, req.path, req.boxes, req.deleted)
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
  handle('recognition:expandGif', async (req) => {
    const root = dataset.rootOf(req.sessionId)
    await assertPathInRecognitionRoot(root, req.path)
    return expandGif(req.path)
  })
  handle('recognition:cleanNames', (req) => cleanNames(dataset.rootOf(req.sessionId)))

  return { dispose: () => dataset.dispose() }
}
