/**
 * Sound Cutter domain (the single-file audio counterpart of the Cutter's `VideoJob`): render a
 * spectrogram, then cut or concat the marked ranges. There is no sidecar JSON and no job queue
 * entry here: `audio:process` runs ffmpeg directly and reports progress by `requestId`.
 */
import { z } from 'zod';
import { AbsPathSchema, NonNegIntSchema, TaskIdSchema } from './common';
import { ProcessingModeSchema, RangeSchema } from './job';

export const AudioSpectrogramRequestSchema = z.object({ path: AbsPathSchema });
export type AudioSpectrogramRequest = z.input<typeof AudioSpectrogramRequestSchema>;

export const AudioSpectrogramResultSchema = z.object({
  /** PNG on disk (temp cache), served back through `media://`. */
  imagePath: AbsPathSchema,
  durationMs: NonNegIntSchema
});
export type AudioSpectrogramResult = z.infer<typeof AudioSpectrogramResultSchema>;

export const AudioProcessRequestSchema = z.object({
  /** Chosen by the renderer; matches `audio:progress` events and cancels with `audio:cancel`. */
  requestId: TaskIdSchema,
  path: AbsPathSchema,
  times: z.array(RangeSchema).min(1),
  posExecution: ProcessingModeSchema
});
export type AudioProcessRequest = z.input<typeof AudioProcessRequestSchema>;

export const AudioOutcomeSchema = z.enum(['done', 'cancelled']);
export type AudioOutcome = z.infer<typeof AudioOutcomeSchema>;

export const AudioProcessResultSchema = z.object({
  requestId: TaskIdSchema,
  outcome: AudioOutcomeSchema,
  /** Absolute paths of the written file(s); empty when cancelled. */
  outputs: z.array(AbsPathSchema)
});
export type AudioProcessResult = z.infer<typeof AudioProcessResultSchema>;

export const AudioCancelRequestSchema = z.object({ requestId: TaskIdSchema });
export type AudioCancelRequest = z.input<typeof AudioCancelRequestSchema>;

/** Event `audio:progress`. */
export const AudioProcessProgressSchema = z.object({
  requestId: TaskIdSchema,
  progress: z.number().min(0).max(1),
  stepIndex: NonNegIntSchema,
  stepCount: z.number().int().positive()
});
export type AudioProcessProgress = z.infer<typeof AudioProcessProgressSchema>;
