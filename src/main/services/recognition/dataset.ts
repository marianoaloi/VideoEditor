/**
 * Recognition's own open/accept/ignore/restore (spec §4.1, §4.4).
 *
 * Deliberately NOT built on the shared `fileops` move/undo primitives: a YOLO label lives in a
 * sibling `labels/` folder under a different extension, which `fileops/undo.ts`'s sidecar
 * convention (same directory, extension-only change) cannot express. Recognition keeps its own
 * root registry (distinct from the `sessions` service slot: different skip-dirs, different
 * accept/ignore/restore semantics than generic triage) and reverses accept/ignore by filesystem
 * convention — "the file is in `tmp/<split>/images`+`labels`, or in `ignore/`, or neither" — rather
 * than by replaying a generic journal entry. Journal entries are still recorded (`undoable: false`) so
 * `.mediamaloi/journal.jsonl` stays a complete history for the folder.
 */
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  RecognitionSplitSchema,
  type AcceptRecognitionImageResult,
  type Box,
  type RecognitionItem,
  type RecognitionSplit
} from '@shared/domain/recognition'
import { serializeYoloLabels } from '@shared/core/yoloFormat'
import { appError } from '../../ipc/errors'
import type { MainContext } from '../../ipc/context'
import { assertRealInside, resolveGuardedPath } from '../../ipc/pathGuard'
import { grantRoot, revokeRoots } from '../media/access'
import { encode, loadOriented } from '../media/imageOps'
import { isInside, moveEntry, pathExists, samePath, uniqueName } from '../fileops/fsutil'
import type { JournalStore } from '../fileops/journal'
import {
  RECOGNITION_IGNORE_DIR,
  RECOGNITION_IMAGES_DIR,
  RECOGNITION_LABELS_DIR,
  RECOGNITION_OUTPUT_DIR,
  scanRecognitionFolder
} from './scan'

interface RecognitionRoot {
  readonly root: string
  readonly recursive: boolean
  readonly granted: string[]
}

export interface RecognitionDataset {
  openFolder(
    dir: string,
    recursive: boolean
  ): Promise<{ sessionId: string; root: string; items: RecognitionItem[] }>
  /** Throws `SESSION_NOT_FOUND` for an unknown id. */
  rootOf(sessionId: string): string
  accept(
    sessionId: string,
    filePath: string,
    boxes: readonly Box[],
    deleted: boolean,
    split?: RecognitionSplit
  ): Promise<AcceptRecognitionImageResult>
  ignore(sessionId: string, filePath: string): Promise<{ imagePath: string }>
  restore(sessionId: string, filePath: string): Promise<{ imagePath: string }>
  dispose(): void
}

/** Guards a path against a Recognition root exactly like the other file services (ADR-003 H2). */
export async function assertPathInRecognitionRoot(root: string, filePath: string): Promise<void> {
  if (!isInside(root, filePath)) {
    throw appError('PATH_NOT_ALLOWED', 'The image is outside the opened folder', { path: filePath })
  }
  await assertRealInside(root, filePath)
}

function toRecognitionItem(item: {
  id: string
  path: string
  kind: RecognitionItem['kind']
  mtimeMs: number
}): RecognitionItem {
  return {
    id: item.id,
    path: item.path,
    status: 'pending',
    deleted: false,
    kind: item.kind,
    manualBoxes: null,
    aiBoxes: null,
    version: Math.round(item.mtimeMs)
  }
}

/** The `images`/`labels` folders of one split: `<root>/tmp/<split>/{images,labels}`. */
function splitDirs(
  root: string,
  split: RecognitionSplit
): { imagesDir: string; labelsDir: string } {
  const base = path.join(root, RECOGNITION_OUTPUT_DIR, split)
  return {
    imagesDir: path.join(base, RECOGNITION_IMAGES_DIR),
    labelsDir: path.join(base, RECOGNITION_LABELS_DIR)
  }
}

async function acceptImage(
  journal: JournalStore,
  root: string,
  filePath: string,
  boxes: readonly Box[],
  sessionId: string,
  split: RecognitionSplit
): Promise<AcceptRecognitionImageResult> {
  const { imagesDir, labelsDir } = splitDirs(root, split)
  await mkdir(imagesDir, { recursive: true })
  await mkdir(labelsDir, { recursive: true })

  const name = path.basename(filePath)
  const stem = path.basename(name, path.extname(name))
  const ext = path.extname(name).toLowerCase()
  const { name: finalImageName, path: destImagePath } = uniqueName(imagesDir, `${stem}.jpg`)
  const finalStem = path.basename(finalImageName, path.extname(finalImageName))

  if (ext === '.jpg' || ext === '.jpeg') {
    await moveEntry(filePath, destImagePath)
  } else {
    const original = await readFile(filePath)
    const raw = await loadOriented(original)
    const { data } = await encode(raw, 'jpeg')
    await writeFile(destImagePath, data)
    await unlink(filePath)
  }

  const labelPath = path.join(labelsDir, `${finalStem}.txt`)
  await writeFile(labelPath, serializeYoloLabels(boxes), 'utf8')

  const sidecarPath = path.join(path.dirname(filePath), `${stem}.txt`)
  if (pathExists(sidecarPath)) await unlink(sidecarPath)

  await journal.record(
    root,
    { op: 'move', from: filePath, to: destImagePath, sidecars: [], undoable: false },
    sessionId
  )
  return { kind: 'accepted', imagePath: destImagePath, labelPath }
}

