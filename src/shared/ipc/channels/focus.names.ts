/** Runtime channel names for `focus.ts` (zod-free: the preload bundles this file). */
import { channelNames } from '../define'
import type { FocusEvents, FocusInvoke } from './focus'

export const FOCUS_INVOKE_CHANNELS = channelNames<keyof FocusInvoke & string>()([
  'focus:analyse',
  'focus:quickFind',
  'focus:cancel',
  'focus:detectClassBox'
])

export const FOCUS_EVENT_CHANNELS = channelNames<keyof FocusEvents & string>()(['focus:progress'])
