import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { clearToolCache } from '../ffmpeg/locate'
import { createMainContext, createSettingsAccess, type MainContext } from '../../ipc/context'
import { dispatch, resetHandlers } from '../../ipc/handle'
import { createMediaAllowlist } from '../../ipc/mediaAllowlist'
import type { FocusLib } from './analyse'
import { registerFocusIpc } from './ipc'
import type { SpawnFn } from './sampler'

let base = ''
let ctx: MainContext
let handlers: { dispose(): void }
const events: unknown[] = []

const lib: FocusLib = {
  readMaloi: vi.fn(async () => ({ onnxPath: '', focus: [1], warnings: [] })),
  createDetector: vi.fn(async () => ({
    kind: 'detector' as const,
    inputSize: 1,
    detect: async (frame: { data: Uint8Array }) => (frame.data[0] === 9 ? [{ classId: 1 }] : []),
    dispose: async () => undefined
  })),
  hasFocusClass: (boxes, focus) => boxes.some((b) => focus.includes(b.classId)),
  groupSegments: (samples) =>
    samples.filter((s) => s.focus).map((s) => ({ startSec: s.timeSec, endSec: s.timeSec + 1 }))
}

/** ffmpeg stand-in: 3 one-byte frames (1x1 would need 3 bytes: 3 frames of [x,0,0]). */
function fakeSpawn(): ChildProcess {
  const stdout = new PassThrough()
  const emitter = new EventEmitter()
  setImmediate(() => {
    stdout.write(Buffer.from([0, 0, 0, 9, 0, 0, 0, 0, 0]))
    stdout.end()
    emitter.emit('close', 0)
  })
  return Object.assign(emitter, {
    stdout,
    stderr: new PassThrough(),
    exitCode: null,
    killed: false,
    kill: () => true
  }) as unknown as ChildProcess
}

/** `focus:quickFind` spawn: one byte (9 = "focus") per `-ss <atSec>`, nothing past `lastSec`. */
function fakeFrameSpawn(hits: Set<number>, lastSec: number): SpawnFn {
  return (_command, args) => {
    const atSec = Number(args[args.indexOf('-ss') + 1])
    const stdout = new PassThrough()
    const emitter = new EventEmitter()
    setImmediate(() => {
      if (atSec <= lastSec) stdout.write(Buffer.from([hits.has(atSec) ? 9 : 0, 0, 0]))
      stdout.end()
      emitter.emit('close', 0)
    })
    return Object.assign(emitter, {
      stdout,
      stderr: new PassThrough(),
      exitCode: null,
      killed: false,
      kill: () => true
    }) as unknown as ChildProcess
  }
}

beforeEach(async () => {
  clearToolCache()
  resetHandlers()
  events.length = 0
  base = await mkdtemp(path.join(tmpdir(), 'focus-ipc-'))
  const ffmpeg = path.join(base, 'ffmpeg.exe')
  await writeFile(ffmpeg, 'x')
  await mkdir(path.join(base, 'm'), { recursive: true })
  await writeFile(path.join(base, 'm', 'a.maloi'), 'x')
  await writeFile(path.join(base, 'm', 'a.onnx'), 'x')
  await mkdir(path.join(base, 'vid'), { recursive: true })
  await writeFile(path.join(base, 'vid', 'v.mp4'), 'x')
  vi.mocked(lib.readMaloi).mockResolvedValue({
    onnxPath: path.join(base, 'm', 'a.onnx'),
    focus: [1],
    warnings: []
  })
  ctx = createMainContext({
    getWindow: () => null,
    settings: createSettingsAccess({
      ...DEFAULT_SETTINGS,
      ffmpeg: { ...DEFAULT_SETTINGS.ffmpeg, ffmpegPath: ffmpeg }
    }),
    allowlist: createMediaAllowlist(),
    paths: { userData: path.join(base, 'u'), temp: path.join(base, 't') },
    trashItem: async () => undefined,
    newId: () => 'id'
  })
  ctx = { ...ctx, sendEvent: (_c, p) => void events.push(p) }
  ctx.allowlist.addRoot(path.join(base, 'vid'))
  handlers = registerFocusIpc(ctx, { lib, spawn: fakeSpawn })
})
afterEach(async () => {
  handlers.dispose()
  resetHandlers()
  await rm(base, { recursive: true, force: true })
})

const request = (over: Record<string, unknown> = {}) => ({
  requestId: 'r1',
  videoPath: path.join(base, 'vid', 'v.mp4'),
  maloiPath: path.join(base, 'm', 'a.maloi'),
  durationMs: 3000,
  ...over
})

