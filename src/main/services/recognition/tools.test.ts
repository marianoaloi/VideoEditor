import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Box } from '@shared/domain/recognition'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { createMainContext, createSettingsAccess } from '../../ipc/context'
import { createMediaAllowlist } from '../../ipc/mediaAllowlist'
import { cleanNames, cropImage, expandGif, paintImage, rotate90 } from './tools'

let base: string
const ctx = createMainContext({
  getWindow: () => null,
  settings: createSettingsAccess(DEFAULT_SETTINGS),
  allowlist: createMediaAllowlist(),
  paths: { userData: '', temp: '' },
  trashItem: async () => {},
  newId: (() => {
    let n = 0
    return () => `id-${++n}`
  })()
})

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'recognition-tools-'))
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

function box(partial: Partial<Box> = {}): Box {
  return {
    id: 'b',
    classId: 0,
    cx: 0.2,
    cy: 0.3,
    w: 0.1,
    h: 0.2,
    confidence: 1,
    source: 'user',
    ...partial
  }
}

describe('rotate90 (spec §7 bug 5: boxes must rotate with the image)', () => {
  it('rotates the image 90 degrees ccw and rotates the boxes the same way', async () => {
    const file = path.join(base, 'a.png')
    await sharp({ create: { width: 20, height: 10, channels: 3, background: '#336699' } })
      .png()
      .toFile(file)
    const result = await rotate90(ctx, file, [box()])
    const meta = await sharp(file).metadata()
    expect(meta.width).toBe(10)
    expect(meta.height).toBe(20)
    expect(result.boxes[0]).toMatchObject({ cx: 0.3, cy: 0.8, w: 0.2, h: 0.1 })
    expect(await readdir(path.join(base, DEFAULT_SETTINGS.folders.backup))).toContain('a.png')
  })
})

describe('cropImage (spec §7 bug 8: boxes must clip to the crop)', () => {
  it('crops the image and re-expresses surviving boxes in the crop frame', async () => {
    const file = path.join(base, 'b.png')
    await sharp({ create: { width: 100, height: 100, channels: 3, background: '#336699' } })
      .png()
      .toFile(file)
    const inside = box({ cx: 0.5, cy: 0.5, w: 0.4, h: 0.4 })
    const outside = box({ id: 'gone', cx: 0.05, cy: 0.05, w: 0.02, h: 0.02 })
    const result = await cropImage(ctx, file, { x: 20, y: 20, w: 60, h: 60 }, [inside, outside])
    expect(result.width).toBe(60)
    expect(result.height).toBe(60)
    expect(result.boxes).toHaveLength(1)
    expect(result.boxes[0].cx).toBeCloseTo(0.5)
    const meta = await sharp(file).metadata()
    expect(meta.width).toBe(60)
    expect(meta.height).toBe(60)
  })
})

describe('paintImage ("paint white" tool: bake strokes into the file, ignore that part of it)', () => {
  it('paints a white disc at the stroke, keeps the rest, and backs up the original', async () => {
    const file = path.join(base, 'e.png')
    await sharp({ create: { width: 40, height: 40, channels: 3, background: '#336699' } })
      .png()
      .toFile(file)
    const result = await paintImage(ctx, file, [{ points: [{ x: 10, y: 10 }], radius: 5 }])
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
    const pixelAt = (x: number, y: number): number[] => {
      const offset = (y * info.width + x) * info.channels
      return [...data.subarray(offset, offset + info.channels)]
    }
    expect(pixelAt(10, 10)).toEqual([255, 255, 255])
    expect(pixelAt(39, 39)).not.toEqual([255, 255, 255]) // untouched corner, still the background
    expect(await readdir(path.join(base, DEFAULT_SETTINGS.folders.backup))).toContain('e.png')
    expect(result.backupPath).toContain(DEFAULT_SETTINGS.folders.backup)
  })

  it('interpolates between far-apart points so a fast drag paints a solid line', async () => {
    const file = path.join(base, 'f.png')
    await sharp({ create: { width: 40, height: 10, channels: 3, background: '#336699' } })
      .png()
      .toFile(file)
    await paintImage(ctx, file, [
      {
        points: [
          { x: 2, y: 5 },
          { x: 37, y: 5 }
        ],
        radius: 3
      }
    ])
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
    const pixelAt = (x: number, y: number): number[] => {
      const offset = (y * info.width + x) * info.channels
      return [...data.subarray(offset, offset + info.channels)]
    }
    expect(pixelAt(20, 5)).toEqual([255, 255, 255]) // midpoint of the drag, not just the endpoints
  })
})

describe('expandGif (spec §9 GIF acceptance test)', () => {
  it('splits an animated GIF into one JPEG per frame and renames the source to .oldmotion', async () => {
    const file = path.join(base, 'c.gif')
    const page1 = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#ff0000' }
    })
      .png()
      .toBuffer()
    const page2 = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#00ff00' }
    })
      .png()
      .toBuffer()
    await sharp([page1, page2], { join: { animated: true } })
      .gif()
      .toFile(file)

    const result = await expandGif(file)
    expect(result.frames).toHaveLength(2)
    expect(result.sourceRenamedTo).toBe(`${file}.oldmotion`)
    for (const frame of result.frames) {
      expect((await sharp(frame).metadata()).format).toBe('jpeg')
    }
  })

  it('refuses a still image', async () => {
    const file = path.join(base, 'd.gif')
    await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ff0000' } })
      .gif()
      .toFile(file)
    await expect(expandGif(file)).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})

describe('cleanNames', () => {
  it('replaces - with _ in file names directly under the folder', async () => {
    await writeFile(path.join(base, 'a-b-c.png'), 'x')
    await writeFile(path.join(base, 'plain.png'), 'x')
    await mkdir(path.join(base, 'sub-dir'))
    const result = await cleanNames(base)
    expect(result.renamed).toEqual([
      { from: path.join(base, 'a-b-c.png'), to: path.join(base, 'a_b_c.png') }
    ])
    expect(await readdir(base)).toContain('a_b_c.png')
    expect(await readdir(base)).toContain('sub-dir') // directories are left alone
  })
})
