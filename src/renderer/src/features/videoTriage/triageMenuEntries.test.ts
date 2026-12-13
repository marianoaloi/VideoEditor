import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { buildTriageMenus, type TriageMenuInput } from './triageMenuEntries'

const actions = () => ({
  openFolder: vi.fn(),
  saveTime: vi.fn(),
  restart: vi.fn(),
  openCutter: vi.fn(),
  focusCut: vi.fn(),
  quickFocusFind: vi.fn(),
  chooseModel: vi.fn(),
  setFlags: vi.fn(),
  patchSettings: vi.fn(),
  setAlwaysOnTop: vi.fn(),
  zoom: vi.fn(),
  openDuplicates: vi.fn()
})
const make = (over: Partial<TriageMenuInput> = {}): TriageMenuInput => ({
  hasItem: true,
  focusRunning: false,
  flags: { recursive: false, scrubOnHover: false, infoVisible: true },
  settings: DEFAULT_SETTINGS,
  actions: actions(),
  ...over
})
const find = (input: TriageMenuInput, label: string) =>
  buildTriageMenus(input).file.find((e) => e.label === label)

describe('buildTriageMenus', () => {
  it('has the focus entries in the File menu', () => {
    const input = make()
    expect(find(input, 'Cut by focus classes (L)')?.disabled).toBe(false)
    find(input, 'Cut by focus classes (L)')?.onClick()
    find(input, 'Choose model (.maloi)…')?.onClick()
    expect(input.actions.focusCut).toHaveBeenCalledOnce()
    expect(input.actions.chooseModel).toHaveBeenCalledOnce()
  })

  it('disables the cut without an item or while running', () => {
    expect(find(make({ hasItem: false }), 'Cut by focus classes (L)')?.disabled).toBe(true)
    expect(find(make({ focusRunning: true }), 'Cut by focus classes (L)')?.disabled).toBe(true)
  })

  it('has the quick focus find entry in the File menu', () => {
    const input = make()
    expect(find(input, 'Quick select by focus (K)')?.disabled).toBe(false)
    find(input, 'Quick select by focus (K)')?.onClick()
    expect(input.actions.quickFocusFind).toHaveBeenCalledOnce()
  })

  it('disables the quick focus find without an item or while running', () => {
    expect(find(make({ hasItem: false }), 'Quick select by focus (K)')?.disabled).toBe(true)
    expect(find(make({ focusRunning: true }), 'Quick select by focus (K)')?.disabled).toBe(true)
  })

  it('keeps the toggles working', () => {
    const input = make()
    const menus = buildTriageMenus(input)
    menus.options.find((e) => e.label === 'Analyse video')?.onClick()
    expect(input.actions.patchSettings).toHaveBeenCalledWith({ videoTriage: { analyse: false } })
  })
})
