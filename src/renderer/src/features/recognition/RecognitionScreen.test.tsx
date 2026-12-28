import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { createAppStore } from '../../app/store'
import RecognitionScreen from './RecognitionScreen'
import { autoReviewStarted, selectRecognition } from './recognitionSlice'
import { settingsReceived } from '../settings/settingsSlice'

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
  onShiftPress: (index: number) => void
}

// jsdom never resolves an <img> load; stub the measurement so crop tests don't hang.
vi.mock('../imageTriage/imageSize', () => ({
  measureImage: () => Promise.resolve({ width: 100, height: 100 })
}))

interface CropDialogStubProps {
  open: boolean
  onAccept: (result: { crop: { x: number; y: number; w: number; h: number } | null }) => void
  onCancel: () => void
}

// CropDialog is Konva-based; stub it like CropStage elsewhere, forwarding onAccept/onCancel.
vi.mock('../../components/CropDialog', () => ({
  default: (props: CropDialogStubProps) =>
    props.open ? (
      <div data-testid="crop-dialog">
        <button
          type="button"
          onClick={() => props.onAccept({ crop: { x: 1, y: 2, w: 10, h: 10 } })}
        >
          accept-crop
        </button>
        <button type="button" onClick={() => props.onCancel()}>
          cancel-crop
        </button>
      </div>
    ) : null
}))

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
      <button type="button" onClick={() => props.onShiftPress(props.index)}>
        shift-press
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
    aiBoxes: null,
    version: 0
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
  ],
  onnxModel: '/models/best.onnx'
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
      const { path, split } = r as { path: string; split: string }
      return {
        ok: true,
        data: {
          kind: 'accepted',
          imagePath: path.replace('/in/', `/in/tmp/${split}/images/`),
          labelPath: `/in/tmp/${split}/labels/x.txt`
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
    },
    'recognition:predict': (r) => {
      const { paths } = r as { paths: string[] }
      const box = {
        id: 'ai-0',
        classId: 1,
        cx: 0.5,
        cy: 0.5,
        w: 0.2,
        h: 0.2,
        confidence: 0.9,
        source: 'ai' as const
      }
      return {
        ok: true,
        data: {
          taskId: 't1',
          boxesByPath: { [paths[0]]: [box] },
          done: 1,
          failed: 0,
          cancelled: false
        }
      }
    },
    'recognition:readLabels': () => ({
      ok: true,
      data: [
        {
          id: 'file-0',
          classId: 0,
          cx: 0.4,
          cy: 0.4,
          w: 0.1,
          h: 0.1,
          confidence: 1,
          source: 'file' as const
        }
      ]
    }),
    'recognition:rotate90': (r) => {
      const { boxes } = r as { boxes: { id: string }[] }
      return {
        ok: true,
        data: {
          boxes: boxes.map((b) => ({ ...b, cx: 0.9 })),
          backupPath: '/in/bkp/a.png',
          version: 123
        }
      }
    },
    'recognition:crop': (r) => {
      const { boxes } = r as { boxes: { id: string }[] }
      return {
        ok: true,
        data: {
          boxes: boxes.map((b) => ({ ...b, cx: 0.3 })),
          backupPath: '/in/bkp/a.png',
          width: 10,
          height: 10,
          version: 456
        }
      }
    },
    'recognition:paint': () => ({ ok: true, data: { backupPath: '/in/bkp/a.png', version: 789 } }),
    'recognition:cleanNames': () => ({ ok: true, data: { renamed: [] } }),
    'recognition:expandGif': () => ({
      ok: true,
      data: { frames: [], sourceRenamedTo: '/in/x.gif.oldmotion' }
    })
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

class FakeZoomImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 200
  naturalHeight = 150
  private currentSrc = ''
  get src(): string {
    return this.currentSrc
  }
  set src(value: string) {
    this.currentSrc = value
    this.onload?.()
  }
}

function press(id: string): void {
  const binding = allHandlers().find((b) => b.id === id)
  if (binding === undefined) throw new Error(`binding ${id} is not registered`)
  act(() => {
    binding.run({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } as KeyboardEvent)
  })
}

