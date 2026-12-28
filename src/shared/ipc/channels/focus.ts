/**
 * Focus-class channels: `focus:analyse` (Video Triage key L, full scan) and `focus:quickFind`
 * (key K, single-range fast scan) analyse a video with a `.maloi` model; both share `focus:cancel`.
 */
import { defineInvoke, type InvokeMapOf } from '../define'
import type { Rect } from '../../domain/geometry'
import {
  FocusAnalyseRequestSchema,
  FocusCancelRequestSchema,
  FocusDetectClassBoxRequestSchema,
  FocusQuickFindRequestSchema,
  type FocusAnalyseResult,
  type FocusProgress,
  type FocusQuickFindResult
} from '../../domain/focus'

export {
  FocusAnalyseRequestSchema,
  FocusCancelRequestSchema,
  FocusDetectClassBoxRequestSchema,
  FocusQuickFindRequestSchema
}

export const focusInvoke = {
  /** Resolves with the ranges when done, or `cancelled` / `noFocusClasses` (no error). */
  'focus:analyse': defineInvoke(FocusAnalyseRequestSchema).returns<FocusAnalyseResult>(),
  /** Resolves with a single range when found, or `cancelled` / `noFocusClasses` (no error). */
  'focus:quickFind': defineInvoke(FocusQuickFindRequestSchema).returns<FocusQuickFindResult>(),
  'focus:cancel': defineInvoke(FocusCancelRequestSchema).returns<void>(),
  /** "Strip by class" (Image Triage): the `.maloi`'s best "focus" class box in a still image. */
  'focus:detectClassBox': defineInvoke(FocusDetectClassBoxRequestSchema).returns<Rect>()
} as const

export type FocusInvoke = InvokeMapOf<typeof focusInvoke>

export interface FocusEvents {
  'focus:progress': FocusProgress
}
