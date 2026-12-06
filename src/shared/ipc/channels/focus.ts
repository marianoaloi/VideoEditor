/** Focus-class cutting channels (Video Triage key L): analyse a video with a `.maloi` model. */
import { defineInvoke, type InvokeMapOf } from '../define'
import {
  FocusAnalyseRequestSchema,
  FocusCancelRequestSchema,
  type FocusAnalyseResult,
  type FocusProgress
} from '../../domain/focus'

export { FocusAnalyseRequestSchema, FocusCancelRequestSchema }

export const focusInvoke = {
  /** Resolves with the ranges when done, or `cancelled` / `noFocusClasses` (no error). */
  'focus:analyse': defineInvoke(FocusAnalyseRequestSchema).returns<FocusAnalyseResult>(),
  'focus:cancel': defineInvoke(FocusCancelRequestSchema).returns<void>()
} as const

export type FocusInvoke = InvokeMapOf<typeof focusInvoke>

export interface FocusEvents {
  'focus:progress': FocusProgress
}