function allHandlersFor(id: string): { keys: readonly string[] } {
  const binding = allHandlers().find((x) => x.id === id)
  if (binding === undefined) throw new Error(`binding ${id} is not registered`)
  return binding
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

  it('the settings "Images shown side by side" count controls how many panels are visible', async () => {
    const user = userEvent.setup()
    const store = createAppStore()
    store.dispatch(settingsReceived({ ...DEFAULT_SETTINGS, recognition: { panelCount: 1 } }))
    render(
      <Provider store={store}>
        <RecognitionScreen />
      </Provider>
    )
    await user.click(screen.getByRole('button', { name: 'Open Folder' }))
    await waitFor(() => expect(selectRecognition(store.getState()).status).toBe('ready'))
    expect(screen.getAllByTestId('recognition-panel')).toHaveLength(1)
  })

  it('shows a Manual/AI/File box-colour legend next to Auto Review', async () => {
    await mountAndOpen()
    expect(screen.getByText('Manual')).toBeVisible()
    expect(screen.getByText('AI')).toBeVisible()
    expect(screen.getByText('File')).toBeVisible()
  })

  it('Next accepts the current image and advances', async () => {
    const store = await mountAndOpen()
    press('recognition.next')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(calls.map((c) => c.channel)).toContain('recognition:accept')
    expect(selectRecognition(store.getState()).items[0].status).toBe('accepted')
    expect(screen.getByTestId('item-label')).toHaveTextContent('/in/b.png 2/5')
  })

  /** The `split` of every `recognition:accept` request sent so far. */
  const acceptSplits = (): unknown[] =>
    calls
      .filter((c) => c.channel === 'recognition:accept')
      .map((c) => (c.request as { split?: unknown }).split)

  it('F / ArrowRight / Space / Next button send split "train"', async () => {
    const store = await mountAndOpen()
    const next = allHandlersFor('recognition.next')
    expect(next.keys).toEqual(expect.arrayContaining(['F', 'ArrowRight', 'Space']))
    expect(next.keys).not.toContain('Ctrl+F')
    press('recognition.next')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(acceptSplits()).toEqual(['train'])
    expect(selectRecognition(store.getState()).items[0].path).toBe('/in/tmp/train/images/a.png')
  })

  it('the Next button sends split "train"', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    await user.click(screen.getByRole('button', { name: 'Next (→)' }))
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(acceptSplits()).toEqual(['train'])
  })

  it('Ctrl+F / Ctrl+D send split "test" and advance', async () => {
    const store = await mountAndOpen()
    expect(allHandlersFor('recognition.nextTest').keys).toEqual(['Ctrl+F', 'Ctrl+D'])
    press('recognition.nextTest')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(acceptSplits()).toEqual(['test'])
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({
      status: 'accepted',
      path: '/in/tmp/test/images/a.png'
    })
    expect(screen.getByTestId('item-label')).toHaveTextContent('/in/b.png 2/5')
  })

  it('Ctrl+V sends split "validation" and advances', async () => {
    const store = await mountAndOpen()
    expect(allHandlersFor('recognition.nextValidation').keys).toEqual(['Ctrl+V'])
    press('recognition.nextValidation')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(acceptSplits()).toEqual(['validation'])
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({
      status: 'accepted',
      path: '/in/tmp/validation/images/a.png'
    })
    expect(screen.getByTestId('item-label')).toHaveTextContent('/in/b.png 2/5')
  })

  it('Prev restores an image accepted into the test split', async () => {
    const store = await mountAndOpen()
    press('recognition.nextTest')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    press('recognition.prev')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(0))
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({
      status: 'pending',
      path: '/in/a.png'
    })
    const restore = calls.find((c) => c.channel === 'recognition:restore')
    expect(restore?.request).toMatchObject({ path: '/in/tmp/test/images/a.png' })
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

describe('Recognition key table (Phase 6)', () => {
  it('1 re-runs AI: clears both sets, predicts, copies AI boxes into manual', async () => {
    const store = await mountAndOpen()
    press('recognition.rerunAi')
    await waitFor(() => {
      const first = selectRecognition(store.getState()).items[0]
      expect(first.aiBoxes).toHaveLength(1)
      expect(first.manualBoxes).toHaveLength(1)
    })
    const first = selectRecognition(store.getState()).items[0]
    expect(first.manualBoxes?.[0]).toMatchObject({ classId: 1, source: 'ai' })
    expect(first.manualBoxes).not.toBe(first.aiBoxes) // deep-copied, not shared
  })

  it('2 reloads the manual boxes from the label sidecar', async () => {
    const store = await mountAndOpen()
    press('recognition.reloadFromFile')
    await waitFor(() => {
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)
    })
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0]).toMatchObject({
      classId: 0,
      source: 'file'
    })
  })

  it('3 toggles hideTags without touching any file', async () => {
    const store = await mountAndOpen()
    calls.length = 0
    press('recognition.hideTags')
    expect(selectRecognition(store.getState()).hideTags).toBe(true)
    press('recognition.hideTags')
    expect(selectRecognition(store.getState()).hideTags).toBe(false)
    expect(calls).toEqual([])
  })

  it('4 clears all boxes of the active item', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)

    press('recognition.clearBoxes')
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
  })

  it('End rotates the active image; the boxes come back from main already rotated', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.rotate')
    await waitFor(() => {
      expect(selectRecognition(store.getState()).items[0].version).toBe(123)
    })
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].cx).toBe(0.9)
  })

  it('Ctrl+Shift+F copies AI boxes to manual, then accepts and advances', async () => {
    const store = await mountAndOpen()
    press('recognition.rerunAi')
    await waitFor(() => {
      expect(selectRecognition(store.getState()).items[0].aiBoxes).toHaveLength(1)
    })
    press('recognition.copyAiThenNext')
    await waitFor(() => expect(selectRecognition(store.getState()).position).toBe(1))
    expect(selectRecognition(store.getState()).items[0]).toMatchObject({ status: 'accepted' })
    expect(allHandlersFor('recognition.copyAiThenNext').keys).toContain('Ctrl+Shift+F')
    const accepts = calls.filter((c) => c.channel === 'recognition:accept')
    expect(accepts.map((c) => (c.request as { split?: unknown }).split)).toEqual(['train'])
  })

  it('pressing a configured class key behaves like clicking its button', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    press('recognition.class.0')
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].classId).toBe(0)
  })

  it('warns when a configured class key collides with a built-in shortcut', async () => {
    handlers['recognition:loadConfig'] = () => ({
      ok: true,
      data: { classes: [{ id: 0, class: 'person', key: 'A' }] }
    })
    const user = userEvent.setup()
    const store = createAppStore()
    render(
      <Provider store={store}>
        <RecognitionScreen />
      </Provider>
    )
    await user.click(screen.getByRole('button', { name: 'Open Folder' }))
    await waitFor(() => expect(selectRecognition(store.getState()).status).toBe('ready'))
    expect(await screen.findByText(/Class key collision/)).toBeInTheDocument()
  })
})

