/** Sound Cutter channels: a cached spectrogram image, cut/concat processing, cancel. */
import { defineInvoke, type InvokeMapOf } from '../define'
import {
  AudioCancelRequestSchema,
  AudioProcessRequestSchema,
  AudioSpectrogramRequestSchema,
  type AudioProcessProgress,
  type AudioProcessResult,
  type AudioSpectrogramResult
} from '../../domain/audio'

export { AudioCancelRequestSchema, AudioProcessRequestSchema, AudioSpectrogramRequestSchema }

export const audioInvoke = {
  /** Renders (or reuses the cached) spectrogram PNG for the whole file. */
  'audio:spectrogram': defineInvoke(AudioSpectrogramRequestSchema).returns<AudioSpectrogramResult>(),
  /** Resolves with the outputs when done, or `cancelled` (no error). */
  'audio:process': defineInvoke(AudioProcessRequestSchema).returns<AudioProcessResult>(),
  'audio:cancel': defineInvoke(AudioCancelRequestSchema).returns<void>()
} as const

export type AudioInvoke = InvokeMapOf<typeof audioInvoke>

export interface AudioEvents {
  'audio:progress': AudioProcessProgress
}
