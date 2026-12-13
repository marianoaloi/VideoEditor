// Video Triage screen + key L edge cases (tester): no model remembered, a .maloi without focus
// classes, switching video while the analysis runs, the progress bar and the File menu entry.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcResult } from '@shared/domain/errors'
import type { MediaInfo } from '@shared/domain/media'
import type { Session } from '@shared/domain/session'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import type { InvokeChannel, RendererApi } from '@shared/ipc/contract'
import { setBridge } from '../../app/api'
import { allHandlers, clearHandlers } from '../../app/keymap/registry'
import { createAppStore } from '../../app/store'
import { settingsReceived } from '../settings/settingsSlice'
import VideoTriageScreen from './VideoTriageScreen'
import { rangesReplaced, sessionOpened } from './videoTriageSlice'

vi.mock('../../components/MediaPlayer/MediaPlayer', () => ({ default: () => <div data-testid="player" /> }))
vi.mock('../../components/CropDialog', () => ({ default: () => null }))
vi.mock('../../components/ZoomViewer', () => ({ default: () => null }))

type Handler = (request: unknown) => IpcResult<unknown> | Promise<IpcResult<unknown>>

const INFO = (path: string): MediaInfo => ({
  path,
  container: 'mov,mp4',
  formatLongName: null,
  durationMs: 60_000,
  sizeBytes: 5_242_880,
  bitrateKbps: 400,
  hasVideo: true,
  width: 640,
  height: 360,
  displayWidth: 640,
  displayHeight: 360,
  rotation: 0,
  fps: 25,
  videoCodec: 'h264',
  pixFmt: 'yuv420p',
  hasAudio: true,
  audioCodec: 'aac',
  audioChannels: 2,
  streamCount: 2
})

const session: Session = {
  id: 's1',
  root: '/in',
  recursive: false,
  kind: 'video',
  sort: 'size-desc',
  items: [0, 1, 2].map((n) => ({
    id: `i${n}`,
    path: `/in/v${n}.mp4`,
    relDir: '',
    name: `v${n}.mp4`,
    sizeBytes: 5_242_880,
    mtimeMs: 1,
    kind: 'video' as const
  })),
  openedAt: 0,
  skippedDirs: []
}

const calls: { channel: string; request: unknown }[] = []
let handlers: Partial<Record<InvokeChannel, Handler>> = {}
const listeners = new Map<string, Set<(payload: unknown) => void>>()

function install(): void {
  calls.length = 0
  listeners.clear()
  handlers = {
    'media:probe': (r) => ({ ok: true, data: INFO((r as { path: string }).path) }),
    'media:prefetch': () => ({ ok: true, data: { queued: 0 } }),
    'jobs:readJob': () => ({ ok: true, data: { found: false, job: null, format: null, warnings: [] } }),
    'focus:cancel': () => ({ ok: true, data: undefined })
  }
  const bridge: RendererApi = {
    invoke: (channel, request) => {
      calls.push({ channel, request })
      const handler = handlers[channel]
      const result =
        handler === undefined
          ? { ok: false as const, error: { code: 'NOT_IMPLEMENTED' as const, message: channel } }
          : handler(request)
      return Promise.resolve(result as never)
    },
    on: (channel, listener) => {
      const set = listeners.get(channel) ?? new Set()
      set.add(listener as (payload: unknown) => void)
      listeners.set(channel, set)
      return () => set.delete(listener as (payload: unknown) => void)
    },
    getPathForFile: () => ''
  }
  setBridge(bridge)
}

async function mount(maloiPath: string | null) {
  const store = createAppStore()
  store.dispatch(settingsReceived({ ...DEFAULT_SETTINGS, videoTriage: { ...DEFAULT_SETTINGS.videoTriage, maloiPath } }))
  render(
    <Provider store={store}>
      <VideoTriageScreen />
    </Provider>
  )
  act(() => {
    store.dispatch(sessionOpened(session))
  })
  await waitFor(() => expect(store.getState().mediaInfo.byPath['/in/v0.mp4']?.status).toBe('ready'))
  await waitFor(() => expect(store.getState().videoTriage.handlesReady).toBe(true))
  return store
}

function press(id: string): void {
  const binding = allHandlers().find((b) => b.id === id)
  if (binding === undefined) throw new Error(`binding ${id} is not registered`)
  act(() => {
    binding.run({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } as KeyboardEvent)
  })
}

const channels = () => calls.map((c) => c.channel)
type Store = Awaited<ReturnType<typeof mount>>
const toasts = (store: Store) => store.getState().notifications.queue.map((n) => `${n.severity}:${n.message}`)

beforeEach(() => {
  clearHandlers()
  install()
})
afterEach(() => {
  setBridge(null)
  clearHandlers()
})