describe('Recognition auto-review (spec §4.7)', () => {
  it('stops immediately when the file and AI tags disagree', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    await user.click(screen.getByRole('checkbox', { name: 'Auto Review' }))
    await waitFor(() => {
      expect(selectRecognition(store.getState()).autoReviewStop).toMatchObject({
        kind: 'class',
        position: 0
      })
    })
    expect(selectRecognition(store.getState()).position).toBe(0)
    expect(selectRecognition(store.getState()).autoReview).toBe(false)
    expect(await screen.findByText('Diff type tags - 1')).toBeInTheDocument()
  })

  it('auto-accepts matching images, stopping at the first real mismatch', async () => {
    const matching = {
      id: 'm',
      classId: 0,
      cx: 0.5,
      cy: 0.5,
      w: 0.2,
      h: 0.2,
      confidence: 1,
      source: 'file' as const
    }
    handlers['recognition:readLabels'] = () => ({ ok: true, data: [matching] })
    handlers['recognition:predict'] = (r) => {
      const { paths } = r as { paths: string[] }
      const path = paths[0]
      const mismatched = path.endsWith('c.png')
      const aiBox = { ...matching, id: 'ai', source: 'ai' as const, classId: mismatched ? 9 : 0 }
      return {
        ok: true,
        data: {
          taskId: 't',
          boxesByPath: { [path]: [aiBox] },
          done: 1,
          failed: 0,
          cancelled: false
        }
      }
    }
    const user = userEvent.setup()
    const store = await mountAndOpen()
    await user.click(screen.getByRole('checkbox', { name: 'Auto Review' }))
    await waitFor(() => expect(selectRecognition(store.getState()).autoReviewStop).not.toBeNull())

    const state = selectRecognition(store.getState())
    expect(state.position).toBe(2) // a.png, b.png auto-accepted; stopped at c.png
    expect(state.autoReviewStop).toMatchObject({ kind: 'class', position: 2 })
    expect(state.items[0].status).toBe('accepted')
    expect(state.items[1].status).toBe('accepted')
    const accepts = calls.filter((c) => c.channel === 'recognition:accept')
    expect(accepts.map((c) => (c.request as { split?: unknown }).split)).toEqual(['train', 'train'])
  })

  it('Prev turns auto-review off (spec §4.4)', async () => {
    const store = await mountAndOpen()
    store.dispatch(autoReviewStarted())
    expect(selectRecognition(store.getState()).autoReview).toBe(true)
    press('recognition.prev')
    expect(selectRecognition(store.getState()).autoReview).toBe(false)
  })
})

