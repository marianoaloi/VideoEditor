import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { afterEach, describe, expect, it } from 'vitest'
import type { IpcResult } from '@shared/domain/errors'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import type { EventChannel, InvokeChannel, RendererApi } from '@shared/ipc/contract'
import { setBridge } from '../../app/api'
import { createAppStore } from '../../app/store'
import { settingsReceived } from '../settings/settingsSlice'
import { useFocusCut } from './useFocusCut'

type Handler = (request: unknown) => IpcResult<unknown> | Promise<IpcResult<unknown>>
const calls: { channel: string; request: unknown }[] = []

function install(handlers: Partial<Record<InvokeChannel, Handler>>): void {
  calls.length = 0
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
    on: (_c: EventChannel) => () => undefined,
    getPathForFile: () => ''
  }
  setBridge(bridge)
}
afterEach(() => setBridge(null))

const ok = (data: unknown): IpcResult<unknown> => ({ ok: true, data })
const A = { id: 'a', path: '/in/a.mp4' }
const B = { id: 'b', path: '/in/b.mp4' }

function setup(item: typeof A | null, maloiPath: string | null) {
  const store = createAppStore()
  store.dispatch(settingsReceived(DEFAULT_SETTINGS))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  )
  const hook = renderHook(
    (props: { item: typeof A | null }) =>
      useFocusCut({ item: props.item, durationMs: 9000, maloiPath }),
    {
      wrapper,
      initialProps: { item }
    }
  )
  const toasts = () => store.getState().notifications.queue.map((n) => `${n.severity}:${n.message}`)
  return { store, hook, toasts }
}

describe('useFocusCut', () => {
  it('replaces the ranges and toasts the group count', async () => {
    install({
      'focus:analyse': () =>
        ok({
          requestId: 'x',
          outcome: 'done',
          ranges: [
            [1000, 4000],
            [6000, 8000]
          ]
        })
    })
    const { store, hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.start())
    expect(store.getState().videoTriage.draft.ranges).toEqual([
      [1000, 4000],
      [6000, 8000]
    ])
    expect(toasts()).toContain('success:2 focus groups found')
    expect(calls[0]?.request).toMatchObject({
      videoPath: '/in/a.mp4',
      maloiPath: 'C:/m/a.maloi',
      durationMs: 9000
    })
    expect(hook.result.current.running).toBe(false)
  })

  it('keeps the ranges and shows an info toast when nothing is found', async () => {
    install({ 'focus:analyse': () => ok({ requestId: 'x', outcome: 'done', ranges: [] }) })
    const { store, hook, toasts } = setup(A, 'C:/m/a.maloi')
    const before = store.getState().videoTriage.draft.ranges
    await act(() => hook.result.current.start())
    expect(store.getState().videoTriage.draft.ranges).toBe(before)
    expect(toasts()).toContain('info:No focus classes found in this video')
  })

  it('warns when the .maloi has no focus classes', async () => {
    install({
      'focus:analyse': () => ok({ requestId: 'x', outcome: 'noFocusClasses', ranges: [] })
    })
    const { hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.start())
    expect(toasts()).toContain('warning:The .maloi file has no "focus" classes')
  })

  it('opens the dialog first when no model is remembered, and stores the choice', async () => {
    install({
      'app:openFilesDialog': () => ok({ canceled: false, paths: ['C:/m/b.maloi'] }),
      'settings:update': () =>
        ok({
          ...DEFAULT_SETTINGS,
          videoTriage: { ...DEFAULT_SETTINGS.videoTriage, maloiPath: 'C:/m/b.maloi' }
        }),
      'focus:analyse': () => ok({ requestId: 'x', outcome: 'done', ranges: [[0, 1000]] })
    })
    const { hook } = setup(A, null)
    await act(() => hook.result.current.start())
    expect(calls.map((c) => c.channel)).toEqual([
      'app:openFilesDialog',
      'settings:update',
      'focus:analyse'
    ])
    expect(calls[0]?.request).toMatchObject({
      filters: [{ name: 'Maloi model', extensions: ['maloi'] }]
    })
    expect(calls[2]?.request).toMatchObject({ maloiPath: 'C:/m/b.maloi' })
  })

  it('does nothing when the dialog is cancelled', async () => {
    install({ 'app:openFilesDialog': () => ok({ canceled: true, paths: [] }) })
    const { hook } = setup(A, null)
    await act(() => hook.result.current.start())
    expect(calls.map((c) => c.channel)).toEqual(['app:openFilesDialog'])
  })

  it('ignores a second start while running, and cancels + discards when the item changes', async () => {
    let finish: (value: IpcResult<unknown>) => void = () => undefined
    install({
      'focus:analyse': () => new Promise((resolve) => (finish = resolve)),
      'focus:cancel': () => ok(undefined)
    })
    const { store, hook } = setup(A, 'C:/m/a.maloi')
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = hook.result.current.start()
    })
    await waitFor(() => expect(hook.result.current.running).toBe(true))
    await act(() => hook.result.current.start())
    expect(calls.filter((c) => c.channel === 'focus:analyse')).toHaveLength(1)
    hook.rerender({ item: B })
    await waitFor(() => expect(calls.some((c) => c.channel === 'focus:cancel')).toBe(true))
    await act(async () => {
      finish(ok({ requestId: 'x', outcome: 'done', ranges: [[0, 1000]] }))
      await first
    })
    expect(store.getState().videoTriage.draft.ranges).not.toEqual([[0, 1000]])
  })

  it('reports an API error as an error toast', async () => {
    install({
      'focus:analyse': () => ({ ok: false, error: { code: 'PROCESS_FAILED', message: 'boom' } })
    })
    const { hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.start())
    expect(toasts().some((t) => t.startsWith('error:') && t.includes('boom'))).toBe(true)
  })
})

