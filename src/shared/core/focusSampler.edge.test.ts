// Edge cases of the focus sampler helpers (tester): chunking of raw frames and ffmpeg argv.
import { describe, expect, it } from 'vitest'
import { buildFocusSamplerArgs, createFrameSplitter, frameByteLength } from './focusSampler'

const bytes = (from: number, count: number): Uint8Array =>
  Uint8Array.from({ length: count }, (_, i) => (from + i) % 256)

describe('createFrameSplitter edge cases', () => {
  it('a frame fed one byte at a time comes out once, on its last byte', () => {
    const splitter = createFrameSplitter(3)
    const source = bytes(10, 6)
    const out: Uint8Array[] = []
    for (const b of source) {
      const frames = splitter.push(Uint8Array.of(b))
      out.push(...frames)
    }
    expect(out).toEqual([Uint8Array.of(10, 11, 12), Uint8Array.of(13, 14, 15)])
  })

  it('a frame split across three chunks is reassembled in order', () => {
    const splitter = createFrameSplitter(6)
    expect(splitter.push(bytes(0, 2))).toEqual([])
    expect(splitter.push(bytes(2, 2))).toEqual([])
    expect(splitter.push(bytes(4, 2))).toEqual([bytes(0, 6)])
  })

  it('many frames in one chunk, ending exactly on a boundary, leave nothing pending', () => {
    const splitter = createFrameSplitter(4)
    const frames = splitter.push(bytes(0, 16))
    expect(frames).toHaveLength(4)
    expect(frames[3]).toEqual(bytes(12, 4))
    expect(splitter.push(bytes(100, 4))).toEqual([bytes(100, 4)])
  })

  it('a trailing partial frame is never emitted, even after empty pushes', () => {
    const splitter = createFrameSplitter(4)
    expect(splitter.push(bytes(0, 6))).toHaveLength(1)
    expect(splitter.push(new Uint8Array(0))).toEqual([])
    expect(splitter.push(new Uint8Array(0))).toEqual([])
  })

  it('returned frames are copies: reusing the chunk buffer does not change them', () => {
    const splitter = createFrameSplitter(3)
    const chunk = Uint8Array.of(1, 2, 3, 4)
    const [frame] = splitter.push(chunk)
    chunk.fill(9)
    expect(frame).toEqual(Uint8Array.of(1, 2, 3))
    // The pending byte was copied too.
    expect(splitter.push(Uint8Array.of(5, 6))).toEqual([Uint8Array.of(4, 5, 6)])
  })

  it('works with Node Buffers (what child.stdout yields) of real frame size', () => {
    const size = frameByteLength(8)
    const splitter = createFrameSplitter(size)
    const all = Buffer.alloc(size * 2 + 5, 7)
    const frames = [
      ...splitter.push(all.subarray(0, 100)),
      ...splitter.push(all.subarray(100, size + 1)),
      ...splitter.push(all.subarray(size + 1))
    ]
    expect(frames).toHaveLength(2)
    for (const frame of frames) expect(frame.length).toBe(size)
  })

  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])('rejects a frame size of %p', (size) => {
    expect(() => createFrameSplitter(size)).toThrow()
  })
})

describe('buildFocusSamplerArgs edge cases', () => {
  it('passes a path with spaces and shell characters as ONE argument right after -i', () => {
    const videoPath = 'C:\\v\\a b & c (1) "x" %PATH% $HOME.mp4'
    const args = buildFocusSamplerArgs({ videoPath, inputSize: 64, kind: 'detector', stepSec: 1 })
    expect(args[args.indexOf('-i') + 1]).toBe(videoPath)
    expect(args.filter((a) => a === videoPath)).toHaveLength(1)
  })

  it('a path that starts with "-" is still read as the input (it follows -i)', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '-y.mp4',
      inputSize: 64,
      kind: 'detector',
      stepSec: 1
    })
    expect(args[args.indexOf('-i') + 1]).toBe('-y.mp4')
  })

  it('keeps audio, subtitles and data out and writes raw rgb24 to stdout, last', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '/v.mp4',
      inputSize: 32,
      kind: 'classifier',
      stepSec: 1
    })
    for (const flag of ['-an', '-sn', '-dn', '-nostdin']) expect(args).toContain(flag)
    expect(args.slice(-5)).toEqual(['-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])
  })

  it('rounds a fractional input size so the frame size matches the filter', () => {
    const args = buildFocusSamplerArgs({
      videoPath: '/v.mp4',
      inputSize: 640.4,
      kind: 'classifier',
      stepSec: 1
    })
    expect(args[args.indexOf('-vf') + 1]).toBe('fps=1,scale=iw*sar:ih,setsar=1,scale=640:640')
  })
})
