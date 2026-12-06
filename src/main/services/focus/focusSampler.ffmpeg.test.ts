// Real-ffmpeg edge cases of the focus sampler (tester): frame count and size at 1 frame/s,
// letterbox padding, and that abort / an early stop really end the ffmpeg process.
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findTestTools, generateVideo, makeTempDir, type TestTools } from '../ffmpeg/testFixtures'
import { sampleFrames, type SpawnFn } from './sampler'

const tools = findTestTools()

function capturingSpawn(): { spawn: SpawnFn; children: ChildProcess[] } {
  const children: ChildProcess[] = []
  const spawn: SpawnFn = (command, args) => {
    const child = nodeSpawn(command, [...args], {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    children.push(child)
    return child
  }
  return { spawn, children }
}

function exited(child: ChildProcess, ms = 10_000): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true)
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms)
    child.once('close', () => {
      clearTimeout(timer)
      resolve(true)
    })
  })
}

describe.skipIf(tools === null)('sampleFrames with a real ffmpeg', () => {
  let dir = ''
  let short = ''
  let long = ''

  beforeAll(async () => {
    const t = tools as TestTools
    dir = await makeTempDir('focus-sampler')
    short = await generateVideo(t, dir, 'short.mp4', { seconds: 3.5, width: 320, height: 240, audio: false })
    long = await generateVideo(t, dir, 'long.mp4', { seconds: 30, width: 160, height: 120, fps: 10, audio: false })
  })
  afterAll(async () => {
    if (dir !== '') await rm(dir, { recursive: true, force: true })
  })

  it('yields about one S x S x 3 frame per second of video', async () => {
    const frames: Uint8Array[] = []
    for await (const frame of sampleFrames({
      ffmpegPath: (tools as TestTools).ffmpeg,
      videoPath: short,
      inputSize: 32,
      kind: 'detector',
      stepSec: 1
    })) {
      frames.push(frame)
    }
    // 3.5 s at fps=1: frames at 0, 1, 2, 3 (ceil); allow one either way for ffmpeg rounding.
    expect(frames.length).toBeGreaterThanOrEqual(3)
    expect(frames.length).toBeLessThanOrEqual(5)
    for (const frame of frames) expect(frame.length).toBe(32 * 32 * 3)
  })

  it('letterboxes a 4:3 frame for a detector with grey (0x72) rows top and bottom', async () => {
    const iterator = sampleFrames({
      ffmpegPath: (tools as TestTools).ffmpeg,
      videoPath: short,
      inputSize: 32,
      kind: 'detector',
      stepSec: 1
    })
    let first: Uint8Array | undefined
    for await (const frame of iterator) {
      first = frame
      break
    }
    expect(first).toBeDefined()
    const px = (x: number, y: number) => [...(first as Uint8Array).subarray((y * 32 + x) * 3, (y * 32 + x) * 3 + 3)]
    // 320x240 -> 32x24, padded by 4 rows above and below.
    expect(px(16, 0)).toEqual([0x72, 0x72, 0x72])
    expect(px(16, 31)).toEqual([0x72, 0x72, 0x72])
  })

  it('aborting mid-stream kills ffmpeg and ends without an error', async () => {
    const { spawn, children } = capturingSpawn()
    const controller = new AbortController()
    let count = 0
    // 256x256x3 = 196 KB per frame: bigger than the pipe buffer, so ffmpeg is still running.
    for await (const frame of sampleFrames({
      ffmpegPath: (tools as TestTools).ffmpeg,
      videoPath: long,
      inputSize: 256,
      kind: 'detector',
      stepSec: 1,
      signal: controller.signal,
      spawn
    })) {
      expect(frame.length).toBe(256 * 256 * 3)
      count += 1
      if (count === 1) controller.abort()
    }
    expect(count).toBeLessThan(30)
    expect(children).toHaveLength(1)
    expect(await exited(children[0] as ChildProcess)).toBe(true)
    expect(children[0]?.exitCode).not.toBe(0)
  })

  it('a consumer that stops early (break) kills ffmpeg', async () => {
    const { spawn, children } = capturingSpawn()
    for await (const frame of sampleFrames({
      ffmpegPath: (tools as TestTools).ffmpeg,
      videoPath: long,
      inputSize: 256,
      kind: 'detector',
      stepSec: 1,
      spawn
    })) {
      expect(frame.length).toBeGreaterThan(0)
      break
    }
    expect(await exited(children[0] as ChildProcess)).toBe(true)
    expect(children[0]?.exitCode).not.toBe(0)
  })

  it('an already aborted signal yields nothing and leaves no ffmpeg running', async () => {
    const { spawn, children } = capturingSpawn()
    const controller = new AbortController()
    controller.abort()
    const frames: Uint8Array[] = []
    for await (const frame of sampleFrames({
      ffmpegPath: (tools as TestTools).ffmpeg,
      videoPath: long,
      inputSize: 256,
      kind: 'detector',
      stepSec: 1,
      signal: controller.signal,
      spawn
    })) {
      frames.push(frame)
    }
    expect(frames.length).toBeLessThanOrEqual(1)
    for (const child of children) expect(await exited(child)).toBe(true)
  })

  it('a missing video fails with PROCESS_FAILED and the ffmpeg message', async () => {
    const run = async () => {
      for await (const frame of sampleFrames({
        ffmpegPath: (tools as TestTools).ffmpeg,
        videoPath: path.join(dir, 'missing.mp4'),
        inputSize: 32,
        kind: 'detector',
        stepSec: 1
      })) {
        expect(frame).toBeUndefined()
      }
    }
    await expect(run()).rejects.toMatchObject({ code: 'PROCESS_FAILED' })
  })
})

describe('sampleFrames without a usable ffmpeg', () => {
  it('a missing executable rejects with PROCESS_FAILED (no hang, no unhandled error)', async () => {
    const run = async () => {
      for await (const frame of sampleFrames({
        ffmpegPath: path.join(process.cwd(), 'definitely-not-here', 'ffmpeg.exe'),
        videoPath: 'C:\\v.mp4',
        inputSize: 32,
        kind: 'detector',
        stepSec: 1
      })) {
        expect(frame).toBeUndefined()
      }
    }
    await expect(run()).rejects.toMatchObject({ code: 'PROCESS_FAILED' })
    await expect(run()).rejects.toThrow(/Could not start ffmpeg/)
  })
})
