import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { discoverClassConfig } from './config'

let base: string

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'recognition-config-'))
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

const SAMPLE_CONFIG = { classes: [{ id: 0, class: 'person', key: 'Q' }] }

describe('discoverClassConfig (spec §3.3)', () => {
  it('finds config.config directly in the image directory', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'config.config'), JSON.stringify(SAMPLE_CONFIG))
    const config = await discoverClassConfig(dir)
    expect(config.classes).toEqual(SAMPLE_CONFIG.classes)
  })

  it('falls back to the parent directory', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(base, 'config.config'), JSON.stringify(SAMPLE_CONFIG))
    const config = await discoverClassConfig(dir)
    expect(config.classes).toEqual(SAMPLE_CONFIG.classes)
  })

  it('prefers explicitPath over the directory rules', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'config.config'), JSON.stringify(SAMPLE_CONFIG))
    const explicit = path.join(base, 'other.config')
    await writeFile(explicit, JSON.stringify({ classes: [{ id: 0, class: 'dog' }] }))
    const config = await discoverClassConfig(dir, explicit)
    expect(config.classes).toEqual([{ id: 0, class: 'dog' }])
  })

  it('throws NOT_CONFIGURED (not a crash) when nothing is found and nothing is cancelled', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await expect(discoverClassConfig(dir)).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
  })

  it('quarantines a malformed file as VALIDATION, not an uncaught exception', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'config.config'), 'not json')
    await expect(discoverClassConfig(dir)).rejects.toMatchObject({ code: 'VALIDATION' })
  })

  it('rejects a well-formed JSON file that does not match the schema', async () => {
    const dir = path.join(base, 'images')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'config.config'), JSON.stringify({ classes: 'nope' }))
    await expect(discoverClassConfig(dir)).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})
