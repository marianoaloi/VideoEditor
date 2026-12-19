import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanRecognitionFolder } from './scan'

let base: string
let counter = 0
const newId = (): string => `id-${++counter}`

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'recognition-scan-'))
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('scanRecognitionFolder (spec §4.1)', () => {
  it('lists images and GIFs, sorted by full path, skipping its own output folders', async () => {
    await writeFile(path.join(base, 'b.jpg'), Buffer.alloc(2000))
    await writeFile(path.join(base, 'a.png'), Buffer.alloc(2000))
    await writeFile(path.join(base, 'clip.mp4'), Buffer.alloc(2000))
    await mkdir(path.join(base, 'images'), { recursive: true })
    await writeFile(path.join(base, 'images', 'already-accepted.jpg'), Buffer.alloc(2000))
    await mkdir(path.join(base, 'labels'), { recursive: true })
    await mkdir(path.join(base, 'ignore'), { recursive: true })

    const items = await scanRecognitionFolder({ root: base, recursive: false, newId })
    expect(items.map((i) => i.name)).toEqual(['a.png', 'b.jpg'])
  })

  it('skips files smaller than 1 KB', async () => {
    await writeFile(path.join(base, 'tiny.png'), Buffer.alloc(100))
    await writeFile(path.join(base, 'ok.png'), Buffer.alloc(2000))
    const items = await scanRecognitionFolder({ root: base, recursive: false, newId })
    expect(items.map((i) => i.name)).toEqual(['ok.png'])
  })

  it('recurses when asked, still skipping the output folders at any depth it finds them', async () => {
    await mkdir(path.join(base, 'sub'), { recursive: true })
    await writeFile(path.join(base, 'sub', 'c.png'), Buffer.alloc(2000))
    await writeFile(path.join(base, 'a.png'), Buffer.alloc(2000))
    const items = await scanRecognitionFolder({ root: base, recursive: true, newId })
    expect(items).toHaveLength(2)
  })

  it('skips the root tmp/ output folder (both splits), plus images/, labels/ and ignore/, when recursing', async () => {
    await writeFile(path.join(base, 'a.png'), Buffer.alloc(2000))
    await mkdir(path.join(base, 'sub'), { recursive: true })
    await writeFile(path.join(base, 'sub', 'c.png'), Buffer.alloc(2000))
    for (const dir of [
      path.join('tmp', 'train', 'images'),
      path.join('tmp', 'test', 'images'),
      'images',
      'labels',
      'ignore'
    ]) {
      await mkdir(path.join(base, dir), { recursive: true })
      await writeFile(path.join(base, dir, 'skipped.png'), Buffer.alloc(2000))
    }
    const items = await scanRecognitionFolder({ root: base, recursive: true, newId })
    expect(items.map((i) => i.name)).toEqual(['a.png', 'c.png'])
  })

  it('only skips tmp/ at the root: a nested tmp folder is still scanned', async () => {
    await mkdir(path.join(base, 'sub', 'tmp'), { recursive: true })
    await writeFile(path.join(base, 'sub', 'tmp', 'kept.png'), Buffer.alloc(2000))
    const items = await scanRecognitionFolder({ root: base, recursive: true, newId })
    expect(items.map((i) => i.name)).toEqual(['kept.png'])
  })
})