async function ignoreImage(
  journal: JournalStore,
  root: string,
  filePath: string,
  sessionId: string
): Promise<{ imagePath: string }> {
  const ignoreDir = path.join(root, RECOGNITION_IGNORE_DIR)
  await mkdir(ignoreDir, { recursive: true })
  const { path: destPath } = uniqueName(ignoreDir, path.basename(filePath))
  await moveEntry(filePath, destPath)
  await journal.record(
    root,
    { op: 'move', from: filePath, to: destPath, sidecars: [], undoable: false },
    sessionId
  )
  return { imagePath: destPath }
}

/** Prev (spec §4.4): moves the image back to the root, and its label back to a root sidecar. */
async function restoreImage(
  journal: JournalStore,
  root: string,
  filePath: string,
  sessionId: string
): Promise<{ imagePath: string }> {
  const ignoreDir = path.join(root, RECOGNITION_IGNORE_DIR)
  const parent = path.dirname(filePath)
  const fromSplit = RecognitionSplitSchema.options.find((split) =>
    samePath(parent, splitDirs(root, split).imagesDir)
  )
  const fromIgnore = samePath(parent, ignoreDir)
  if (fromSplit === undefined && !fromIgnore) {
    throw appError(
      'VALIDATION',
      'Nothing to restore: the image is not in tmp/*/images or ignore/',
      {
        path: filePath
      }
    )
  }

  const { path: destPath } = uniqueName(root, path.basename(filePath))
  await moveEntry(filePath, destPath)

  if (fromSplit !== undefined) {
    const { labelsDir } = splitDirs(root, fromSplit)
    const sourceStem = path.basename(filePath, path.extname(filePath))
    const labelPath = path.join(labelsDir, `${sourceStem}.txt`)
    if (pathExists(labelPath)) {
      const destStem = path.basename(destPath, path.extname(destPath))
      await moveEntry(labelPath, path.join(root, `${destStem}.txt`))
    }
  }

  await journal.record(
    root,
    { op: 'move', from: filePath, to: destPath, sidecars: [], undoable: false },
    sessionId
  )
  return { imagePath: destPath }
}

export function createRecognitionDataset(
  ctx: MainContext,
  journal: JournalStore
): RecognitionDataset {
  const roots = new Map<string, RecognitionRoot>()

  const requireRoot = (sessionId: string): RecognitionRoot => {
    const entry = roots.get(sessionId)
    if (entry === undefined)
      throw appError('SESSION_NOT_FOUND', `Unknown Recognition session ${sessionId}`)
    return entry
  }

  return {
    async openFolder(dir, recursive) {
      const resolved = await resolveGuardedPath(ctx, dir)
      const info = await stat(resolved).catch(() => null)
      if (info === null || !info.isDirectory()) {
        throw appError('NOT_FOUND', `Folder not found: ${resolved}`, { path: resolved })
      }
      const granted = await grantRoot(ctx.allowlist, resolved)
      const id = ctx.newId()
      roots.set(id, { root: resolved, recursive, granted })
      const scanned = await scanRecognitionFolder({ root: resolved, recursive, newId: ctx.newId })
      return { sessionId: id, root: resolved, items: scanned.map(toRecognitionItem) }
    },
    rootOf(sessionId) {
      return requireRoot(sessionId).root
    },
    async accept(sessionId, filePath, boxes, deleted, split = 'train') {
      const { root } = requireRoot(sessionId)
      await assertPathInRecognitionRoot(root, filePath)
      if (deleted) {
        const ignored = await ignoreImage(journal, root, filePath, sessionId)
        return { kind: 'ignored', imagePath: ignored.imagePath }
      }
      return acceptImage(journal, root, filePath, boxes, sessionId, split)
    },
    async ignore(sessionId, filePath) {
      const { root } = requireRoot(sessionId)
      await assertPathInRecognitionRoot(root, filePath)
      return ignoreImage(journal, root, filePath, sessionId)
    },
    async restore(sessionId, filePath) {
      const { root } = requireRoot(sessionId)
      await assertPathInRecognitionRoot(root, filePath)
      return restoreImage(journal, root, filePath, sessionId)
    },
    dispose() {
      for (const entry of roots.values()) revokeRoots(ctx.allowlist, entry.granted)
      roots.clear()
    }
  }
}
