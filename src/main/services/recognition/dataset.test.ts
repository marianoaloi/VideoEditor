import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, symlink } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  AcceptRecognitionImageResult,
  Box,
  RecognitionSession,
  RestoreRecognitionImageResult
} from '@shared/domain/recognition'
import { createEnv, touch, type TestEnv } from './testSupport'

let env: TestEnv
let root: string

beforeEach(async () => {
  env = await createEnv()
  root = path.join(env.base, 'in')
  await mkdir(root, { recursive: true })
})
afterEach(async () => {
  await rm(env.base, { recursive: true, force: true })
})

async function putPng(file: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await sharp({ create: { width: 10, height: 10, channels: 3, background: '#336699' } })
    .png()
    .toFile(file)
}

async function openFolder(recursive = false): Promise<RecognitionSession> {
  return env.ok<RecognitionSession>('recognition:openFolder', { dir: root, recursive })
}

function box(partial: Partial<Box> = {}): Box {
  return {
    id: 'b',
    classId: 0,
    cx: 0.5,
    cy: 0.5,
    w: 0.2,
    h: 0.2,
    confidence: 1,
    source: 'user',
    ...partial
  }
}

describe('recognition:accept (spec §9 acceptance test 1)', () => {
  it('converts x.png to tmp/train/images/x.jpg and writes a 2-line tmp/train/labels/x.txt, removing the originals', async () => {
    const file = path.join(root, 'x.png')
    await putPng(file)
    await touch(`${path.join(root, 'x.txt')}`, '0 0.1 0.1 0.1 0.1\n')
    const session = await openFolder()
    const boxes = [box({ classId: 0 }), box({ classId: 1, cx: 0.3 })]
    const result = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes
    })
    expect(result).toMatchObject({
      kind: 'accepted',
      imagePath: path.join(root, 'tmp', 'train', 'images', 'x.jpg')
    })
    expect(existsSync(file)).toBe(false)
    expect(existsSync(path.join(root, 'x.txt'))).toBe(false)
    expect((await sharp(path.join(root, 'tmp', 'train', 'images', 'x.jpg')).metadata()).format).toBe('jpeg')
    const label = await readFile(path.join(root, 'tmp', 'train', 'labels', 'x.txt'), 'utf8')
    expect(label.trim().split('\n')).toHaveLength(2)
  })

  it('writes a lone newline for an image with no boxes', async () => {
    const file = path.join(root, 'y.png')
    await putPng(file)
    const session = await openFolder()
    await env.ok('recognition:accept', { sessionId: session.sessionId, path: file, boxes: [] })
    const label = await readFile(path.join(root, 'tmp', 'train', 'labels', 'y.txt'), 'utf8')
    expect(label).toBe('\n')
  })

  it('moves a .jpg straight across without re-encoding', async () => {
    const file = path.join(root, 'z.jpg')
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ff0000' } })
      .jpeg()
      .toFile(file)
    const session = await openFolder()
    const result = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: []
    })
    expect(result.kind).toBe('accepted')
    expect(existsSync(path.join(root, 'tmp', 'train', 'images', 'z.jpg'))).toBe(true)
  })

  it('runs ignore instead when the item is flagged deleted (spec §4.4 step 1)', async () => {
    const file = path.join(root, 'd.png')
    await putPng(file)
    const session = await openFolder()
    const result = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: [],
      deleted: true
    })
    expect(result).toEqual({ kind: 'ignored', imagePath: path.join(root, 'ignore', 'd.png') })
    expect(existsSync(path.join(root, 'tmp', 'train', 'images', 'd.jpg'))).toBe(false)
  })

  it('split "test" writes image and label to tmp/test and nothing to tmp/train', async () => {
    const file = path.join(root, 't.png')
    await putPng(file)
    const session = await openFolder()
    const result = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: [box()],
      split: 'test'
    })
    expect(result).toMatchObject({
      kind: 'accepted',
      imagePath: path.join(root, 'tmp', 'test', 'images', 't.jpg')
    })
    expect(existsSync(file)).toBe(false)
    expect((await sharp(path.join(root, 'tmp', 'test', 'images', 't.jpg')).metadata()).format).toBe(
      'jpeg'
    )
    const label = await readFile(path.join(root, 'tmp', 'test', 'labels', 't.txt'), 'utf8')
    expect(label.trim().split('\n')).toHaveLength(1)
    expect(existsSync(path.join(root, 'tmp', 'train', 'images', 't.jpg'))).toBe(false)
    expect(existsSync(path.join(root, 'tmp', 'train', 'labels', 't.txt'))).toBe(false)
    expect(existsSync(path.join(root, 'tmp', 'train'))).toBe(false)
  })

  it('defaults to the train split when no split is given', async () => {
    const file = path.join(root, 'u.png')
    await putPng(file)
    const session = await openFolder()
    await env.ok('recognition:accept', { sessionId: session.sessionId, path: file, boxes: [] })
    expect(existsSync(path.join(root, 'tmp', 'train', 'labels', 'u.txt'))).toBe(true)
    expect(existsSync(path.join(root, 'tmp', 'test'))).toBe(false)
  })

  it('a deleted item with split "test" still goes to ignore/, not tmp/', async () => {
    const file = path.join(root, 'g.png')
    await putPng(file)
    const session = await openFolder()
    const result = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: [],
      deleted: true,
      split: 'test'
    })
    expect(result).toEqual({ kind: 'ignored', imagePath: path.join(root, 'ignore', 'g.png') })
    expect(existsSync(path.join(root, 'ignore', 'g.png'))).toBe(true)
    expect(existsSync(path.join(root, 'tmp'))).toBe(false)
  })
})

