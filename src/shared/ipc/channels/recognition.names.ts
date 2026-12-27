/** Runtime channel names for `recognition.ts` (zod-free: the preload bundles this file). */
import { channelNames } from '../define'
import type { RecognitionEvents, RecognitionInvoke } from './recognition'

export const RECOGNITION_INVOKE_CHANNELS = channelNames<keyof RecognitionInvoke & string>()([
  'recognition:openFolder',
  'recognition:loadConfig',
  'recognition:readLabels',
  'recognition:accept',
  'recognition:ignore',
  'recognition:restore',
  'recognition:rotate90',
  'recognition:crop',
  'recognition:paint',
  'recognition:expandGif',
  'recognition:cleanNames',
  'recognition:predict',
  'recognition:cancelTask'
])

export const RECOGNITION_EVENT_CHANNELS = channelNames<keyof RecognitionEvents & string>()([
  'recognition:predictProgress'
])
