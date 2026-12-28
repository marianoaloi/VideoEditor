import { describe, expect, it } from 'vitest'
import {
  applySettingsPatch,
  DEFAULT_SETTINGS,
  parseStoredSettings,
  type SettingsPatch
} from './settings'

describe('applySettingsPatch', () => {
  it('replaces a hook env map so a removed variable is really deleted', () => {
    const withEnv = applySettingsPatch(DEFAULT_SETTINGS, {
      hooks: { moviesL: { env: { A: '1', B: '2' } } }
    } as SettingsPatch)
    expect(withEnv.hooks.moviesL.env).toEqual({ A: '1', B: '2' })

    const trimmed = applySettingsPatch(withEnv, {
      hooks: { moviesL: { env: { A: '1' } } }
    } as SettingsPatch)
    expect(trimmed.hooks.moviesL.env).toEqual({ A: '1' })
  })

  it('still deep-merges other fields', () => {
    const next = applySettingsPatch(DEFAULT_SETTINGS, {
      hooks: { moviesL: { enabled: true } }
    } as SettingsPatch)
    expect(next.hooks.moviesL.enabled).toBe(true)
    expect(next.hooks.moviesL.args).toEqual(DEFAULT_SETTINGS.hooks.moviesL.args)
  })
})

describe('videoTriage.maloiPath', () => {
  it('defaults to null and an old stored section keeps its other values', () => {
    const { settings, warnings } = parseStoredSettings({
      videoTriage: { analyse: false, errorMoveR: true }
    })
    expect(warnings).toEqual([])
    expect(settings.videoTriage).toEqual({ analyse: false, errorMoveR: true, maloiPath: null })
  })

  it('stores a path and can clear it again', () => {
    const set = applySettingsPatch(DEFAULT_SETTINGS, {
      videoTriage: { maloiPath: 'C:/m/a.maloi' }
    } as SettingsPatch)
    expect(set.videoTriage.maloiPath).toBe('C:/m/a.maloi')
    const cleared = applySettingsPatch(set, { videoTriage: { maloiPath: null } } as SettingsPatch)
    expect(cleared.videoTriage.maloiPath).toBeNull()
  })
})