describe('useFocusCut.quickFind', () => {
  it('adds the range and toasts success', async () => {
    install({
      'focus:quickFind': () => ok({ requestId: 'x', outcome: 'done', range: [1000, 4000] })
    })
    const { store, hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.quickFind())
    expect(store.getState().videoTriage.draft.ranges).toEqual([[1000, 4000]])
    expect(toasts()).toContain('success:Focus range selected')
    expect(calls[0]?.request).toMatchObject({
      videoPath: '/in/a.mp4',
      maloiPath: 'C:/m/a.maloi',
      durationMs: 9000
    })
    expect(hook.result.current.running).toBe(false)
  })

  it('keeps the ranges and shows an info toast when nothing is found', async () => {
    install({ 'focus:quickFind': () => ok({ requestId: 'x', outcome: 'done', range: null }) })
    const { store, hook, toasts } = setup(A, 'C:/m/a.maloi')
    const before = store.getState().videoTriage.draft.ranges
    await act(() => hook.result.current.quickFind())
    expect(store.getState().videoTriage.draft.ranges).toBe(before)
    expect(toasts()).toContain('info:No focus class found in this video')
  })

  it('warns when the .maloi has no focus classes', async () => {
    install({
      'focus:quickFind': () => ok({ requestId: 'x', outcome: 'noFocusClasses', range: null })
    })
    const { hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.quickFind())
    expect(toasts()).toContain('warning:The .maloi file has no "focus" classes')
  })

  it('opens the dialog first when no model is remembered, and stores the choice', async () => {
    install({
      'app:openFilesDialog': () => ok({ canceled: false, paths: ['C:/m/b.maloi'] }),
      'settings:update': () =>
        ok({
          ...DEFAULT_SETTINGS,
          videoTriage: { ...DEFAULT_SETTINGS.videoTriage, maloiPath: 'C:/m/b.maloi' }
        }),
      'focus:quickFind': () => ok({ requestId: 'x', outcome: 'done', range: [0, 1000] })
    })
    const { hook } = setup(A, null)
    await act(() => hook.result.current.quickFind())
    expect(calls.map((c) => c.channel)).toEqual([
      'app:openFilesDialog',
      'settings:update',
      'focus:quickFind'
    ])
    expect(calls[2]?.request).toMatchObject({ maloiPath: 'C:/m/b.maloi' })
  })

  it('ignores a second quickFind while running, and cancels + discards when the item changes', async () => {
    let finish: (value: IpcResult<unknown>) => void = () => undefined
    install({
      'focus:quickFind': () => new Promise((resolve) => (finish = resolve)),
      'focus:cancel': () => ok(undefined)
    })
    const { store, hook } = setup(A, 'C:/m/a.maloi')
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = hook.result.current.quickFind()
    })
    await waitFor(() => expect(hook.result.current.running).toBe(true))
    await act(() => hook.result.current.quickFind())
    expect(calls.filter((c) => c.channel === 'focus:quickFind')).toHaveLength(1)
    hook.rerender({ item: B })
    await waitFor(() => expect(calls.some((c) => c.channel === 'focus:cancel')).toBe(true))
    await act(async () => {
      finish(ok({ requestId: 'x', outcome: 'done', range: [0, 1000] }))
      await first
    })
    expect(store.getState().videoTriage.draft.ranges).not.toEqual([[0, 1000]])
  })

  it('reports an API error as an error toast', async () => {
    install({
      'focus:quickFind': () => ({ ok: false, error: { code: 'PROCESS_FAILED', message: 'boom' } })
    })
    const { hook, toasts } = setup(A, 'C:/m/a.maloi')
    await act(() => hook.result.current.quickFind())
    expect(toasts().some((t) => t.startsWith('error:') && t.includes('boom'))).toBe(true)
  })
})
