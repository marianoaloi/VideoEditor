/**
 * Rotate/crop/GIF-expand/clean-names tools (spec §4.8). Rotate and crop fix spec §7 bugs 5 and 8
 * by construction: the box transform (`@shared/core/boxMath`) always runs alongside the pixel
 * transform, so a box can never go stale against the image it describes.
 */
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type {
  Box,
  CleanRecognitionNamesResult,
  CropRecognitionImageResult,
  ExpandRecognitionGifResult,
  PaintRecognitionImageResult,
  PaintStroke,
  RotateRecognitionImageResult
} from '@shared/domain/recognition'
import type { Rect } from '@shared/domain/geometry'
import { collisionName } from '@shared/core/naming'
import { clipToCrop, rotateQuarterTurn } from '@shared/core/boxMath'
import { appError } from '../../ipc/errors'
import type { MainContext } from '../../ipc/context'
import { moveEntry, samePath, uniqueName } from '../fileops/fsutil'
import {
  applyEdit,
  detectWritableFormat,
  encode,
  loadOriented,
  paintWhite,
  rotateImage,
  validateCrop
} from '../media/imageOps'

const MAX_BACKUP_NAMES = 1000

/** Writes `originalBytes` to the first free `<folder>/<name>`, then atomically writes `newBytes`. */
async function backupThenWrite(
  file: string,
  backupFolder: string,
  originalBytes: Buffer,
  newBytes: Buffer,
  newId: () => string
): Promise<string> {
  const dir = path.join(path.dirname(file), backupFolder)
  await mkdir(dir, { recursive: true })
  let backupPath: string | null = null
  for (let n = 0; n < MAX_BACKUP_NAMES; n += 1) {
    const target = path.join(dir, collisionName(path.basename(file), n))
    try {
      await writeFile(target, originalBytes, { flag: 'wx' })
      backupPath = target
      break
    } catch (error: unknown) {
      if (Reflect.get(error as object, 'code') !== 'EEXIST') throw error
    }
  }
  if (backupPath === null)
    throw appError('CONFLICT', `Too many backups with the same name for ${file}`)
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${newId()}.tmp`)
  await writeFile(tmp, newBytes)
  await rename(tmp, file)
  return backupPath
}

export async function rotate90(
  ctx: MainContext,
  filePath: string,
  boxes: readonly Box[]
): Promise<RotateRecognitionImageResult> {
  const original = await readFile(filePath)
  const format = await detectWritableFormat(original, filePath)
  const raw = await loadOriented(original)
  const rotated = await rotateImage(raw, 'ccw90')
  const { data } = await encode(rotated, format)
  const backupPath = await backupThenWrite(
    filePath,
    ctx.settings.get().folders.backup,
    original,
    data,
    ctx.newId
  )
  const version = Math.round((await stat(filePath)).mtimeMs)
  return { boxes: boxes.map((box) => rotateQuarterTurn(box, 'ccw')), backupPath, version }
}

export async function cropImage(
  ctx: MainContext,
  filePath: string,
  crop: Rect,
  boxes: readonly Box[]
): Promise<CropRecognitionImageResult> {
  const original = await readFile(filePath)
  const format = await detectWritableFormat(original, filePath)
  const raw = await loadOriented(original)
  const validated = validateCrop(crop, raw)
  const cropped = await applyEdit(raw, {
    crop: validated,
    bright: null,
    contrast: null,
    transpose: null
  })
  const { data } = await encode(cropped, format)
  const backupPath = await backupThenWrite(
    filePath,
    ctx.settings.get().folders.backup,
    original,
    data,
    ctx.newId
  )
  const clipped = boxes
    .map((box) => clipToCrop(box, { width: raw.width, height: raw.height }, validated))
    .filter((box): box is Box => box !== null)
  const version = Math.round((await stat(filePath)).mtimeMs)
  return { boxes: clipped, backupPath, width: cropped.width, height: cropped.height, version }
}

/** Zoom window "paint white" tool: bakes every stroke white into the file (a backup is kept). */
export async function paintImage(
  ctx: MainContext,
  filePath: string,
  strokes: readonly PaintStroke[]
): Promise<PaintRecognitionImageResult> {
  const original = await readFile(filePath)
  const format = await detectWritableFormat(original, filePath)
  const raw = await loadOriented(original)
  const painted = paintWhite(raw, strokes)
  const { data } = await encode(painted, format)
  const backupPath = await backupThenWrite(
    filePath,
    ctx.settings.get().folders.backup,
    original,
    data,
    ctx.newId
  )
  const version = Math.round((await stat(filePath)).mtimeMs)
  return { backupPath, version }
}

/** Splits an animated GIF into JPEG frames and renames the source to `.oldmotion` (spec §4.8). */
export async function expandGif(filePath: string): Promise<ExpandRecognitionGifResult> {
  // Read into memory first: sharp holding the file open by path can leave it locked on Windows,
  // which would make the rename below fail with EBUSY.
  const source = await readFile(filePath)
  const meta = await sharp(source, { animated: true }).metadata()
  const pages = meta.pages ?? 1
  if (pages <= 1) throw appError('VALIDATION', 'Not an animated GIF', { path: filePath })

  const dir = path.dirname(filePath)
  const stem = path.basename(filePath, path.extname(filePath))
  const frames: string[] = []
  for (let i = 0; i < pages; i += 1) {
    const frameData = await sharp(source, { page: i }).jpeg({ quality: 95 }).toBuffer()
    const framePath = path.join(dir, `${stem}.gif_${i}.jpg`)
    await writeFile(framePath, frameData)
    frames.push(framePath)
  }
  const sourceRenamedTo = `${filePath}.oldmotion`
  await rename(filePath, sourceRenamedTo)
  return { frames, sourceRenamedTo }
}

/** File menu "Clean Name": replaces `-` with `_` in every file name directly under `root`. */
export async function cleanNames(root: string): Promise<CleanRecognitionNamesResult> {
  const entries = await readdir(root, { withFileTypes: true })
  const renamed: { from: string; to: string }[] = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.includes('-')) continue
    const from = path.join(root, entry.name)
    const { path: to } = uniqueName(root, entry.name.replaceAll('-', '_'))
    if (samePath(from, to)) continue
    await moveEntry(from, to)
    renamed.push({ from, to })
  }
  return { renamed }
}
