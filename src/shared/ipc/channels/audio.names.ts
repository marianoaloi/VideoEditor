/** Runtime channel names for `audio.ts` (zod-free: the preload bundles this file). */
import { channelNames } from '../define'
import type { AudioEvents, AudioInvoke } from './audio'

export const AUDIO_INVOKE_CHANNELS = channelNames<keyof AudioInvoke & string>()([
  'audio:spectrogram',
  'audio:process',
  'audio:cancel'
])

export const AUDIO_EVENT_CHANNELS = channelNames<keyof AudioEvents & string>()(['audio:progress'])
