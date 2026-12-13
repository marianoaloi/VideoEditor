import { describe, expect, it } from 'vitest'
import {
  buildFocusFrameArgs,
  buildFocusSamplerArgs,
  createFrameSplitter,
  focusScaleFilter,
  frameByteLength
} from './focusSampler'

describe('buildFocusSamplerArgs', () => {
  it('letterboxes a detector to S x S with grey padding', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '/v/a b.mp4',
      inputSize: 640,
      kind: 'detector',
      stepSec: 1
    })
    expect(args).toEqual([
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-an',
      '-sn',
      '-dn',
      '-i',
      '/v/a b.mp4',
      '-vf',
      'fps=1,scale=iw*sar:ih,setsar=1,scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2:color=0x727272',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1'
    ])
  })

  it('stretches a classifier', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '/v.mp4',
      inputSize: 224,
      kind: 'classifier',
      stepSec: 1
    })
    expect(args[args.indexOf('-vf') + 1]).toBe('fps=1,scale=iw*sar:ih,setsar=1,scale=224:224')
  })

  it('uses 1/step for other steps and rejects bad numbers', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '/v.mp4',
      inputSize: 32,
      kind: 'classifier',
      stepSec: 2
    })
    expect(args[args.indexOf('-vf') + 1]).toBe('fps=1/2,scale=iw*sar:ih,setsar=1,scale=32:32')
    expect(() =>
      buildFocusSamplerArgs({ videoPath: '/v', inputSize: 0, kind: 'detector', stepSec: 1 })
    ).toThrow()
    expect(() =>
      buildFocusSamplerArgs({ videoPath: '/v', inputSize: 8, kind: 'detector', stepSec: 0 })
    ).toThrow()
  })

  it('scale filter and frame size', () => {
    expect(focusScaleFilter('classifier', 10)).toBe('scale=10:10')
    expect(frameByteLength(4)).toBe(48)
  })
})

describe('buildFocusFrameArgs', () => {
  it('seeks on the input side and grabs exactly one frame', () => {
    const args = buildFocusFrameArgs({
      videoPath: '/v/a b.mp4',
      inputSize: 640,
      kind: 'detector',
      atSec: 12
    })
    expect(args).toEqual([
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-ss',
      '12',
      '-an',
      '-sn',
      '-dn',
      '-i',
      '/v/a b.mp4',
      '-vf',
      'scale=iw*sar:ih,setsar=1,scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2:color=0x727272',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-vframes',
      '1',
      'pipe:1'
    ])
  })

  it('rejects a negative or non-finite atSec and a bad inputSize', () => {
    expect(() =>
      buildFocusFrameArgs({ videoPath: '/v', inputSize: 32, kind: 'detector', atSec: -1 })
    ).toThrow()
    expect(() =>
      buildFocusFrameArgs({ videoPath: '/v', inputSize: 32, kind: 'detector', atSec: NaN })
    ).toThrow()
    expect(() =>
      buildFocusFrameArgs({ videoPath: '/v', inputSize: 0, kind: 'detector', atSec: 0 })
    ).toThrow()
  })
})

describe('createFrameSplitter', () => {
  it('re-assembles frames across chunk boundaries and drops a trailing partial one', () => {
    const splitter = createFrameSplitter(4)
    expect(splitter.push(Uint8Array.of(1, 2))).toEqual([])
    expect(splitter.push(Uint8Array.of(3, 4, 5))).toEqual([Uint8Array.of(1, 2, 3, 4)])
    expect(splitter.push(Uint8Array.of(6, 7, 8, 9, 10, 11, 12, 13))).toEqual([
      Uint8Array.of(5, 6, 7, 8),
      Uint8Array.of(9, 10, 11, 12)
    ])
    expect(splitter.push(new Uint8Array(0))).toEqual([])
  })
})

describe('request bounds', () => {
  it('caps the duration at 48 hours', async () => {
    const { FocusAnalyseRequestSchema, MAX_FOCUS_DURATION_MS } = await import('../domain/focus')
    const base = { requestId: 'r1', videoPath: '/v.mp4', maloiPath: '/m.maloi' }
    expect(
      FocusAnalyseRequestSchema.safeParse({ ...base, durationMs: MAX_FOCUS_DURATION_MS }).success
    ).toBe(true)
    expect(
      FocusAnalyseRequestSchema.safeParse({ ...base, durationMs: MAX_FOCUS_DURATION_MS + 1 })
        .success
    ).toBe(false)
  })
})
