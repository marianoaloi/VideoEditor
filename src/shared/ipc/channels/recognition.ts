/**
 * Recognition channels (the YOLO-annotation workspace port): open folder, config discovery,
 * label I/O, accept/ignore/restore, rotate/crop/GIF/clean-names tools.
 * Owner (new feature): ui-recognition. `recognition:predict`/`cancelTask` arrive in a later phase.
 */
import { defineInvoke, type InvokeMapOf } from '../define'
import type { ClassConfig } from '../../domain/recognition'
import {
  AcceptRecognitionImageRequestSchema,
  CleanRecognitionNamesRequestSchema,
  CropRecognitionImageRequestSchema,
  ExpandRecognitionGifRequestSchema,
  IgnoreRecognitionImageRequestSchema,
  LoadRecognitionConfigRequestSchema,
  OpenRecognitionFolderRequestSchema,
  ReadRecognitionLabelsRequestSchema,
  RestoreRecognitionImageRequestSchema,
  RotateRecognitionImageRequestSchema,
  type AcceptRecognitionImageResult,
  type Box,
  type CleanRecognitionNamesResult,
  type CropRecognitionImageResult,
  type ExpandRecognitionGifResult,
  type IgnoreRecognitionImageResult,
  type RecognitionSession,
  type RestoreRecognitionImageResult,
  type RotateRecognitionImageResult
} from '../../domain/recognition'

export {
  AcceptRecognitionImageRequestSchema,
  CleanRecognitionNamesRequestSchema,
  CropRecognitionImageRequestSchema,
  ExpandRecognitionGifRequestSchema,
  IgnoreRecognitionImageRequestSchema,
  LoadRecognitionConfigRequestSchema,
  OpenRecognitionFolderRequestSchema,
  ReadRecognitionLabelsRequestSchema,
  RestoreRecognitionImageRequestSchema,
  RotateRecognitionImageRequestSchema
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
  'recognition:expandGif': defineInvoke(
    ExpandRecognitionGifRequestSchema
  ).returns<ExpandRecognitionGifResult>(),
  'recognition:cleanNames': defineInvoke(
    CleanRecognitionNamesRequestSchema
  ).returns<CleanRecognitionNamesResult>()
} as const

export type RecognitionInvoke = InvokeMapOf<typeof recognitionInvoke>

export type RecognitionEvents = Record<never, never>
