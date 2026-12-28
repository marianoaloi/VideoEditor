// Edge cases of the focus IPC (tester): real @maloi/media-library .maloi parsing on synthetic
// files, real path guards; ffmpeg is a fake that streams 1-pixel frames slowly until killed.
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/domain/settings'
import { createMainContext, createSettingsAccess, type MainContext } from '../../ipc/context'
import { dispatch, resetHandlers } from '../../ipc/handle'
import { createMediaAllowlist } from '../../ipc/mediaAllowlist'
import { clearToolCache } from '../ffmpeg/locate'
import type { FocusDetector, FocusLib } from './analyse'
import { registerFocusIpc } from './ipc'
import { mediaLibrary } from './library'

let base = ''
let ctx: MainContext
let registered: { dispose(): void }
let spawned: FakeFfmpeg[] = []

interface FakeFfmpeg {
  child: ChildProcess
  emitted: () => number
  killed: () => boolean
}

/** Streams `frames` frames of 1x1 RGB (byte 0 = second) every `everyMs`, then exits 0. */
function slowFfmpeg(frames: number, everyMs = 10): FakeFfmpeg {
  const stdout = new PassThrough()
  const emitter = new EventEmitter()
  let n = 0
  let wasKilled = false
  const state = { exitCode: null as number | null, killed: false }
  const timer = setInterval(() => {
    if (n >= frames) {
      clearInterval(timer)
      stdout.end()
      state.exitCode = 0
      setImmediate(() => emitter.emit('close', 0))
      return
    }
    stdout.write(Buffer.from([n, 0, 0]))
    n += 1
  }, everyMs)
  const kill = () => {
    wasKilled = true
    state.killed = true
    clearInterval(timer)
    stdout.end()
    setImmediate(() => emitter.emit('close', null))
    return true
  }
  const child = Object.assign(emitter, { stdout, stderr: new PassThrough(), kill, pid: undefined })
  Object.defineProperty(child, 'exitCode', { get: () => state.exitCode })
  Object.defineProperty(child, 'killed', { get: () => state.killed })
  return { child: child as unknown as ChildProcess, emitted: () => n, killed: () => wasKilled }
}

const fakeDetector: FocusDetector = {
  kind: 'detector',
  inputSize: 1,
  detect: async (frame) => ((frame.data[0] ?? 0) % 10 === 3 ? [{ classId: 0 }] : []),
  dispose: async () => undefined
}

let frameCount = 60
const createDetector = vi.fn(mediaLibrary.createDetector)
const lib: FocusLib = { ...mediaLibrary, createDetector }

const file = (...parts: string[]) => path.join(base, ...parts)
async function maloi(name: string, content: unknown): Promise<string> {
  const p = file('m', name)
  await writeFile(p, typeof content === 'string' ? content : JSON.stringify(content))
  ctx.approvals.addFile(p)
  return p
}
const request = (maloiPath: string, over: Record<string, unknown> = {}) => ({
  requestId: 'r1',
  videoPath: file('vid', 'v.mp4'),
  maloiPath,
  durationMs: 60_000,
  ...over
})

beforeEach(async () => {
  clearToolCache()
  resetHandlers()
  createDetector.mockReset()
  createDetector.mockImplementation(mediaLibrary.createDetector)
  spawned = []
  frameCount = 60
  base = await mkdtemp(path.join(tmpdir(), 'focus-ipc-edge-'))
  await writeFile(file('ffmpeg.exe'), 'x')
  await mkdir(file('m'), { recursive: true })
  await mkdir(file('vid'), { recursive: true })
  await writeFile(file('vid', 'v.mp4'), 'x')
  ctx = createMainContext({
    getWindow: () => null,
    settings: createSettingsAccess({
      ...DEFAULT_SETTINGS,
      ffmpeg: { ...DEFAULT_SETTINGS.ffmpeg, ffmpegPath: file('ffmpeg.exe') }
    }),
    allowlist: createMediaAllowlist(),
    paths: { userData: file('u'), temp: file('t') },
    trashItem: async () => undefined,
    newId: () => 'id'
  })
  ctx = { ...ctx, sendEvent: () => undefined }
  ctx.allowlist.addRoot(file('vid'))
  registered = registerFocusIpc(ctx, {
    lib,
    spawn: () => {
      const fake = slowFfmpeg(frameCount)
      spawned.push(fake)
      return fake.child
    }
  })
})
afterEach(async () => {
  registered.dispose()
  resetHandlers()
  clearToolCache()
  await rm(base, { recursive: true, force: true })
})