describe('Recognition zoom window (spec §4.9)', () => {
  it('Ctrl+S opens the zoom window over the active image, with its boxes overlaid', async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    expect(within(dialog).getAllByTestId('recognition-zoom-box')).toHaveLength(1)
  })

  it('clicking a box in the zoom window opens the reclass dialog', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.zoom')
    const zoomDialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    await user.click(within(zoomDialog).getByTestId('recognition-zoom-box'))

    const reclassDialog = await screen.findByRole('dialog', { name: 'Re-class box' })
    await user.click(within(reclassDialog).getByRole('button', { name: 'car [W]' }))
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].classId).toBe(1)
  })

  it('Escape closes the zoom window', async () => {
    await mountAndOpen()
    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    expect(allHandlersFor('recognitionZoom.close').keys).toEqual(['Escape', 'Ctrl+S', 'Space'])
    press('recognitionZoom.close')
    await waitFor(() => expect(dialog).not.toBeVisible())
  })

  it("shows each box's class name as a label in the zoom window", async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    expect(within(dialog).getByTestId('recognition-zoom-box-label')).toHaveTextContent('person')
  })

  it('Shift+drag draws a box in the zoom window; picking a class adds it', async () => {
    const user = userEvent.setup()
    class FakeZoomImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 200
      naturalHeight = 150
      private currentSrc = ''
      get src(): string {
        return this.currentSrc
      }
      set src(value: string) {
        this.currentSrc = value
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const store = await mountAndOpen()
      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
      // Image is 200x150, viewport falls back to 900x560: the picture is centred, so pan is
      // (350, 205) -- these screen points land inside it (natural ~50..100, ~45..95).
      fireEvent.pointerDown(overlay, { shiftKey: true, button: 0, clientX: 400, clientY: 250 })
      fireEvent.pointerMove(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })
      fireEvent.pointerUp(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })
      expect(dialog).toBeVisible() // a real drag must not be treated as a Shift click

      await user.click(within(dialog).getByRole('button', { name: 'person [Q]' }))

      const boxes = selectRecognition(store.getState()).items[0].manualBoxes
      expect(boxes).toHaveLength(1)
      expect(boxes?.[0]).toMatchObject({ classId: 0, source: 'user' })
      expect(boxes?.[0].w).toBeGreaterThan(0)
      expect(boxes?.[0].h).toBeGreaterThan(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('Paint button (no keyboard shortcut) + drag + Apply paint bakes a white stroke into the file', async () => {
    const user = userEvent.setup()
    class FakeZoomImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 200
      naturalHeight = 150
      private currentSrc = ''
      get src(): string {
        return this.currentSrc
      }
      set src(value: string) {
        this.currentSrc = value
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const store = await mountAndOpen()
      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')

      await user.click(within(dialog).getByRole('button', { name: 'Paint' }))
      expect(within(dialog).queryByRole('button', { name: 'Apply paint' })).not.toBeInTheDocument()

      // Same pan/scale as the Shift+drag test: a plain drag paints instead of panning.
      fireEvent.pointerDown(overlay, { button: 0, clientX: 400, clientY: 250 })
      fireEvent.pointerMove(overlay, { button: 0, clientX: 420, clientY: 270 })
      fireEvent.pointerUp(overlay, { button: 0, clientX: 420, clientY: 270 })
      expect(dialog).toBeVisible() // a plain click/drag never closes the window

      await user.click(within(dialog).getByRole('button', { name: 'Apply paint' }))

      const paintCall = calls.find((c) => c.channel === 'recognition:paint')
      expect(paintCall?.request).toMatchObject({ path: '/in/a.png' })
      const strokes = (paintCall?.request as { strokes: { points: unknown[] }[] }).strokes
      expect(strokes).toHaveLength(1)
      expect(strokes[0]?.points.length).toBeGreaterThan(1)
      await waitFor(() => expect(selectRecognition(store.getState()).items[0].version).toBe(789))
      expect(within(dialog).queryByRole('button', { name: 'Apply paint' })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('holding Shift over the picture shows a crosshair cursor; releasing it resets to default', async () => {
    await mountAndOpen()
    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
    expect(getComputedStyle(overlay).cursor).toBe('default')

    fireEvent.keyDown(window, { key: 'Shift' })
    expect(getComputedStyle(overlay).cursor).toBe('crosshair')

    fireEvent.keyUp(window, { key: 'Shift' })
    expect(getComputedStyle(overlay).cursor).toBe('default')
  })

  it('Shift alone (no mouse move) puts the crosshair on the overlay, canvas and boxes', async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
    const canvas = within(dialog).getByLabelText('Zoomed picture')
    const zoomBox = within(dialog).getByTestId('recognition-zoom-box')
    expect(canvas.style.cursor).toBe('grab')
    expect(getComputedStyle(zoomBox).cursor).toBe('pointer')

    fireEvent.keyDown(window, { key: 'Shift' })
    expect(getComputedStyle(overlay).cursor).toBe('crosshair')
    expect(canvas.style.cursor).toBe('crosshair')
    expect(getComputedStyle(zoomBox).cursor).toBe('crosshair')

    fireEvent.keyUp(window, { key: 'Shift' })
    expect(getComputedStyle(overlay).cursor).toBe('default')
    expect(canvas.style.cursor).toBe('grab')
    expect(getComputedStyle(zoomBox).cursor).toBe('pointer')
  })

  it('Shift+press on a panel image makes that panel active and opens the zoom window on it', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const panels = screen.getAllByTestId('recognition-panel')
    await user.click(within(panels[1]).getByRole('button', { name: 'shift-press' }))

    const dialog = await screen.findByRole('dialog', { name: '/in/b.png' })
    expect(dialog).toBeVisible()
    // Opening the zoom window must not start drawing a box.
    expect(selectRecognition(store.getState()).items[1].manualBoxes).toHaveLength(0)
    expect(within(dialog).queryAllByTestId('recognition-zoom-box')).toHaveLength(0)
  })

  it('a Shift+drag that wanders back to its start does not close the zoom window', async () => {
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const store = await mountAndOpen()
      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
      const shift = { shiftKey: true, button: 0 }
      fireEvent.pointerDown(overlay, { ...shift, clientX: 400, clientY: 250 })
      fireEvent.pointerMove(overlay, { ...shift, clientX: 450, clientY: 300 })
      fireEvent.pointerMove(overlay, { ...shift, clientX: 401, clientY: 251 })
      fireEvent.pointerUp(overlay, { ...shift, clientX: 401, clientY: 251 })

      expect(dialog).toBeVisible()
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a Shift press released in place (within 4 px) closes the zoom window', async () => {
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const store = await mountAndOpen()
      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
      fireEvent.pointerDown(overlay, { shiftKey: true, button: 0, clientX: 400, clientY: 250 })
      fireEvent.pointerUp(overlay, { shiftKey: true, button: 0, clientX: 400, clientY: 250 })

      await waitFor(() => expect(dialog).not.toBeVisible())
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a configured class key adds a drawn box in the zoom window, or removes the class with none pending', async () => {
    const user = userEvent.setup()
    class FakeZoomImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 200
      naturalHeight = 150
      private currentSrc = ''
      get src(): string {
        return this.currentSrc
      }
      set src(value: string) {
        this.currentSrc = value
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const store = await mountAndOpen()
      const [firstPanel] = screen.getAllByTestId('recognition-panel')
      await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
      await user.click(screen.getByRole('button', { name: 'person [Q]' }))

      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
      fireEvent.pointerDown(overlay, { shiftKey: true, button: 0, clientX: 400, clientY: 250 })
      fireEvent.pointerMove(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })
      fireEvent.pointerUp(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })

      press('recognitionZoom.class.1') // "car [W]": adds the pending box as a second, car box
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(2)
      expect(selectRecognition(store.getState()).items[0].manualBoxes?.[1]).toMatchObject({
        classId: 1,
        source: 'user'
      })

      press('recognitionZoom.class.0') // "person [Q]", nothing pending: removes every person box
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)
      expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].classId).toBe(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("warns when a configured class key collides with one of the zoom window's own shortcuts", async () => {
    handlers['recognition:loadConfig'] = () => ({
      ok: true,
      data: { classes: [{ id: 0, class: 'person', key: 'F' }] }
    })
    const user = userEvent.setup()
    const store = createAppStore()
    render(
      <Provider store={store}>
        <RecognitionScreen />
      </Provider>
    )
    await user.click(screen.getByRole('button', { name: 'Open Folder' }))
    await waitFor(() => expect(selectRecognition(store.getState()).status).toBe('ready'))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    expect(within(dialog).getByText(/Class key collision/)).toBeInTheDocument()
    // The fixed "Fit" shortcut wins: no "recognitionZoom.class.0" binding got registered for it.
    expect(() => press('recognitionZoom.class.0')).toThrow()
  })

  it('a class key "P" picks that class instead of toggling paint (paint has no keyboard shortcut)', async () => {
    handlers['recognition:loadConfig'] = () => ({
      ok: true,
      data: { classes: [{ id: 0, class: 'pedestrian', key: 'P' }] }
    })
    class FakeZoomImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 200
      naturalHeight = 150
      private currentSrc = ''
      get src(): string {
        return this.currentSrc
      }
      set src(value: string) {
        this.currentSrc = value
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', FakeZoomImage)
    try {
      const user = userEvent.setup()
      const store = createAppStore()
      render(
        <Provider store={store}>
          <RecognitionScreen />
        </Provider>
      )
      await user.click(screen.getByRole('button', { name: 'Open Folder' }))
      await waitFor(() => expect(selectRecognition(store.getState()).status).toBe('ready'))

      press('recognition.zoom')
      const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
      expect(within(dialog).queryByText(/Class key collision/)).not.toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Paint' })).toBeInTheDocument()

      const overlay = within(dialog).getByTestId('recognition-zoom-overlay')
      fireEvent.pointerDown(overlay, { shiftKey: true, button: 0, clientX: 400, clientY: 250 })
      fireEvent.pointerMove(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })
      fireEvent.pointerUp(overlay, { shiftKey: true, button: 0, clientX: 450, clientY: 300 })

      press('recognitionZoom.class.0') // "pedestrian [P]": adds the pending box, doesn't touch paint
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(1)
      expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].classId).toBe(0)
      // Paint was never toggled on by the "P" keypress: no paint canvas drag was ever armed, so
      // nothing but the box above got dispatched.
      expect(within(dialog).queryByRole('button', { name: 'Apply paint' })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a class panel lists this image\'s classes alphabetically; hovering highlights its boxes', async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'car [W]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const panel = within(dialog).getByTestId('recognition-zoom-class-panel')
    const items = within(panel).getAllByTestId('recognition-zoom-class-item')
    const names = within(panel).getAllByTestId('recognition-zoom-class-name')
    expect(names.map((el) => el.textContent)).toEqual(['car', 'person'])

    const [personBox, carBox] = within(dialog).getAllByTestId('recognition-zoom-box')
    expect(getComputedStyle(carBox).backgroundColor).not.toBe('rgb(255, 255, 255)')
    await user.hover(items[0]) // "car"
    expect(getComputedStyle(carBox).backgroundColor).toBe('rgb(255, 255, 255)')
    expect(getComputedStyle(personBox).backgroundColor).not.toBe('rgb(255, 255, 255)')
  })

  it('the "Hide classes" button / 2 key hides and shows the zoom class panel', async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    expect(within(dialog).getByTestId('recognition-zoom-class-panel')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Hide classes [2]' }))
    expect(within(dialog).queryByTestId('recognition-zoom-class-panel')).not.toBeInTheDocument()

    press('recognitionZoom.toggleClassPanel')
    expect(within(dialog).getByTestId('recognition-zoom-class-panel')).toBeInTheDocument()
  })

  it('clicking a class panel entry re-classes every box of that class in this image', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'car [W]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const panel = within(dialog).getByTestId('recognition-zoom-class-panel')
    const personItem = within(panel).getAllByTestId('recognition-zoom-class-item')[1]
    expect(within(personItem).getByTestId('recognition-zoom-class-name')).toHaveTextContent(
      'person'
    )
    await user.click(personItem)

    const reclassDialog = await screen.findByRole('dialog', { name: 'Re-class box' })
    await user.click(within(reclassDialog).getByRole('button', { name: 'car [W]' }))

    const boxes = selectRecognition(store.getState()).items[0].manualBoxes
    expect(boxes).toHaveLength(2)
    expect(boxes?.every((box) => box.classId === 1)).toBe(true)
  })

  it('Shift+clicking a class panel entry deletes every box of that class in this image', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'car [W]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const panel = within(dialog).getByTestId('recognition-zoom-class-panel')
    const personItem = within(panel).getAllByTestId('recognition-zoom-class-item')[1]
    fireEvent.click(personItem, { shiftKey: true })

    expect(screen.queryByRole('dialog', { name: 'Re-class box' })).not.toBeInTheDocument()
    const boxes = selectRecognition(store.getState()).items[0].manualBoxes
    expect(boxes).toHaveLength(1)
    expect(boxes?.[0].classId).toBe(1)
  })

  it('the Re-class box dialog responds to the configured class keys', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'click-first-box' }))

    await screen.findByRole('dialog', { name: 'Re-class box' })
    press('reclassDialog.class.1') // "car [W]"
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].classId).toBe(1)
  })

  it('the Delete key in the Re-class box dialog deletes the box', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'click-first-box' }))

    await screen.findByRole('dialog', { name: 'Re-class box' })
    press('reclassDialog.delete')
    expect(selectRecognition(store.getState()).items[0].manualBoxes).toHaveLength(0)
  })

  it("a class group's subgroup is expanded by default, and lets re-classing/deleting target a single box", async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.zoom')
    const dialog = await screen.findByRole('dialog', { name: '/in/a.png' })
    const panel = within(dialog).getByTestId('recognition-zoom-class-panel')
    const subitems = within(panel).getAllByTestId('recognition-zoom-class-subitem')
    expect(subitems).toHaveLength(2)

    // Collapsing it hides the subgroup again.
    await user.click(within(panel).getByRole('button', { name: 'Collapse' }))
    expect(within(panel).queryAllByTestId('recognition-zoom-class-subitem')).toHaveLength(0)
    await user.click(within(panel).getByRole('button', { name: 'Expand' }))

    // Shift+click the first box: deletes only that one, leaving the other person box.
    fireEvent.click(within(panel).getAllByTestId('recognition-zoom-class-subitem')[0], {
      shiftKey: true
    })
    const store1 = selectRecognition(store.getState()).items[0].manualBoxes
    expect(store1).toHaveLength(1)

    // Clicking the remaining box opens the single-box reclass dialog, not the whole-group one.
    const refreshedSubitems = within(panel).getAllByTestId('recognition-zoom-class-subitem')
    await user.click(refreshedSubitems[0])
    const reclassDialog = await screen.findByRole('dialog', { name: 'Re-class box' })
    await user.click(within(reclassDialog).getByRole('button', { name: 'car [W]' }))

    const boxes = selectRecognition(store.getState()).items[0].manualBoxes
    expect(boxes).toHaveLength(1)
    expect(boxes?.[0].classId).toBe(1)
  })
})

