import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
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
  it('converts x.png to images/x.jpg and writes a 2-line labels/x.txt, removing the originals', async () => {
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
      imagePath: path.join(root, 'images', 'x.jpg')
    })
    expect(existsSync(file)).toBe(false)
    expect(existsSync(path.join(root, 'x.txt'))).toBe(false)
    expect((await sharp(path.join(root, 'images', 'x.jpg')).metadata()).format).toBe('jpeg')
    const label = await readFile(path.join(root, 'labels', 'x.txt'), 'utf8')
    expect(label.trim().split('\n')).toHaveLength(2)
  })

  it('writes a lone newline for an image with no boxes', async () => {
    const file = path.join(root, 'y.png')
    await putPng(file)
    const session = await openFolder()
    await env.ok('recognition:accept', { sessionId: session.sessionId, path: file, boxes: [] })
    const label = await readFile(path.join(root, 'labels', 'y.txt'), 'utf8')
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
    expect(existsSync(path.join(root, 'images', 'z.jpg'))).toBe(true)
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
    expect(existsSync(path.join(root, 'images', 'd.jpg'))).toBe(false)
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

  it('refuses to restore an image that is neither in images/ nor in ignore/', async () => {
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
