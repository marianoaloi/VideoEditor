import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { IpcResult } from '@shared/domain/errors'
import type { RecognitionItem, RecognitionSession } from '@shared/domain/recognition'
import type { InvokeChannel, RendererApi } from '@shared/ipc/contract'
import { setBridge } from '../../app/api'
import { allHandlers, clearHandlers } from '../../app/keymap/registry'
import { createAppStore } from '../../app/store'
import RecognitionScreen from './RecognitionScreen'
import { selectRecognition } from './recognitionSlice'

type Handler = (request: unknown) => IpcResult<unknown> | Promise<IpcResult<unknown>>

function item(id: string, path: string): RecognitionItem {
  return {
    id,
    path,
    status: 'pending',
    deleted: false,
    kind: 'image',
    manualBoxes: [],
    aiBoxes: null
  }
}

const session: RecognitionSession = {
  sessionId: 's1',
  root: '/in',
  items: ['a.png', 'b.png', 'c.png', 'd.png', 'e.png'].map((name, i) =>
    item(`i${i}`, `/in/${name}`)
  )
}

const calls: Array<{ channel: string; request: unknown }> = []
let handlers: Partial<Record<InvokeChannel, Handler>> = {}

function install(): void {
  calls.length = 0
  handlers = {
    'app:openDirectoryDialog': () => ({ ok: true, data: { canceled: false, path: '/in' } }),
    'recognition:openFolder': () => ({ ok: true, data: session }),
    'recognition:accept': (r) => {
      const { path } = r as { path: string }
      return {
        ok: true,
        data: {
          kind: 'accepted',
          imagePath: path.replace('/in/', '/in/images/'),
          labelPath: '/in/labels/x.txt'
        }
      }
    },
    'recognition:ignore': (r) => {
      const { path } = r as { path: string }
      return { ok: true, data: { imagePath: path.replace('/in/', '/in/ignore/') } }
    },
    'recognition:restore': (r) => {
      const { path } = r as { path: string }
      const name = path.split('/').pop()
      return { ok: true, data: { imagePath: `/in/${name}` } }
    }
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
    on: () => () => undefined,
    getPathForFile: () => ''
  }
  setBridge(bridge)
}

async function mountAndOpen() {
  const user = userEvent.setup()
  const store = createAppStore()
  render(
    <Provider store={store}>
      <RecognitionScreen />
    </Provider>
  )
  await user.click(screen.getByRole('button', { name: 'Open Folder' }))
  await waitFor(() => expect(selectRecognition(store.getState()).status).toBe('ready'))
  return store
}

function press(id: string): void {
  const binding = allHandlers().find((b) => b.id === id)
  if (binding === undefined) throw new Error(`binding ${id} is not registered`)
  act(() => {
    binding.run({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } as KeyboardEvent)
  })
}

beforeEach(() => {
  clearHandlers()
  install()
})
afterEach(() => {
  setBridge(null)
  clearHandlers()
})

describe('Recognition screen', () => {
  it('opens a folder and shows 4 panels with the item label', async () => {
    await mountAndOpen()
    expect(screen.getAllByTestId('recognition-panel')).toHaveLength(4)
    expect(screen.getByTestId('item-label')).toHaveTextContent('/in/a.png 1/5')
  })

  it('Next accepts the current image and advances', async () => {
    const store = await mountAndOpen()
    press('recognition.next')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(calls.map((c) => c.channel)).toContain('recognition:accept')
    expect(selectRecognition(store.getState()).items[0].status).toBe('accepted')
    expect(screen.getByTestId('item-label')).toHaveTextContent('/in/b.png 2/5')
  })

  it('Ignore moves the current image to ignore/ and advances', async () => {
    const store = await mountAndOpen()
    press('recognition.ignore')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({
      status: 'ignored',
      path: '/in/ignore/a.png'
    })
  })

  it('Prev restores the previous decision and steps back', async () => {
    const store = await mountAndOpen()
    press('recognition.next')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    press('recognition.prev')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(0))
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({
      status: 'pending',
      path: '/in/a.png'
    })
  })

  it('does nothing on Prev when already at the start', async () => {
    const store = await mountAndOpen()
    press('recognition.prev')
    expect(selectRecognition(store.getState()).position).toBe(0)
    expect(calls.map((c) => c.channel)).not.toContain('recognition:restore')
  })
})