describe('Recognition tools wired into the UI (Phase 9)', () => {
  it('Shift+S opens the crop dialog; accepting a crop calls recognition:crop and updates the boxes', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    const [firstPanel] = screen.getAllByTestId('recognition-panel')
    await user.click(within(firstPanel).getByRole('button', { name: 'draw-box' }))
    await user.click(screen.getByRole('button', { name: 'person [Q]' }))

    press('recognition.crop')
    const dialog = await screen.findByTestId('crop-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'accept-crop' }))

    await waitFor(() => {
      expect(selectRecognition(store.getState()).items[0].version).toBe(456)
    })
    expect(calls.map((c) => c.channel)).toContain('recognition:crop')
    expect(selectRecognition(store.getState()).items[0].manualBoxes?.[0].cx).toBe(0.3)
  })

  it('cancelling the crop dialog calls neither recognition:crop nor changes any box', async () => {
    const user = userEvent.setup()
    const store = await mountAndOpen()
    press('recognition.crop')
    const dialog = await screen.findByTestId('crop-dialog')
    await user.click(within(dialog).getByRole('button', { name: 'cancel-crop' }))
    expect(calls.map((c) => c.channel)).not.toContain('recognition:crop')
    expect(screen.queryByTestId('crop-dialog')).not.toBeInTheDocument()
    expect(selectRecognition(store.getState()).items[0].version).toBe(0)
  })

  it('Clean Name calls recognition:cleanNames, then reopens the folder', async () => {
    const user = userEvent.setup()
    await mountAndOpen()
    calls.length = 0
    await user.click(screen.getByRole('button', { name: 'Clean Name' }))
    await waitFor(() => expect(calls.map((c) => c.channel)).toContain('recognition:cleanNames'))
    expect(calls.map((c) => c.channel)).toContain('recognition:openFolder')
  })

  it('an animated GIF in the folder is expanded into frame items on open', async () => {
    handlers['recognition:openFolder'] = () => ({
      ok: true,
      data: {
        sessionId: 's1',
        root: '/in',
        items: [item('g0', '/in/anim.gif')].map((i) => ({ ...i, kind: 'gif' as const }))
      }
    })
    handlers['recognition:expandGif'] = () => ({
      ok: true,
      data: {
        frames: ['/in/anim.gif_0.jpg', '/in/anim.gif_1.jpg'],
        sourceRenamedTo: '/in/anim.gif.oldmotion'
      }
    })
    const store = await mountAndOpen()
    const state = selectRecognition(store.getState())
    expect(state.items.map((i) => i.path)).toEqual(['/in/anim.gif_0.jpg', '/in/anim.gif_1.jpg'])
    expect(state.items.every((i) => i.kind === 'image')).toBe(true)
  })
})

