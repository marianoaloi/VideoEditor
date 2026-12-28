import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { createMainContext, createSettingsAccess, type MainContext } from '../../ipc/context'
import { dispatch, resetHandlers } from '../../ipc/handle'
import { createMediaAllowlist } from '../../ipc/mediaAllowlist'
import type { FocusLib } from './analyse'
import type { ClassBoxDeps, ClassBoxLib } from './classBox'
import { registerFocusIpc } from './ipc'

let base = ''
let ctx: MainContext
let handlers: { dispose(): void }

/** Not used by `focus:detectClassBox`; `focus:analyse`/`quickFind` need a value to satisfy the type. */
const lib: FocusLib = {
  readMaloi: vi.fn(async () => ({ onnxPath: '', focus: [], warnings: [] })),
  createDetector: vi.fn(async () => ({
    kind: 'detector' as const,
    inputSize: 1,
    detect: async () => [],
    dispose: async () => undefined
  })),
  hasFocusClass: () => false,
  groupSegments: () => []
}

const classBoxLib: ClassBoxLib = {
  readMaloi: vi.fn(async () => ({ onnxPath: '', focus: [1], warnings: [] })),
  createDetector: vi.fn(async () => ({ detect: vi.fn(async () => [{ classId: 1, score: 0.9, x: 0.25, y: 0, w: 0.5, h: 1 }]) }))
}

const classBox: ClassBoxDeps = {
  lib: classBoxLib,
  decode: vi.fn(async () => ({ data: new Uint8Array(0), width: 400, height: 200 })),
  checkModelPath: vi.fn(async () => undefined)
}

beforeEach(async () => {
  resetHandlers()
  base = await mkdtemp(path.join(tmpdir(), 'focus-classbox-ipc-'))
  await mkdir(path.join(base, 'm'), { recursive: true })
  await writeFile(path.join(base, 'm', 'a.maloi'), 'x')
  await writeFile(path.join(base, 'm', 'a.onnx'), 'x')
  await mkdir(path.join(base, 'img'), { recursive: true })
  await writeFile(path.join(base, 'img', 'p.jpg'), 'x')
  vi.mocked(classBoxLib.readMaloi).mockResolvedValue({
    onnxPath: path.join(base, 'm', 'a.onnx'),
    focus: [1],
    warnings: []
  })
  ctx = createMainContext({
    getWindow: () => null,
    settings: createSettingsAccess(DEFAULT_SETTINGS),
    allowlist: createMediaAllowlist(),
    paths: { userData: path.join(base, 'u'), temp: path.join(base, 't') },
    trashItem: async () => undefined,
    newId: () => 'id'
  })
  ctx.allowlist.addRoot(path.join(base, 'img'))
  handlers = registerFocusIpc(ctx, { lib, classBox })
})
afterEach(async () => {
  handlers.dispose()
  resetHandlers()
  await rm(base, { recursive: true, force: true })
})

const request = (over: Record<string, unknown> = {}) => ({
  imagePath: path.join(base, 'img', 'p.jpg'),
  maloiPath: path.join(base, 'm', 'a.maloi'),
  ...over
})

describe('focus:detectClassBox', () => {
  it('rejects a maloi that was never approved', async () => {
    const res = await dispatch('focus:detectClassBox', request())
    expect(res).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('accepts a maloi approved in the dialog and returns the scaled focus box', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    const res = await dispatch('focus:detectClassBox', request())
    expect(res).toEqual({ ok: true, data: { x: 100, y: 0, w: 200, h: 200 } })
  })

  it('accepts the maloi remembered in settings after a restart (no approval)', async () => {
    ctx.settings.set({
      ...ctx.settings.get(),
      videoTriage: { ...ctx.settings.get().videoTriage, maloiPath: path.join(base, 'm', 'a.maloi') }
    })
    const res = await dispatch('focus:detectClassBox', request())
    expect(res).toMatchObject({ ok: true })
  })

  it('refuses an image outside every open root', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    const res = await dispatch('focus:detectClassBox', request({ imagePath: path.join(base, 'other.jpg') }))
    expect(res).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('reports no box found as NOT_FOUND', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    vi.mocked(classBoxLib.createDetector).mockResolvedValueOnce({ detect: vi.fn(async () => []) })
    const res = await dispatch('focus:detectClassBox', request())
    expect(res).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
  })
})
