/**
 * YOLO dataset-annotation domain (the "Recognition" workspace port, see
 * `MIGRATION_SPEC.md` in the source Python project). Owner (new feature): ui-recognition.
 *
 * `Box` is deliberately a sibling of `geometry.ts`'s `Rect`, not a reuse of it: `Rect` is an
 * integer pixel rectangle (crop/job-JSON convention), while a YOLO box is normalised 0..1
 * `{cx,cy,w,h}` relative to the image it was drawn on, plus a class id and a provenance tag.
 * Convert between the two with `src/shared/core/boxMath.ts`.
 */
import { z } from 'zod'
import { AbsPathSchema, IdSchema, NonNegIntSchema, TaskIdSchema } from './common'
import { IpcErrorSchema } from './errors'
import { MediaKindSchema } from './media'
import { RectSchema } from './geometry'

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
})
export type Box = z.infer<typeof BoxSchema>
export type BoxSource = Box['source']

/** One configured class: `id`/`class` match the YOLO label file; `key` is an optional shortcut. */
export const ClassEntrySchema = z.object({
  id: NonNegIntSchema,
  class: z.string().min(1),
  key: z.string().min(1).optional()
})
export type ClassEntry = z.infer<typeof ClassEntrySchema>

/**
 * `config.config` (spec §3.3). `pt`/`yolov5` are the legacy PyTorch weights/repo paths, kept so
 * an existing config round-trips; this port's inference path reads `onnxModel` instead.
 */
export const ClassConfigSchema = z.object({
  pt: z.string().optional(),
  yolov5: z.string().optional(),
  onnxModel: AbsPathSchema.optional(),
  classes: z.array(ClassEntrySchema)
})
export type ClassConfig = z.infer<typeof ClassConfigSchema>

export const RecognitionItemStatusSchema = z.enum(['pending', 'accepted', 'ignored'])
export type RecognitionItemStatus = z.infer<typeof RecognitionItemStatusSchema>

export const RecognitionItemSchema = z.object({
  id: IdSchema,
  path: AbsPathSchema,
  status: RecognitionItemStatusSchema,
  deleted: z.boolean(),
  kind: MediaKindSchema,
  manualBoxes: z.array(BoxSchema).nullable(),
  aiBoxes: z.array(BoxSchema).nullable(),
  width: NonNegIntSchema.optional(),
  height: NonNegIntSchema.optional(),
  /** Bumped by an in-place edit (rotate, crop); `?v=` cache-busts the `media://` image. */
  version: NonNegIntSchema
})
export type RecognitionItem = z.infer<typeof RecognitionItemSchema>

/** Why auto-review stopped on an image (spec §4.7); `null` means the tags matched. */
export const TagDiffKindSchema = z.enum(['empty', 'count', 'class', 'geometry']).nullable()
export type TagDiffKind = z.infer<typeof TagDiffKindSchema>

// ---- requests / results (recognition:* IPC) -------------------------------------------------
// `sessionId` here is a Recognition-only scope token returned by `recognition:openFolder`, not
// the shared `sessions` service slot: Recognition keeps its own root (different skip-folders,
// different accept/ignore/restore semantics than the generic triage move).

export const OpenRecognitionFolderRequestSchema = z.object({
  dir: AbsPathSchema,
  recursive: z.boolean().default(false)
})
export type OpenRecognitionFolderRequest = z.input<typeof OpenRecognitionFolderRequestSchema>

export const RecognitionSessionSchema = z.object({
  sessionId: IdSchema,
  root: AbsPathSchema,
  items: z.array(RecognitionItemSchema)
})
export type RecognitionSession = z.infer<typeof RecognitionSessionSchema>

export const RecognitionSessionRefSchema = z.object({ sessionId: IdSchema })

/**
 * `explicitPath` carries a CLI `-c`/embedding-kwarg override (spec §3.3 rule 1; wired in a later
 * phase). Without it, the handler only tries `<dir>/config.config` and the parent directory
 * (rules 2-3); the dialog fallback (rule 4) is the renderer's job, via `app:openFilesDialog`.
 */
export const LoadRecognitionConfigRequestSchema = z.object({
  dir: AbsPathSchema,
  explicitPath: AbsPathSchema.optional()
})
export type LoadRecognitionConfigRequest = z.input<typeof LoadRecognitionConfigRequestSchema>

export const ReadRecognitionLabelsRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema,
  classCount: NonNegIntSchema
})
export type ReadRecognitionLabelsRequest = z.input<typeof ReadRecognitionLabelsRequestSchema>

/** Which YOLO split an accepted image goes to (`<root>/tmp/<split>/{images,labels}`). */
export const RecognitionSplitSchema = z.enum(['train', 'test', 'validation'])
export type RecognitionSplit = z.infer<typeof RecognitionSplitSchema>

export const AcceptRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema,
  boxes: z.array(BoxSchema),
  /** Spec §4.4 step 1: accept on a `deleted` item runs ignore instead. */
  deleted: z.boolean().default(false),
  split: RecognitionSplitSchema.default('train')
})
export type AcceptRecognitionImageRequest = z.input<typeof AcceptRecognitionImageRequestSchema>

/** Spec §4.4 step 1: a `deleted` image is accepted-as-ignore instead, so the caller never see this
 * as a failure, only as a different outcome `kind`. */
export const AcceptRecognitionImageResultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('accepted'), imagePath: AbsPathSchema, labelPath: AbsPathSchema }),
  z.object({ kind: z.literal('ignored'), imagePath: AbsPathSchema })
])
export type AcceptRecognitionImageResult = z.infer<typeof AcceptRecognitionImageResultSchema>

export const IgnoreRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema
})
export type IgnoreRecognitionImageRequest = z.input<typeof IgnoreRecognitionImageRequestSchema>
export const IgnoreRecognitionImageResultSchema = z.object({ imagePath: AbsPathSchema })
export type IgnoreRecognitionImageResult = z.infer<typeof IgnoreRecognitionImageResultSchema>

export const RestoreRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema
})
export type RestoreRecognitionImageRequest = z.input<typeof RestoreRecognitionImageRequestSchema>
export const RestoreRecognitionImageResultSchema = z.object({ imagePath: AbsPathSchema })
export type RestoreRecognitionImageResult = z.infer<typeof RestoreRecognitionImageResultSchema>

export const RotateRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema,
  boxes: z.array(BoxSchema)
})
export type RotateRecognitionImageRequest = z.input<typeof RotateRecognitionImageRequestSchema>
export const RotateRecognitionImageResultSchema = z.object({
  boxes: z.array(BoxSchema),
  backupPath: AbsPathSchema,
  version: NonNegIntSchema
})
export type RotateRecognitionImageResult = z.infer<typeof RotateRecognitionImageResultSchema>

export const CropRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema,
  crop: RectSchema,
  boxes: z.array(BoxSchema)
})
export type CropRecognitionImageRequest = z.input<typeof CropRecognitionImageRequestSchema>
export const CropRecognitionImageResultSchema = z.object({
  boxes: z.array(BoxSchema),
  backupPath: AbsPathSchema,
  width: NonNegIntSchema,
  height: NonNegIntSchema,
  version: NonNegIntSchema
})
export type CropRecognitionImageResult = z.infer<typeof CropRecognitionImageResultSchema>

/**
 * One brush drag in the zoom window's "paint white" tool: a polyline of points plus a radius,
 * all in source (natural, already-oriented) pixels so it bakes correctly at any zoom level.
 */
export const PaintStrokeSchema = z.object({
  points: z.array(z.object({ x: z.number(), y: z.number() })).min(1),
  radius: z.number().positive()
})
export type PaintStroke = z.infer<typeof PaintStrokeSchema>

/** Paints every stroke white directly into the file (spec extension: "ignore this part of the
 * image"), the same destructive in-place edit as rotate/crop -- a backup is kept. No `boxes` in
 * or out: painting never changes box geometry, only pixels. */
export const PaintRecognitionImageRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema,
  strokes: z.array(PaintStrokeSchema).min(1)
})
export type PaintRecognitionImageRequest = z.input<typeof PaintRecognitionImageRequestSchema>
export const PaintRecognitionImageResultSchema = z.object({
  backupPath: AbsPathSchema,
  version: NonNegIntSchema
})
export type PaintRecognitionImageResult = z.infer<typeof PaintRecognitionImageResultSchema>

export const ExpandRecognitionGifRequestSchema = z.object({
  sessionId: IdSchema,
  path: AbsPathSchema
})
export type ExpandRecognitionGifRequest = z.input<typeof ExpandRecognitionGifRequestSchema>
export const ExpandRecognitionGifResultSchema = z.object({
  frames: z.array(AbsPathSchema),
  sourceRenamedTo: AbsPathSchema
})
export type ExpandRecognitionGifResult = z.infer<typeof ExpandRecognitionGifResultSchema>

export const CleanRecognitionNamesRequestSchema = z.object({ sessionId: IdSchema })
export type CleanRecognitionNamesRequest = z.input<typeof CleanRecognitionNamesRequestSchema>
export const CleanRecognitionNamesResultSchema = z.object({
  renamed: z.array(z.object({ from: AbsPathSchema, to: AbsPathSchema }))
})
export type CleanRecognitionNamesResult = z.infer<typeof CleanRecognitionNamesResultSchema>

// ---- AI inference (spec §4.5): batches of up to 10, with progress + cancel ------------------

export const RunRecognitionPredictRequestSchema = z.object({
  sessionId: IdSchema,
  taskId: TaskIdSchema,
  /** The exported `.onnx` file (`ClassConfig.onnxModel`); loaded once per path and cached. */
  modelPath: AbsPathSchema,
  paths: z.array(AbsPathSchema).min(1).max(10000)
})
export type RunRecognitionPredictRequest = z.input<typeof RunRecognitionPredictRequestSchema>

export const RecognitionPredictResultSchema = z.object({
  taskId: IdSchema,
  boxesByPath: z.record(z.string(), z.array(BoxSchema)),
  done: NonNegIntSchema,
  failed: NonNegIntSchema,
  cancelled: z.boolean()
})
export type RecognitionPredictResult = z.infer<typeof RecognitionPredictResultSchema>

/** Event `recognition:predictProgress`, throttled like `media:mosaicProgress`. */
export const RecognitionPredictProgressSchema = z.object({
  taskId: IdSchema,
  done: NonNegIntSchema,
  total: NonNegIntSchema,
  path: AbsPathSchema,
  error: IpcErrorSchema.optional()
})
export type RecognitionPredictProgress = z.infer<typeof RecognitionPredictProgressSchema>

export const CancelRecognitionTaskRequestSchema = z.object({ taskId: TaskIdSchema })
export type CancelRecognitionTaskRequest = z.input<typeof CancelRecognitionTaskRequestSchema>