describe('Video Triage, key L edge cases', () => {
  it('L with no model remembered opens the .maloi dialog; cancelling it analyses nothing', async () => {
    handlers['app:openFilesDialog'] = () => ({ ok: true, data: { canceled: true, paths: [] } })
    const store = await mount(null)
    press('videoTriage.focusCut')
    await waitFor(() => expect(channels()).toContain('app:openFilesDialog'))
    const dialog = calls.find((c) => c.channel === 'app:openFilesDialog')?.request
    expect(dialog).toMatchObject({ multi: false, filters: [{ extensions: ['maloi'] }] })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Focus analysis' })).not.toBeInTheDocument())
    expect(channels()).not.toContain('focus:analyse')
    expect(channels()).not.toContain('settings:update')
    expect(store.getState().videoTriage.draft.ranges).toEqual([])
  })

  it('a .maloi without focus classes: warning toast, the ranges already set stay', async () => {
    handlers['focus:analyse'] = () => ({ ok: true, data: { requestId: 'x', outcome: 'noFocusClasses', ranges: [] } })
    const store = await mount('/m/a.maloi')
    act(() => {
      store.dispatch(rangesReplaced([[5000, 9000]]))
    })
    press('videoTriage.focusCut')
    await waitFor(() => expect(toasts(store)).toContain('warning:The .maloi file has no "focus" classes'))
    expect(store.getState().videoTriage.draft.ranges).toEqual([[5000, 9000]])
  })

  it('switching video while it runs cancels that request and ignores its late result', async () => {
    let finish: (r: IpcResult<unknown>) => void = () => undefined
    handlers['focus:analyse'] = () => new Promise((resolve) => (finish = resolve))
    const store = await mount('/m/a.maloi')
    press('videoTriage.focusCut')
    await waitFor(() => expect(channels()).toContain('focus:analyse'))
    const { requestId, videoPath } = calls.find((c) => c.channel === 'focus:analyse')?.request as {
      requestId: string
      videoPath: string
    }
    expect(videoPath).toBe('/in/v0.mp4')
    press('videoTriage.skip')
    await waitFor(() => expect(store.getState().videoTriage.cursor).toBe(1))
    await waitFor(() => expect(calls.find((c) => c.channel === 'focus:cancel')?.request).toEqual({ requestId }))
    await act(async () => {
      finish({ ok: true, data: { requestId, outcome: 'done', ranges: [[0, 4000]] } })
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Focus analysis' })).not.toBeInTheDocument())
    expect(store.getState().videoTriage.draft.ranges).toEqual([])
    expect(toasts(store).some((t) => t.includes('focus groups found'))).toBe(false)
  })

  it('shows the progress bar while running; its Cancel sends focus:cancel; a second L is ignored', async () => {
    let finish: (r: IpcResult<unknown>) => void = () => undefined
    handlers['focus:analyse'] = () => new Promise((resolve) => (finish = resolve))
    await mount('/m/a.maloi')
    press('videoTriage.focusCut')
    const status = await screen.findByRole('status', { name: 'Focus analysis' })
    expect(status).toHaveTextContent('Analysing focus classes 0 / 60 s')
    const { requestId } = calls.find((c) => c.channel === 'focus:analyse')?.request as { requestId: string }
    act(() => {
      for (const l of listeners.get('focus:progress') ?? []) l({ requestId, doneSec: 30, totalSec: 60 })
    })
    expect(status).toHaveTextContent('Analysing focus classes 30 / 60 s')
    press('videoTriage.focusCut')
    expect(calls.filter((c) => c.channel === 'focus:analyse')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(calls.find((c) => c.channel === 'focus:cancel')?.request).toEqual({ requestId }))
    await act(async () => {
      finish({ ok: true, data: { requestId, outcome: 'cancelled', ranges: [] } })
      await Promise.resolve()
    })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Focus analysis' })).not.toBeInTheDocument())
  })

  it('File > "Cut by focus classes (L)" runs the analysis and loads the groups as ranges', async () => {
    handlers['focus:analyse'] = () => ({
      ok: true,
      data: { requestId: 'x', outcome: 'done', ranges: [[1000, 4000], [20_000, 26_000]] }
    })
    const store = await mount('/m/a.maloi')
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cut by focus classes (L)' }))
    await waitFor(() =>
      expect(store.getState().videoTriage.draft.ranges).toEqual([
        [1000, 4000],
        [20_000, 26_000]
      ])
    )
    expect(toasts(store)).toContain('success:2 focus groups found')
  })
})

describe('Video Triage, key K edge cases', () => {
  it('K runs the quick search and adds the single range', async () => {
    handlers['focus:quickFind'] = () => ({
      ok: true,
      data: { requestId: 'x', outcome: 'done', range: [3000, 9000] }
    })
    const store = await mount('/m/a.maloi')
    press('videoTriage.quickFocusFind')
    await waitFor(() => expect(store.getState().videoTriage.draft.ranges).toEqual([[3000, 9000]]))
    expect(toasts(store)).toContain('success:Focus range selected')
    const request = calls.find((c) => c.channel === 'focus:quickFind')?.request
    expect(request).toMatchObject({ videoPath: '/in/v0.mp4', maloiPath: '/m/a.maloi' })
  })

  it('a quick search with no focus found: info toast, the ranges already set stay', async () => {
    handlers['focus:quickFind'] = () => ({
      ok: true,
      data: { requestId: 'x', outcome: 'done', range: null }
    })
    const store = await mount('/m/a.maloi')
    act(() => {
      store.dispatch(rangesReplaced([[5000, 9000]]))
    })
    press('videoTriage.quickFocusFind')
    await waitFor(() => expect(toasts(store)).toContain('info:No focus class found in this video'))
    expect(store.getState().videoTriage.draft.ranges).toEqual([[5000, 9000]])
  })

  it('File > "Quick select by focus (K)" runs the search and adds the range', async () => {
    handlers['focus:quickFind'] = () => ({
      ok: true,
      data: { requestId: 'x', outcome: 'done', range: [1000, 2000] }
    })
    const store = await mount('/m/a.maloi')
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Quick select by focus (K)' }))
    await waitFor(() => expect(store.getState().videoTriage.draft.ranges).toEqual([[1000, 2000]]))
    expect(toasts(store)).toContain('success:Focus range selected')
  })
})