describe('focus:analyse with real .maloi files', () => {
  it('no "focus" field: noFocusClasses, without touching the (missing) model or ffmpeg', async () => {
    const p = await maloi('nofocus.maloi', { onnx: 'missing.onnx', classes: 'a,b' })
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toEqual({ ok: true, data: { requestId: 'r1', outcome: 'noFocusClasses', ranges: [] } })
    expect(createDetector).not.toHaveBeenCalled()
    expect(spawned).toHaveLength(0)
  })

  it('only invalid focus ids behave like no focus', async () => {
    const p = await maloi('badfocus.maloi', { onnx: 'missing.onnx', classes: 'a,b', focus: [5, -1, 0.5] })
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toMatchObject({ ok: true, data: { outcome: 'noFocusClasses' } })
  })

  it('a .maloi that is not JSON answers VALIDATION', async () => {
    const p = await maloi('broken.maloi', '{ not json')
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('a missing .maloi file answers an error, not a crash', async () => {
    const p = file('m', 'gone.maloi')
    ctx.approvals.addFile(p)
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toMatchObject({ ok: false })
  })

  it('focus classes but a missing model: NOT_FOUND naming the model file', async () => {
    const p = await maloi('missingmodel.maloi', { onnx: 'missing.onnx', classes: 'a,b', focus: [0] })
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(JSON.stringify(res)).toContain('missing.onnx')
    expect(createDetector).not.toHaveBeenCalled()
  })

  it('a model path that is not .onnx answers VALIDATION', async () => {
    await writeFile(file('m', 'model.bin'), 'x')
    const p = await maloi('bin.maloi', { onnx: 'model.bin', classes: 'a', focus: [0] })
    const res = await dispatch('focus:analyse', request(p))
    expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('a corrupt .onnx fails to load with a clear error, and the next L tries again', async () => {
    await writeFile(file('m', 'corrupt.onnx'), 'this is not an onnx model')
    const p = await maloi('corrupt.maloi', { onnx: 'corrupt.onnx', classes: 'a', focus: [0] })
    const first = await dispatch('focus:analyse', request(p))
    expect(first).toMatchObject({ ok: false, error: { message: expect.stringMatching(/Could not load the model/) } })
    const second = await dispatch('focus:analyse', request(p, { requestId: 'r2' }))
    expect(second).toMatchObject({ ok: false })
    expect(createDetector).toHaveBeenCalledTimes(2)
  })

  it('ffmpeg neither in settings nor on PATH: FFMPEG_NOT_FOUND with a hint', async () => {
    const p = await maloi('ok.maloi', { onnx: 'm.onnx', classes: 'a', focus: [0] })
    await writeFile(file('m', 'm.onnx'), 'x')
    createDetector.mockResolvedValue(fakeDetector)
    ctx.settings.set({ ...ctx.settings.get(), ffmpeg: { ...ctx.settings.get().ffmpeg, ffmpegPath: null } })
    const emptyDir = file('empty-path')
    await mkdir(emptyDir)
    const saved = process.env.PATH
    try {
      process.env.PATH = emptyDir
      clearToolCache()
      const res = await dispatch('focus:analyse', request(p))
      expect(res).toMatchObject({ ok: false, error: { code: 'FFMPEG_NOT_FOUND' } })
      expect(JSON.stringify(res)).toMatch(/ffmpeg was not found/)
    } finally {
      process.env.PATH = saved
      clearToolCache()
    }
  })
})

describe('focus:analyse concurrency and cancel', () => {
  async function ready(): Promise<string> {
    await writeFile(file('m', 'm.onnx'), 'x')
    createDetector.mockResolvedValue(fakeDetector)
    return maloi('ok.maloi', { onnx: 'm.onnx', classes: 'a', focus: [0] })
  }

  it('runs to the end without a cancel (control case for the tests below)', async () => {
    frameCount = 15
    const p = await ready()
    const res = await dispatch('focus:analyse', request(p, { durationMs: 15_000 }))
    // Focus at seconds 3 and 13 (9 s apart): two groups.
    expect(res).toEqual({
      ok: true,
      data: { requestId: 'r1', outcome: 'done', ranges: [[3000, 4000], [13_000, 14_000]] }
    })
  })

  it('a new analysis aborts the running one (it resolves cancelled) and then runs itself', async () => {
    const p = await ready()
    const first = dispatch('focus:analyse', request(p))
    await vi.waitFor(() => expect(spawned).toHaveLength(1))
    const second = dispatch('focus:analyse', request(p, { requestId: 'r2' }))
    expect(await first).toMatchObject({ ok: true, data: { outcome: 'cancelled' } })
    await vi.waitFor(() => expect(spawned).toHaveLength(2))
    await dispatch('focus:cancel', { requestId: 'r2' })
    expect(await second).toMatchObject({ ok: true, data: { outcome: 'cancelled' } })
  })

  it('cancel mid-stream answers cancelled with no ranges and stops the stream', async () => {
    const p = await ready()
    const first = dispatch('focus:analyse', request(p))
    await vi.waitFor(() => expect(spawned[0]?.emitted() ?? 0).toBeGreaterThan(5))
    await dispatch('focus:cancel', { requestId: 'r1' })
    expect(await first).toEqual({ ok: true, data: { requestId: 'r1', outcome: 'cancelled', ranges: [] } })
    expect(spawned[0]?.emitted()).toBeLessThan(frameCount)
  })

  it('a cancel for another request id does not stop the running one', async () => {
    frameCount = 15
    const p = await ready()
    const first = dispatch('focus:analyse', request(p, { durationMs: 15_000 }))
    await vi.waitFor(() => expect(spawned).toHaveLength(1))
    expect(await dispatch('focus:cancel', { requestId: 'other' })).toMatchObject({ ok: true })
    expect(await first).toMatchObject({ ok: true, data: { outcome: 'done' } })
  })

  it('a cancel sent right after the request (item switched at once) still cancels it', async () => {
    const p = await ready()
    const first = dispatch('focus:analyse', request(p))
    const cancel = dispatch('focus:cancel', { requestId: 'r1' })
    await cancel
    const res = await first
    expect(res).toMatchObject({ ok: true, data: { outcome: 'cancelled' } })
    expect(spawned.every((s) => s.emitted() < frameCount)).toBe(true)
  })

  it('two requests sent at the same moment: the first is cancelled, the second runs', async () => {
    frameCount = 15
    const p = await ready()
    const [a, b] = await Promise.all([
      dispatch('focus:analyse', request(p, { requestId: 'a', durationMs: 15_000 })),
      dispatch('focus:analyse', request(p, { requestId: 'b', durationMs: 15_000 }))
    ])
    expect(a).toMatchObject({ ok: true, data: { outcome: 'cancelled' } })
    expect(b).toMatchObject({ ok: true, data: { outcome: 'done' } })
    expect(spawned).toHaveLength(1)
  })

  it('dispose (app quit) aborts a running analysis', async () => {
    const p = await ready()
    const first = dispatch('focus:analyse', request(p))
    await vi.waitFor(() => expect(spawned[0]?.emitted() ?? 0).toBeGreaterThan(2))
    registered.dispose()
    expect(await first).toMatchObject({ ok: true, data: { outcome: 'cancelled' } })
  })
})
