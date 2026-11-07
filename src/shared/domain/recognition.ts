/**
 * YOLO dataset-annotation domain (the "Recognition" workspace port, see
 * `MIGRATION_SPEC.md` in the source Python project). Owner (new feature): ui-recognition.
 *
 * `Box` is deliberately a sibling of `geometry.ts`'s `Rect`, not a reuse of it: `Rect` is an
 * integer pixel rectangle (crop/job-JSON convention), while a YOLO box is normalised 0..1
 * `{cx,cy,w,h}` relative to the image it was drawn on, plus a class id and a provenance tag.
 * Convert between the two with `src/shared/core/boxMath.ts`.
 */
import { z } from 'zod';
import { AbsPathSchema, IdSchema, NonNegIntSchema } from './common';
import { MediaKindSchema } from './media';

/** `cx,cy,w,h` normalised 0..1 (YOLO convention): center and size relative to the image. */
export const BoxSchema = z.object({
  id: IdSchema,
  classId: NonNegIntSchema,
  cx: z.number().min(0).max(1),
  cy: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  /** 1.0 for a human-drawn or file-loaded box; the model's score for an AI box. */
  confidence: z.number().min(0).max(1),
  /** `file`: loaded from the label sidecar. `user`: drawn/edited by hand. `ai`: model output. */
  source: z.enum(['file', 'user', 'ai'])
});
export type Box = z.infer<typeof BoxSchema>;
export type BoxSource = Box['source'];

/** One configured class: `id`/`class` match the YOLO label file; `key` is an optional shortcut. */
export const ClassEntrySchema = z.object({
  id: NonNegIntSchema,
  class: z.string().min(1),
  key: z.string().min(1).optional()
});
export type ClassEntry = z.infer<typeof ClassEntrySchema>;

/**
 * `config.config` (spec §3.3). `pt`/`yolov5` are the legacy PyTorch weights/repo paths, kept so
 * an existing config round-trips; this port's inference path reads `onnxModel` instead.
 */
export const ClassConfigSchema = z.object({
  pt: z.string().optional(),
  yolov5: z.string().optional(),
  onnxModel: AbsPathSchema.optional(),
  classes: z.array(ClassEntrySchema)
});
export type ClassConfig = z.infer<typeof ClassConfigSchema>;

export const RecognitionItemStatusSchema = z.enum(['pending', 'accepted', 'ignored']);
export type RecognitionItemStatus = z.infer<typeof RecognitionItemStatusSchema>;

export const RecognitionItemSchema = z.object({
  id: IdSchema,
  path: AbsPathSchema,
  status: RecognitionItemStatusSchema,
  deleted: z.boolean(),
  kind: MediaKindSchema,
  manualBoxes: z.array(BoxSchema).nullable(),
  aiBoxes: z.array(BoxSchema).nullable(),
  width: NonNegIntSchema.optional(),
  height: NonNegIntSchema.optional()
});
export type RecognitionItem = z.infer<typeof RecognitionItemSchema>;

/** Why auto-review stopped on an image (spec §4.7); `null` means the tags matched. */
export const TagDiffKindSchema = z.enum(['empty', 'count', 'class', 'geometry']).nullable();
export type TagDiffKind = z.infer<typeof TagDiffKindSchema>;
