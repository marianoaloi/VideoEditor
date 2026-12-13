import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import { sampleFrameAt, sampleFrames, type SpawnFn } from './sampler'

function fakeChild(): { child: ChildProcess; stdout: PassThrough; kill: ReturnType<typeof vi.fn> } {
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const emitter = new EventEmitter()
  const kill = vi.fn(() => {
    stdout.end()
    emitter.emit('close', null)
    return true
  })
  const child = Object.assign(emitter, { stdout, stderr, exitCode: null, killed: false, kill })
  return { child: child as unknown as ChildProcess, stdout, kill }
}

const base = {
  ffmpegPath: 'ffmpeg',
  videoPath: '/v.mp4',
  inputSize: 1,
  kind: 'detector' as const,
  stepSec: 1
}

async function collect(iterable: AsyncIterable<Uint8Array>): Promise<number[][]> {
  const out: number[][] = []
  for await (const frame of iterable) out.push([...frame])
  return out
}

describe('sampleFrames', () => {
  it('spawns without a shell using the built args and re-assembles split frames', async () => {
    const { child, stdout } = fakeChild()
    const spawn = vi.fn<SpawnFn>(() => child)
    const done = collect(sampleFrames({ ...base, spawn }))
    stdout.write(Buffer.from([1, 2]))
    stdout.write(Buffer.from([3, 4, 5, 6, 7]))
    stdout.end()
    child.emit('close', 0)
    expect(await done).toEqual([
      [1, 2, 3],
      [4, 5, 6]
    ])
    const [command, args] = spawn.mock.calls[0] ?? []
    expect(command).toBe('ffmpeg')
    expect(args).toContain('pipe:1')
    expect(args).toContain('/v.mp4')
  })

  it('throws PROCESS_FAILED on a non-zero exit', async () => {
    const { child, stdout } = fakeChild()
    const done = collect(sampleFrames({ ...base, spawn: () => child }))
    stdout.end()
    child.emit('close', 1)
    await expect(done).rejects.toMatchObject({ code: 'PROCESS_FAILED' })
  })

  it('kills ffmpeg when the signal aborts and ends quietly', async () => {
    const { child, stdout, kill } = fakeChild()
    const controller = new AbortController()
    const done = collect(sampleFrames({ ...base, signal: controller.signal, spawn: () => child }))
    stdout.write(Buffer.from([1, 2, 3]))
    controller.abort()
    expect(await done).toEqual([])
    expect(kill).toHaveBeenCalled()
  })

  it('kills ffmpeg when the consumer stops early', async () => {
    const { child, stdout, kill } = fakeChild()
    const frames = sampleFrames({ ...base, spawn: () => child })
    stdout.write(Buffer.from([1, 2, 3, 4, 5, 6]))
    for await (const frame of frames) {
      expect([...frame]).toEqual([1, 2, 3])
      break
    }
    expect(kill).toHaveBeenCalled()
  })
})

const frameAtBase = { ...base, atSec: 5 }

describe('sampleFrameAt', () => {
  it('spawns a seek-and-grab-one-frame ffmpeg and returns the frame', async () => {
    const { child, stdout } = fakeChild()
    const spawn = vi.fn<SpawnFn>(() => child)
    const done = sampleFrameAt({ ...frameAtBase, spawn })
    stdout.write(Buffer.from([1, 2, 3]))
    stdout.end()
    child.emit('close', 0)
    expect(await done).toEqual(Uint8Array.of(1, 2, 3))
    const [command, args] = spawn.mock.calls[0] ?? []
    expect(command).toBe('ffmpeg')
    expect(args).toContain('-ss')
    expect(args).toContain('5')
  })

  it('returns null when the seek lands past the end of the video', async () => {
    const { child, stdout } = fakeChild()
    const done = sampleFrameAt({ ...frameAtBase, spawn: () => child })
    stdout.end()
    child.emit('close', 0)
    expect(await done).toBeNull()
  })

  it('throws PROCESS_FAILED on a non-zero exit with no frame', async () => {
    const { child, stdout } = fakeChild()
    const done = sampleFrameAt({ ...frameAtBase, spawn: () => child })
    stdout.end()
    child.emit('close', 1)
    await expect(done).rejects.toMatchObject({ code: 'PROCESS_FAILED' })
  })

  it('kills ffmpeg when the signal aborts and ends quietly', async () => {
    const { child, stdout, kill } = fakeChild()
    const controller = new AbortController()
    const done = sampleFrameAt({ ...frameAtBase, signal: controller.signal, spawn: () => child })
    stdout.write(Buffer.from([1]))
    controller.abort()
    expect(await done).toBeNull()
    expect(kill).toHaveBeenCalled()
  })
})