describe('focus:analyse', () => {
  it('rejects a maloi that was never approved', async () => {
    const res = await dispatch('focus:analyse', request())
    expect(res).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('accepts a maloi approved in the dialog and returns ranges plus progress', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    const res = await dispatch('focus:analyse', request())
    expect(res).toEqual({
      ok: true,
      data: { requestId: 'r1', outcome: 'done', ranges: [[1000, 2000]] }
    })
    expect(events.at(-1)).toEqual({ requestId: 'r1', doneSec: 3, totalSec: 3 })
  })

  it('accepts the maloi remembered in settings after a restart (no approval)', async () => {
    ctx.settings.set({
      ...ctx.settings.get(),
      videoTriage: { ...ctx.settings.get().videoTriage, maloiPath: path.join(base, 'm', 'a.maloi') }
    })
    const res = await dispatch('focus:analyse', request())
    expect(res).toMatchObject({ ok: true })
  })

  it('refuses a different path even when a maloi is remembered', async () => {
    ctx.settings.set({
      ...ctx.settings.get(),
      videoTriage: { ...ctx.settings.get().videoTriage, maloiPath: path.join(base, 'm', 'a.maloi') }
    })
    await writeFile(path.join(base, 'm', 'b.maloi'), 'x')
    const res = await dispatch(
      'focus:analyse',
      request({ maloiPath: path.join(base, 'm', 'b.maloi') })
    )
    expect(res).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('refuses UNC paths, wrong extensions and an unapproved video', async () => {
    const unc = await dispatch('focus:analyse', request({ maloiPath: '\\\\srv\\share\\a.maloi' }))
    expect(unc).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
    const ext = await dispatch(
      'focus:analyse',
      request({ maloiPath: path.join(base, 'vid', 'v.mp4') })
    )
    expect(ext).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    const video = await dispatch('focus:analyse', request({ videoPath: 'C:\\x\\v.mp4' }))
    expect(video).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('refuses a model path that is not an .onnx', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    vi.mocked(lib.readMaloi).mockResolvedValueOnce({
      onnxPath: path.join(base, 'm', 'a.maloi'),
      focus: [1],
      warnings: []
    })
    const res = await dispatch('focus:analyse', request())
    expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('validates the request shape and the cancel channel exists', async () => {
    expect(await dispatch('focus:analyse', { requestId: 'r1' })).toMatchObject({ ok: false })
    expect(await dispatch('focus:cancel', { requestId: 'nothing' })).toMatchObject({ ok: true })
  })
})

describe('focus:quickFind', () => {
  it('rejects a maloi that was never approved', async () => {
    const res = await dispatch('focus:quickFind', request())
    expect(res).toMatchObject({ ok: false, error: { code: 'PATH_NOT_ALLOWED' } })
  })

  it('spans from the first forward hit to the last backward hit, with progress', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    handlers.dispose()
    resetHandlers()
    handlers = registerFocusIpc(ctx, { lib, spawn: fakeFrameSpawn(new Set([1, 3]), 4) })
    const res = await dispatch('focus:quickFind', request({ durationMs: 5000 }))
    expect(res).toEqual({
      ok: true,
      data: { requestId: 'r1', outcome: 'done', range: [1000, 4000] }
    })
    expect(events.length).toBeGreaterThan(0)
    expect(events.at(-1)).toMatchObject({ requestId: 'r1' })
  })

  it('returns a null range when no second has the focus class', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    handlers.dispose()
    resetHandlers()
    handlers = registerFocusIpc(ctx, { lib, spawn: fakeFrameSpawn(new Set(), 4) })
    const res = await dispatch('focus:quickFind', request({ durationMs: 5000 }))
    expect(res).toEqual({ ok: true, data: { requestId: 'r1', outcome: 'done', range: null } })
  })

  it('reports noFocusClasses without spawning ffmpeg', async () => {
    ctx.approvals.addFile(path.join(base, 'm', 'a.maloi'))
    vi.mocked(lib.readMaloi).mockResolvedValueOnce({
      onnxPath: path.join(base, 'm', 'a.onnx'),
      focus: [],
      warnings: []
    })
    const res = await dispatch('focus:quickFind', request())
    expect(res).toEqual({
      ok: true,
      data: { requestId: 'r1', outcome: 'noFocusClasses', range: null }
    })
  })

  it('validates the request shape and shares the cancel channel with focus:analyse', async () => {
    expect(await dispatch('focus:quickFind', { requestId: 'r1' })).toMatchObject({ ok: false })
    expect(await dispatch('focus:cancel', { requestId: 'nothing' })).toMatchObject({ ok: true })
  })
})
