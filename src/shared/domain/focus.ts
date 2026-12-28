/**
 * "Cut by focus classes" (Video Triage, key L): sample a video at 1 frame per second, run the
 * detector of a `.maloi` model and turn the seconds with a `focus` class into cut ranges.
 * "Quick select by focus" (key K): a faster single-range search of the same model, scanning
 * forward from 0 for the first focus second and backward from the end for the last one.
 */
import { z } from 'zod'
import { AbsPathSchema, NonNegIntSchema, TaskIdSchema } from './common'
import { RangeSchema } from './job'

/** One frame is sampled every this many seconds. */
export const FOCUS_STEP_SEC = 1
/** Focus seconds closer than this (seconds without focus in between) join into one group. */
export const FOCUS_TOLERANCE_SEC = 5

/** Sanity bound for the video duration the renderer reports (48 h). */
export const MAX_FOCUS_DURATION_MS = 48 * 3_600_000

export const FocusAnalyseRequestSchema = z.object({
  requestId: TaskIdSchema,
  videoPath: AbsPathSchema,
  maloiPath: AbsPathSchema,
  durationMs: z.number().int().positive().max(MAX_FOCUS_DURATION_MS)
})
export type FocusAnalyseRequest = z.input<typeof FocusAnalyseRequestSchema>

export const FocusCancelRequestSchema = z.object({ requestId: TaskIdSchema })
export type FocusCancelRequest = z.input<typeof FocusCancelRequestSchema>

export const FOCUS_OUTCOMES = ['done', 'cancelled', 'noFocusClasses'] as const
export const FocusOutcomeSchema = z.enum(FOCUS_OUTCOMES)
export type FocusOutcome = z.infer<typeof FocusOutcomeSchema>

export const FocusAnalyseResultSchema = z.object({
  requestId: TaskIdSchema,
  outcome: FocusOutcomeSchema,
  /** `[startMs, endMs]`, clamped to the duration; empty unless `outcome` is `done`. */
  ranges: z.array(RangeSchema)
})
export type FocusAnalyseResult = z.infer<typeof FocusAnalyseResultSchema>

/** Event `focus:progress`. */
export const FocusProgressSchema = z.object({
  requestId: TaskIdSchema,
  doneSec: NonNegIntSchema,
  totalSec: NonNegIntSchema
})
export type FocusProgress = z.infer<typeof FocusProgressSchema>

export const FocusQuickFindRequestSchema = z.object({
  requestId: TaskIdSchema,
  videoPath: AbsPathSchema,
  maloiPath: AbsPathSchema,
  durationMs: z.number().int().positive().max(MAX_FOCUS_DURATION_MS)
})
export type FocusQuickFindRequest = z.input<typeof FocusQuickFindRequestSchema>

export const FocusQuickFindResultSchema = z.object({
  requestId: TaskIdSchema,
  outcome: FocusOutcomeSchema,
  /** `[startMs, endMs]`, clamped to the duration; `null` unless a focus second was found. */
  range: RangeSchema.nullable()
})
export type FocusQuickFindResult = z.infer<typeof FocusQuickFindResultSchema>

/**
 * "Strip by class" (Image Triage's crop dialog): the same `.maloi` model, run once on a still
 * image instead of sampled video frames, for the envelope of all "focus" class detections.
 */
export const FocusDetectClassBoxRequestSchema = z.object({
  imagePath: AbsPathSchema,
  maloiPath: AbsPathSchema
})
export type FocusDetectClassBoxRequest = z.input<typeof FocusDetectClassBoxRequestSchema>
