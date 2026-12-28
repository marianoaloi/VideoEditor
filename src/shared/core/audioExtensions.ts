/**
 * Which file names count as audio for the Sound Cutter. Case-insensitive, extension only (same
 * convention as `videoExtensions.ts`).
 */
import { extname } from './paths'

/** Without the leading dot, for the native "open file" dialog filter. */
export const AUDIO_EXTENSIONS: readonly string[] = [
  'mp3',
  'wav',
  'flac',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'wma'
]

const DOTTED_SET: ReadonlySet<string> = new Set(AUDIO_EXTENSIONS.map((ext) => `.${ext}`))

/** True when `fileName` (or a full path) has one of the supported audio extensions. */
export function isAudioFileName(fileName: string): boolean {
  const ext = extname(fileName).toLowerCase()
  return ext !== '' && DOTTED_SET.has(ext)
}