describe('recognition:ignore / recognition:restore (spec §9)', () => {
  it('ignore moves the image to ignore/, and restore (Prev) moves it back', async () => {
    const file = path.join(root, 'a.png')
    await putPng(file)
    const session = await openFolder()
    const ignored = await env.ok<{ imagePath: string }>('recognition:ignore', {
      sessionId: session.sessionId,
      path: file
    })
    expect(ignored.imagePath).toBe(path.join(root, 'ignore', 'a.png'))
    expect(existsSync(file)).toBe(false)

    const restored = await env.ok<RestoreRecognitionImageResult>('recognition:restore', {
      sessionId: session.sessionId,
      path: ignored.imagePath
    })
    expect(restored.imagePath).toBe(path.join(root, 'a.png'))
    expect(existsSync(restored.imagePath)).toBe(true)
  })

  it('restoring an accepted image moves the image back and its label back to a root sidecar', async () => {
    const file = path.join(root, 'b.png')
    await putPng(file)
    const session = await openFolder()
    const accepted = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: [box()]
    })
    expect(accepted.kind).toBe('accepted')
    if (accepted.kind !== 'accepted') throw new Error('unreachable')

    const restored = await env.ok<RestoreRecognitionImageResult>('recognition:restore', {
      sessionId: session.sessionId,
      path: accepted.imagePath
    })
    expect(restored.imagePath).toBe(path.join(root, 'b.jpg'))
    expect(existsSync(restored.imagePath)).toBe(true)
    expect(existsSync(accepted.labelPath)).toBe(false)
    expect(existsSync(path.join(root, 'b.txt'))).toBe(true)
  })

  it('restoring from tmp/test brings the image and its label back to the root', async () => {
    const file = path.join(root, 'r.png')
    await putPng(file)
    const session = await openFolder()
    const accepted = await env.ok<AcceptRecognitionImageResult>('recognition:accept', {
      sessionId: session.sessionId,
      path: file,
      boxes: [box()],
      split: 'test'
    })
    if (accepted.kind !== 'accepted') throw new Error('unreachable')
    expect(accepted.labelPath).toBe(path.join(root, 'tmp', 'test', 'labels', 'r.txt'))

    const restored = await env.ok<RestoreRecognitionImageResult>('recognition:restore', {
      sessionId: session.sessionId,
      path: accepted.imagePath
    })
    expect(restored.imagePath).toBe(path.join(root, 'r.jpg'))
    expect(existsSync(restored.imagePath)).toBe(true)
    expect(existsSync(accepted.imagePath)).toBe(false)
    expect(existsSync(accepted.labelPath)).toBe(false)
    expect((await readFile(path.join(root, 'r.txt'), 'utf8')).trim().split('\n')).toHaveLength(1)
  })

  it('refuses to restore an image that is neither in tmp/*/images nor in ignore/', async () => {
    const file = path.join(root, 'c.png')
    await putPng(file)
    const session = await openFolder()
    const result = await env.call('recognition:restore', {
      sessionId: session.sessionId,
      path: file
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })
})

