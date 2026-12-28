// videoTriage.maloiPath persistence (tester): settings files written before the field existed
// still load, and a saved path survives a restart (write -> loadSettings).
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { createSettingsWriter, loadSettings, settingsFilePath } from './store'

let dir = ''
let file = ''
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'settings-maloi-'))
  file = settingsFilePath(dir)
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** DEFAULT_SETTINGS as an older version wrote them: no `videoTriage.maloiPath`. */
function legacyFile(videoTriage: Record<string, unknown> | undefined): Record<string, unknown> {
  const legacy: Record<string, unknown> = JSON.parse(JSON.stringify(DEFAULT_SETTINGS))
  if (videoTriage === undefined) delete legacy.videoTriage
  else legacy.videoTriage = videoTriage
  return legacy
}

describe('settings.json without videoTriage.maloiPath', () => {
  it('a full older file loads with maloiPath null, keeping the other values, and no warning', async () => {
    const stored = legacyFile({ analyse: false, errorMoveR: true })
    ;(stored.player as Record<string, unknown>).volume = 0.25
    await writeFile(file, JSON.stringify(stored, null, 2))
    const loaded = loadSettings(file)
    expect(loaded.warnings).toEqual([])
    expect(loaded.settings.videoTriage).toEqual({ analyse: false, errorMoveR: true, maloiPath: null })
    expect(loaded.settings.player.volume).toBe(0.25)
  })

  it('a file without a videoTriage section at all loads the defaults for it', async () => {
    await writeFile(file, JSON.stringify(legacyFile(undefined)))
    const loaded = loadSettings(file)
    expect(loaded.warnings).toEqual([])
    expect(loaded.settings.videoTriage).toEqual(DEFAULT_SETTINGS.videoTriage)
  })

  it('an explicit null stays null', async () => {
    await writeFile(file, JSON.stringify(legacyFile({ analyse: true, errorMoveR: false, maloiPath: null })))
    expect(loadSettings(file).settings.videoTriage.maloiPath).toBeNull()
  })

  it('a missing file gives maloiPath null', () => {
    expect(loadSettings(path.join(dir, 'nope', 'settings.json')).settings.videoTriage.maloiPath).toBeNull()
  })
})

describe('videoTriage.maloiPath round trip', () => {
  it('a saved path is there after a restart', async () => {
    const maloi = path.join(dir, 'models', 'body.maloi')
    const settings = { ...DEFAULT_SETTINGS, videoTriage: { ...DEFAULT_SETTINGS.videoTriage, maloiPath: maloi } }
    await createSettingsWriter(file).save(settings)
    const loaded = loadSettings(file)
    expect(loaded.warnings).toEqual([])
    expect(loaded.settings.videoTriage.maloiPath).toBe(maloi)
  })

  it('a relative or non-string maloiPath does not break loading (only maloiPath falls back to null)', async () => {
    for (const bad of ['models/body.maloi', 42, '']) {
      await writeFile(file, JSON.stringify(legacyFile({ analyse: false, errorMoveR: true, maloiPath: bad })))
      const loaded = loadSettings(file)
      expect(loaded.settings.videoTriage.maloiPath).toBeNull()
      expect(loaded.warnings).toEqual([])
      expect(loaded.settings.videoTriage).toEqual({ analyse: false, errorMoveR: true, maloiPath: null })
      expect(loaded.settings.player).toEqual(DEFAULT_SETTINGS.player)
    }
  })
})
