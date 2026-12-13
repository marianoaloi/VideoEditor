/** The File / Options / Interfaces menu entries of Video Triage (legacy ChoiceVideos menus). */
import type { Settings, SettingsPatch } from '@shared/domain/settings'
import type { VideoTriageFlags } from './videoTriageSlice'
import type { MenuEntry } from './TriageToolbar'

export interface TriageMenuInput {
  hasItem: boolean
  focusRunning: boolean
  flags: VideoTriageFlags
  settings: Settings
  actions: {
    openFolder(): void
    saveTime(): void
    restart(): void
    openCutter(): void
    focusCut(): void
    quickFocusFind(): void
    chooseModel(): void
    setFlags(patch: Partial<VideoTriageFlags>): void
    patchSettings(patch: SettingsPatch): void
    setAlwaysOnTop(value: boolean): void
    zoom(): void
    openDuplicates(): void
  }
}

export interface TriageMenus {
  file: MenuEntry[]
  options: MenuEntry[]
  interfaces: MenuEntry[]
}

export function buildTriageMenus({
  hasItem,
  focusRunning,
  flags,
  settings,
  actions
}: TriageMenuInput): TriageMenus {
  const { analyse, errorMoveR } = settings.videoTriage
  const file: MenuEntry[] = [
    { label: 'Open folder…', onClick: actions.openFolder },
    { label: 'Save time', onClick: actions.saveTime, disabled: !hasItem },
    { label: 'Restart video', onClick: actions.restart, disabled: !hasItem },
    {
      label: 'Cut by focus classes (L)',
      onClick: actions.focusCut,
      disabled: !hasItem || focusRunning
    },
    {
      label: 'Quick select by focus (K)',
      onClick: actions.quickFocusFind,
      disabled: !hasItem || focusRunning
    },
    { label: 'Choose model (.maloi)…', onClick: actions.chooseModel, disabled: focusRunning },
    { label: 'Open the Cutter', onClick: actions.openCutter }
  ]
  const options: MenuEntry[] = [
    {
      label: 'Open recursive',
      checked: flags.recursive,
      onClick: () => actions.setFlags({ recursive: !flags.recursive })
    },
    {
      label: 'Analyse video',
      checked: analyse,
      onClick: () => actions.patchSettings({ videoTriage: { analyse: !analyse } })
    },
    {
      label: 'Error move R',
      checked: errorMoveR,
      onClick: () => actions.patchSettings({ videoTriage: { errorMoveR: !errorMoveR } })
    },
    {
      label: 'Stay on top',
      checked: settings.player.stayOnTop,
      onClick: () => {
        const value = !settings.player.stayOnTop
        actions.patchSettings({ player: { stayOnTop: value } })
        actions.setAlwaysOnTop(value)
      }
    },
    {
      label: 'Scrub on hover',
      checked: flags.scrubOnHover,
      onClick: () => actions.setFlags({ scrubOnHover: !flags.scrubOnHover })
    },
    {
      label: 'Show media information',
      checked: flags.infoVisible,
      onClick: () => actions.setFlags({ infoVisible: !flags.infoVisible })
    },
    { label: 'Zoom', onClick: actions.zoom, disabled: !hasItem }
  ]
  const interfaces: MenuEntry[] = [
    {
      label: 'Enable thumbs',
      checked: settings.thumbs.enabled,
      onClick: () => actions.patchSettings({ thumbs: { enabled: !settings.thumbs.enabled } })
    },
    { label: 'Duplicates (MD5 analysis)', onClick: actions.openDuplicates }
  ]
  return { file, options, interfaces }
}
