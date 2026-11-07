import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcResult } from '@shared/domain/errors'
import type {
  Box,
  ClassConfig,
  RecognitionItem,
  RecognitionSession
} from '@shared/domain/recognition'
import type { InvokeChannel, RendererApi } from '@shared/ipc/contract'
import { setBridge } from '../../app/api'
import { allHandlers, clearHandlers } from '../../app/keymap/registry'
import { createAppStore } from '../../app/store'
import RecognitionScreen from './RecognitionScreen'
import { selectRecognition } from './recognitionSlice'

type Handler = (request: unknown) => IpcResult<unknown> | Promise<IpcResult<unknown>>

interface PanelStubProps {
  item: { id: string; path: string; manualBoxes: Box[] | null }
  index: number
  onActivate: (index: number, source: { width: number; height: number }) => void
  onPress: (
    index: number,
    point: { x: number; y: number },
    source: { width: number; height: number }
  ) => void
  onMove: (index: number, point: { x: number; y: number }) => void
  onRelease: (index: number) => void
  onBoxClick: (index: number, box: Box) => void
}

// Konva needs a real canvas; the panel is replaced by a stub that forwards the callbacks.
vi.mock('./RecognitionPanel', () => ({
  default: (props: PanelStubProps) => (
    <div data-testid="recognition-panel">
      <span data-testid="panel-path">{props.item.path}</span>
      <button
        type="button"
        onClick={() => {
          const source = { width: 100, height: 100 }
          props.onActivate(props.index, source)
          props.onPress(props.index, { x: 10, y: 10 }, source)
          props.onMove(props.index, { x: 60, y: 60 })
          props.onRelease(props.index)
        }}
      >
        draw-box
      </button>
      <button
        type="button"
        onClick={() => {
          const box = props.item.manualBoxes?.[0]
          if (box !== undefined) props.onBoxClick(props.index, box)
        }}
      >
        click-first-box
      </button>
    </div>
  )
}))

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

const config: ClassConfig = {
  classes: [
    { id: 0, class: 'person', key: 'Q' },
    { id: 1, class: 'car', key: 'W' }
  ]
}

const calls: Array<{ channel: string; request: unknown }> = []
let handlers: Partial<Record<InvokeChannel, Handler>> = {}

function install(): void {
  calls.length = 0
  handlers = {
    'app:openDirectoryDialog': () => ({ ok: true, data: { canceled: false, path: '/in' } }),
    'recognition:openFolder': () => ({ ok: true, data: session }),
    'recognition:loadConfig': () => ({ ok: true, data: config }),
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
  await screen.findByRole('button', { name: 'person [Q]' })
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

describe('Recognition box editing (spec §4.3)', () => {
  it('drawing a box then picking a class adds a user box to the active item', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    const boxes = selectRecognition(store.getState()).items[0].manualBoxes
    expect(boxes).toHaveLength(1)
    expect(boxes?.[0]).toMatchObject({ classId: 0, source: 'user' })
  })

  it('picking a class with no pending box removes every box of that class', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
  })

  it('clicking an existing box opens the reclass dialog; picking a class re-classes it', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    await user.click(within(firstPanel).getByRole('button', { name: 'click-first-box' }))
    const dialog = await screen.findByRole('dialog', { name: 'Re-class box' })
    await user.click(within(dialog).getByRole('button', { name: 'car [W]' }))

    const boxes = selectRecognition(store.getState()).items[0].manualBoxes
    expect(boxes).toHaveLength(1)
    expect(boxes?.[0].classId).toBe(1)
  })

  it('Delete in the reclass dialog removes the box', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    await user.click(within(firstPanel).getByRole('button', { name: 'click-first-box' }))
    const dialog = await screen.findByRole('dialog', { name: 'Re-class box' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
  })
})
