import { describe, expect, it } from 'vitest'
import {
  AudioArgsError,
  audioCodecForExtension,
  audioOutputNames,
  buildAudioSteps,
  outputBase
} from './audioArgs'

describe('outputBase', () => {
  it('strips exactly the last extension', () => {
    expect(outputBase('C:\\music\\song.mp3')).toBe('C:\\music\\song')
  })

  it('returns the path unchanged when there is no extension', () => {
    expect(outputBase('C:\\music\\song')).toBe('C:\\music\\song')
  })
})

describe('audioCodecForExtension', () => {
  it('knows every supported extension', () => {
    for (const ext of ['.mp3', '.wav', '.flac', '.ogg', '.oga', '.opus', '.m4a', '.aac', '.wma']) {
      expect(audioCodecForExtension(ext).codec.length).toBeGreaterThan(0)
    }
  })

  it('throws for an unknown extension', () => {
    expect(() => audioCodecForExtension('.xyz')).toThrow(AudioArgsError)
  })
})

describe('buildAudioSteps', () => {
  const inputPath = 'C:\\music\\song.mp3'

  it('throws when there are no ranges', () => {
    expect(() => buildAudioSteps({ inputPath, ranges: [], concat: false })).toThrow(AudioArgsError)
  })

  it('cut: one step per range, named <base>.<i><ext>, in range order', () => {
    const steps = buildAudioSteps({
      inputPath,
      ranges: [
        [1000, 2000],
        [5000, 9000]
      ],
      concat: false
    })
    expect(steps.map((s) => s.kind)).toEqual(['cut', 'cut'])
    expect(steps.map((s) => s.output)).toEqual(['C:\\music\\song.0.mp3', 'C:\\music\\song.1.mp3'])
    expect(steps[0]?.expectedMs).toBe(1000)
    expect(steps[1]?.expectedMs).toBe(4000)
    expect(steps[0]?.argv).toContain('-ss')
    expect(steps[0]?.argv).toContain('1000ms')
    expect(steps[0]?.argv).toContain('-vn')
  })

  it('normalises a reversed range (end before start)', () => {
    const steps = buildAudioSteps({ inputPath, ranges: [[2000, 1000]], concat: false })
    expect(steps[0]?.argv).toContain('1000ms')
    expect(steps[0]?.expectedMs).toBe(1000)
  })

  it('concat: the cut parts plus one combined output named <base><ext>', () => {
    const steps = buildAudioSteps({
      inputPath,
      ranges: [
        [0, 1000],
        [2000, 5000]
      ],
      concat: true
    })
    expect(steps.map((s) => s.kind)).toEqual(['cut', 'cut', 'concat'])
    const last = steps[steps.length - 1]
    expect(last?.output).toBe('C:\\music\\song.mp3')
    expect(last?.argv).toContain('-filter_complex')
    expect(last?.expectedMs).toBe(4000)
  })

  it('throws for an unsupported extension', () => {
    expect(() => buildAudioSteps({ inputPath: 'C:\\x.xyz', ranges: [[0, 1000]], concat: false })).toThrow(
      AudioArgsError
    )
  })
})

describe('audioOutputNames', () => {
  const inputPath = 'C:\\music\\song.mp3'

  it('cut: one name per range', () => {
    expect(audioOutputNames(inputPath, 2, false)).toEqual(['song.0.mp3', 'song.1.mp3'])
  })

  it('concat: one combined name, or none without ranges', () => {
    expect(audioOutputNames(inputPath, 2, true)).toEqual(['song.mp3'])
    expect(audioOutputNames(inputPath, 0, true)).toEqual([])
  })
})
