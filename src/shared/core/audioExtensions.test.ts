import { describe, expect, it } from 'vitest'
import { AUDIO_EXTENSIONS, isAudioFileName } from './audioExtensions'

describe('isAudioFileName', () => {
  it('accepts every supported extension, case-insensitively', () => {
    for (const ext of AUDIO_EXTENSIONS) {
      expect(isAudioFileName(`song.${ext}`)).toBe(true)
      expect(isAudioFileName(`SONG.${ext.toUpperCase()}`)).toBe(true)
    }
  })

  it('accepts a full path, not just a bare name', () => {
    expect(isAudioFileName('C:\\music\\track.mp3')).toBe(true)
  })

  it('rejects unsupported extensions and extension-less names', () => {
    expect(isAudioFileName('clip.mp4')).toBe(false)
    expect(isAudioFileName('notes.txt')).toBe(false)
    expect(isAudioFileName('noextension')).toBe(false)
  })
})