describe('Recognition auto-loads a visible item label on first show', () => {
  it('reads the sidecar for a freshly scanned item (manualBoxes null) without pressing 2', async () => {
    handlers['recognition:openFolder'] = () => ({
      ok: true,
      data: {
        sessionId: 's1',
        root: '/in',
        items: session.items.map((i) => ({ ...i, manualBoxes: null }))
      }
    })
    const store = await mountAndOpen()
    await waitFor(() => {
      expect(selectRecognition(store.getState()).items[0].manualBoxes).toEqual([
        {
          id: 'file-0',
          classId: 0,
          cx: 0.4,
          cy: 0.4,
          w: 0.1,
          h: 0.1,
          confidence: 1,
          source: 'file'
        }
      ])
    })
    expect(calls.map((c) => c.channel)).toContain('recognition:readLabels')
  })

  it('knows the classes before reading any label, so no box is dropped on a first open', async () => {
    handlers['recognition:openFolder'] = () => ({
      ok: true,
      data: { ...session, items: session.items.map((i) => ({ ...i, manualBoxes: null })) }
    })
    await mountAndOpen()
    await waitFor(() =>
      expect(calls.map((c) => c.channel)).toContain('recognition:readLabels')
    )
    const counts = calls
      .filter((c) => c.channel === 'recognition:readLabels')
      .map((c) => (c.request as { classCount: number }).classCount)
    expect(new Set(counts)).toEqual(new Set([config.classes.length]))
  })

  it('never re-fetches once an item is loaded (even if loaded as an empty array)', async () => {
    handlers['recognition:openFolder'] = () => ({
      ok: true,
      data: { sessionId: 's1', root: '/in', items: session.items } // manualBoxes: [] already
    })
    await mountAndOpen()
    expect(calls.map((c) => c.channel)).not.toContain('recognition:readLabels')
  })
})
