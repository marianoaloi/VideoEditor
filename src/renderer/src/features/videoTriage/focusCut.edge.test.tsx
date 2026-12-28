// Edge cases of useFocusCut and FocusProgress (tester): unknown duration, progress events,
// cancel paths, unmount, item switch while the model dialog is open.
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IpcResult } from '@shared/domain/errors'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import type { InvokeChannel, RendererApi } from '@shared/ipc/contract'
import { setBridge } from '../../app/api'
import { createAppStore } from '../../app/store'
import { settingsReceived } from '../settings/settingsSlice'
import FocusProgress from './FocusProgress'
import { useFocusCut, type FocusCutItem } from './useFocusCut'
import { rangesReplaced } from './videoTriageSlice'

type Handler = (request: unknown) => IpcResult<unknown> | Promise<IpcResult<unknown>>
const calls: { channel: string; request: unknown }[] = []
const listeners = new Map<string, Set<(payload: unknown) => void>>()

function install(handlers: Partial<Record<InvokeChannel, Handler>>): void {
  calls.length = 0
  listeners.clear()
  const bridge: RendererApi = {
    invoke: (channel, request) => {
      calls.push({ channel, request })
      const handler = handlers[channel]
      return Promise.resolve(
        (handler === undefined
          ? { ok: false, error: { code: 'NOT_IMPLEMENTED', message: channel } }
          : handler(request)) as never
      )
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
const emit = (channel: string, payload: unknown) => {
  for (const l of listeners.get(channel) ?? []) l(payload)
}
afterEach(() => setBridge(null))

const ok = (data: unknown): IpcResult<unknown> => ({ ok: true, data })
const A: FocusCutItem = { id: 'a', path: '/in/a.mp4' }
const B: FocusCutItem = { id: 'b', path: '/in/b.mp4' }
const channels = () => calls.map((c) => c.channel)
const analyseRequest = () =>
  calls.find((c) => c.channel === 'focus:analyse')?.request as { requestId: string } | undefined

function setup(item: FocusCutItem | null, maloiPath: string | null, durationMs = 9000) {
  const store = createAppStore()
  store.dispatch(settingsReceived(DEFAULT_SETTINGS))
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>
  const hook = renderHook(
    (props: { item: FocusCutItem | null }) => useFocusCut({ item: props.item, durationMs, maloiPath }),
    { wrapper, initialProps: { item } }
  )
  const toasts = () => store.getState().notifications.queue.map((n) => `${n.severity}:${n.message}`)
  return { store, hook, toasts }
}

/** focus:analyse stays pending until `finish` is called. */
function pendingAnalyse(): { handler: Handler; finish: (r: IpcResult<unknown>) => void } {
  let finish: (r: IpcResult<unknown>) => void = () => undefined
  return { handler: () => new Promise((resolve) => (finish = resolve)), finish: (r) => finish(r) }
}

describe('useFocusCut edge cases', () => {
  it('an unknown duration (0) warns and sends nothing', async () => {
    install({})
    const { hook, toasts } = setup(A, 'C:/m/a.maloi', 0)
    await act(() => hook.result.current.start())
    expect(calls).toEqual([])
    expect(toasts()).toContain('warning:The video duration is not known yet')
  })

  it('no current item: start does nothing at all', async () => {
    install({})
    const { hook } = setup(null, null)
    await act(() => hook.result.current.start())
    expect(calls).toEqual([])
  })

  it('progress follows events of its own request only, and listeners are removed afterwards', async () => {
    const pending = pendingAnalyse()
    install({ 'focus:analyse': pending.handler })
    const { hook } = setup(A, 'C:/m/a.maloi')
    let started: Promise<void> = Promise.resolve()
    act(() => {
      started = hook.result.current.start()
    })
    await waitFor(() => expect(analyseRequest()).toBeDefined())
    expect(hook.result.current.progress).toEqual({ doneSec: 0, totalSec: 9 })
    const requestId = analyseRequest()?.requestId
    act(() => emit('focus:progress', { requestId: 'someone-else', doneSec: 7, totalSec: 9 }))
    expect(hook.result.current.progress).toEqual({ doneSec: 0, totalSec: 9 })
    act(() => emit('focus:progress', { requestId, doneSec: 4, totalSec: 9 }))
    expect(hook.result.current.progress).toEqual({ doneSec: 4, totalSec: 9 })
    await act(async () => {
      pending.finish(ok({ requestId, outcome: 'done', ranges: [] }))
      await started
    })
    expect(hook.result.current.progress).toBeNull()
    expect(hook.result.current.running).toBe(false)
    expect(listeners.get('focus:progress')?.size ?? 0).toBe(0)
  })

  it('a CANCELLED error and a "cancelled" outcome are silent and leave the ranges alone', async () => {
    install({ 'focus:analyse': () => ({ ok: false, error: { code: 'CANCELLED', message: 'x' } }) })
    const { store, hook, toasts } = setup(A, 'C:/m/a.maloi')
    store.dispatch(rangesReplaced([[1, 2]]))
    await act(() => hook.result.current.start())
    install({ 'focus:analyse': () => ok({ requestId: 'x', outcome: 'cancelled', ranges: [] }) })
    await act(() => hook.result.current.start())
    expect(toasts()).toEqual([])
    expect(store.getState().videoTriage.draft.ranges).toEqual([[1, 2]])
    expect(hook.result.current.running).toBe(false)
  })

  it('cancel() sends focus:cancel with the running request id; with nothing running it sends nothing', async () => {
    const pending = pendingAnalyse()
    install({ 'focus:analyse': pending.handler, 'focus:cancel': () => ok(undefined) })
    const { hook } = setup(A, 'C:/m/a.maloi')
    act(() => hook.result.current.cancel())
    expect(channels()).toEqual([])
    let started: Promise<void> = Promise.resolve()
    act(() => {
      started = hook.result.current.start()
    })
    await waitFor(() => expect(hook.result.current.running).toBe(true))
    act(() => hook.result.current.cancel())
    await waitFor(() => expect(channels()).toContain('focus:cancel'))
    const cancel = calls.find((c) => c.channel === 'focus:cancel')?.request
    expect(cancel).toEqual({ requestId: analyseRequest()?.requestId })
    await act(async () => {
      pending.finish(ok({ requestId: 'x', outcome: 'cancelled', ranges: [] }))
      await started
    })
  })

  it('unmounting while running cancels the analysis', async () => {
    const pending = pendingAnalyse()
    install({ 'focus:analyse': pending.handler, 'focus:cancel': () => ok(undefined) })
    const { hook } = setup(A, 'C:/m/a.maloi')
    act(() => {
      void hook.result.current.start()
    })
    await waitFor(() => expect(analyseRequest()).toBeDefined())
    hook.unmount()
    await waitFor(() => expect(channels()).toContain('focus:cancel'))
    pending.finish(ok({ requestId: 'x', outcome: 'cancelled', ranges: [] }))
  })

  it('switching item while the model dialog is open: the model is saved but nothing is analysed', async () => {
    let pick: (r: IpcResult<unknown>) => void = () => undefined
    install({
      'app:openFilesDialog': () => new Promise((resolve) => (pick = resolve)),
      'settings:update': () => ok(DEFAULT_SETTINGS),
      'focus:analyse': () => ok({ requestId: 'x', outcome: 'done', ranges: [[0, 1000]] })
    })
    const { store, hook } = setup(A, null)
    let started: Promise<void> = Promise.resolve()
    act(() => {
      started = hook.result.current.start()
    })
    await waitFor(() => expect(channels()).toEqual(['app:openFilesDialog']))
    // A second L while the dialog is open does not open another dialog.
    await act(() => hook.result.current.start())
    expect(channels()).toEqual(['app:openFilesDialog'])
    hook.rerender({ item: B })
    await act(async () => {
      pick(ok({ canceled: false, paths: ['C:/m/b.maloi'] }))
      await started
    })
    expect(channels()).not.toContain('focus:analyse')
    expect(store.getState().videoTriage.draft.ranges).toEqual([])
  })

  it('a failing dialog reports an error and does not analyse', async () => {
    install({ 'app:openFilesDialog': () => ({ ok: false, error: { code: 'INTERNAL', message: 'no dialog' } }) })
    const { hook, toasts } = setup(A, null)
    await act(() => hook.result.current.start())
    expect(channels()).toEqual(['app:openFilesDialog'])
    expect(toasts().some((t) => t.startsWith('error:'))).toBe(true)
    expect(hook.result.current.running).toBe(false)
  })
})

describe('FocusProgress', () => {
  it('shows done / total seconds and a determinate bar', () => {
    render(<FocusProgress progress={{ doneSec: 3, totalSec: 12 }} onCancel={() => undefined} />)
    expect(screen.getByRole('status', { name: 'Focus analysis' })).toHaveTextContent('Analysing focus classes 3 / 12 s')
    expect(screen.getByRole('progressbar', { name: 'Analysing focus classes' })).toHaveAttribute('aria-valuenow', '25')
  })

  it('clamps above 100 % and shows 0 % for an unknown total', () => {
    const { rerender } = render(<FocusProgress progress={{ doneSec: 13, totalSec: 12 }} onCancel={() => undefined} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    rerender(<FocusProgress progress={{ doneSec: 0, totalSec: 0 }} onCancel={() => undefined} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('Cancel calls onCancel', () => {
    const onCancel = vi.fn()
    render(<FocusProgress progress={{ doneSec: 1, totalSec: 2 }} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })
})
