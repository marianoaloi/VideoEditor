/**
 * Recognition channels (the YOLO-annotation workspace port): open folder, config discovery,
 * label I/O, accept/ignore/restore, rotate/crop/GIF/clean-names tools, batched AI inference.
 * Owner (new feature): ui-recognition.
 */
import { defineInvoke, type InvokeMapOf } from '../define'
import type { ClassConfig } from '../../domain/recognition'
import {
  AcceptRecognitionImageRequestSchema,
  CancelRecognitionTaskRequestSchema,
  CleanRecognitionNamesRequestSchema,
  CropRecognitionImageRequestSchema,
  ExpandRecognitionGifRequestSchema,
  IgnoreRecognitionImageRequestSchema,
  LoadRecognitionConfigRequestSchema,
  OpenRecognitionFolderRequestSchema,
  PaintRecognitionImageRequestSchema,
  ReadRecognitionLabelsRequestSchema,
  RestoreRecognitionImageRequestSchema,
  RotateRecognitionImageRequestSchema,
  RunRecognitionPredictRequestSchema,
  type AcceptRecognitionImageResult,
  type Box,
  type CleanRecognitionNamesResult,
  type CropRecognitionImageResult,
  type ExpandRecognitionGifResult,
  type IgnoreRecognitionImageResult,
  type PaintRecognitionImageResult,
  type RecognitionPredictProgress,
  type RecognitionPredictResult,
  type RecognitionSession,
  type RestoreRecognitionImageResult,
  type RotateRecognitionImageResult
} from '../../domain/recognition'

export {
  AcceptRecognitionImageRequestSchema,
  CancelRecognitionTaskRequestSchema,
  CleanRecognitionNamesRequestSchema,
  CropRecognitionImageRequestSchema,
  ExpandRecognitionGifRequestSchema,
  IgnoreRecognitionImageRequestSchema,
  LoadRecognitionConfigRequestSchema,
  OpenRecognitionFolderRequestSchema,
  PaintRecognitionImageRequestSchema,
  ReadRecognitionLabelsRequestSchema,
  RestoreRecognitionImageRequestSchema,
  RotateRecognitionImageRequestSchema,
  RunRecognitionPredictRequestSchema
}

export const recognitionInvoke = {
  'recognition:openFolder': defineInvoke(
    OpenRecognitionFolderRequestSchema
  ).returns<RecognitionSession>(),
  /** `NOT_CONFIGURED` when neither `explicitPath` nor `<dir>`/its parent has a `config.config`. */
  'recognition:loadConfig': defineInvoke(LoadRecognitionConfigRequestSchema).returns<ClassConfig>(),
  'recognition:readLabels': defineInvoke(ReadRecognitionLabelsRequestSchema).returns<
    Box[] | null
  >(),
  'recognition:accept': defineInvoke(
    AcceptRecognitionImageRequestSchema
  ).returns<AcceptRecognitionImageResult>(),
  'recognition:ignore': defineInvoke(
    IgnoreRecognitionImageRequestSchema
  ).returns<IgnoreRecognitionImageResult>(),
  'recognition:restore': defineInvoke(
    RestoreRecognitionImageRequestSchema
  ).returns<RestoreRecognitionImageResult>(),
  'recognition:rotate90': defineInvoke(
    RotateRecognitionImageRequestSchema
  ).returns<RotateRecognitionImageResult>(),
  'recognition:crop': defineInvoke(
    CropRecognitionImageRequestSchema
  ).returns<CropRecognitionImageResult>(),
  /** Zoom window "paint white" tool: bakes every stroke white into the file, backed up first. */
  'recognition:paint': defineInvoke(
    PaintRecognitionImageRequestSchema
  ).returns<PaintRecognitionImageResult>(),
  'recognition:expandGif': defineInvoke(
    ExpandRecognitionGifRequestSchema
  ).returns<ExpandRecognitionGifResult>(),
  'recognition:cleanNames': defineInvoke(
    CleanRecognitionNamesRequestSchema
  ).returns<CleanRecognitionNamesResult>(),
  /** Batches of up to 10 (spec §4.5); progress via `recognition:predictProgress`. */
  'recognition:predict': defineInvoke(
    RunRecognitionPredictRequestSchema
  ).returns<RecognitionPredictResult>(),
  'recognition:cancelTask': defineInvoke(CancelRecognitionTaskRequestSchema).returns<void>()
} as const

export type RecognitionInvoke = InvokeMapOf<typeof recognitionInvoke>

export interface RecognitionEvents {
  'recognition:predictProgress': RecognitionPredictProgress
}