describe('recognition:readLabels', () => {
  const A = '0 0.5 0.5 0.2 0.2\n'
  const B = '1 0.1 0.1 0.1 0.1\n'

  /** Opens `root` and reads the labels of one image in it. */
  async function readLabels(image: string): Promise<Box[] | null> {
    const session = await openFolder(true)
    return env.ok('recognition:readLabels', {
      sessionId: session.sessionId,
      path: image,
      classCount: 2
    })
  }

  it('reads the .txt next to the image, and returns null without one', async () => {
    await touch(path.join(root, 'x.txt'), A)
    expect(await readLabels(path.join(root, 'x.png'))).toMatchObject([{ classId: 0, cx: 0.5 }])
    expect(await readLabels(path.join(root, 'y.png'))).toBeNull()
  })

  it('opens a YOLO dataset: labels/ beside the opened images/ folder', async () => {
    await touch(path.join(env.base, 'set', 'labels', 'x.txt'), B)
    root = path.join(env.base, 'set', 'images')
    await mkdir(root)
    expect(await readLabels(path.join(root, 'x.jpg'))).toMatchObject([{ classId: 1, cx: 0.1 }])
    expect(await readLabels(path.join(root, 'y.jpg'))).toBeNull()
  })

  it('prefers the .txt next to the image over the one in labels/', async () => {
    await touch(path.join(root, 'set', 'images', 'x.txt'), A)
    await touch(path.join(root, 'set', 'labels', 'x.txt'), B)
    const image = path.join(root, 'set', 'images', 'x.jpg')
    expect(await readLabels(image)).toMatchObject([{ classId: 0 }])
  })

  it('looks in labels/ only for an image inside an images/ folder', async () => {
    await touch(path.join(root, 'labels', 'x.txt'), B)
    expect(await readLabels(path.join(root, 'photos', 'x.jpg'))).toBeNull()
  })

  it('refuses a labels/ folder that links out of the dataset', async () => {
    await touch(path.join(env.base, 'elsewhere', 'x.txt'), B)
    root = path.join(env.base, 'set', 'images')
    await mkdir(root, { recursive: true })
    await symlink(
      path.join(env.base, 'elsewhere'),
      path.join(env.base, 'set', 'labels'),
      'junction'
    )
    const session = await openFolder()
    const result = await env.call('recognition:readLabels', {
      sessionId: session.sessionId,
      path: path.join(root, 'x.jpg'),
      classCount: 2
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })
})

describe('recognition:openFolder', () => {
  it('rejects a path outside any approved folder', async () => {
    const outside = path.join(env.base, '..', 'definitely-not-approved-' + Date.now())
    const result = await env.call('recognition:openFolder', { dir: outside })
    expect(result).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('an unknown sessionId fails with SESSION_NOT_FOUND', async () => {
    const result = await env.call('recognition:ignore', {
      sessionId: 'nope',
      path: path.join(root, 'x.png')
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'SESSION_NOT_FOUND' } })
  })
})
