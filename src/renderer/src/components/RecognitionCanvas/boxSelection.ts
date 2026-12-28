/**
 * Draw-a-box state machine (spec §4.3 "Draw box"): a drag creates a PENDING rectangle, in image
 * pixels; nothing is created until a class is picked ("Add box with class"). Mirrors
 * `CropDialog/selection.ts`'s shape, but simpler: no corners, no move-existing-selection — an
 * existing box is edited only through the class buttons / reclass dialog, never dragged.
 */
import type { Size } from '@shared/domain/geometry'
import type { Box } from '@shared/domain/recognition'
import { rectFromPoints, type FloatRect, type Point } from '@shared/core/cropMath'

export interface PendingBoxModel {
  readonly anchor: Point | null
  readonly rect: FloatRect | null
}

export const EMPTY_PENDING_BOX: PendingBoxModel = { anchor: null, rect: null }

/** Box outline/label colour by provenance, shared by `AnnotationStage` and the zoom window. */
export const COLOR_BY_SOURCE: Readonly<Record<Box['source'], string>> = {
  file: '#2dd4bf',
  user: '#facc15',
  ai: '#f87171'
}

/** A drag shorter than this (either edge, image pixels) is a click, not a box: discard it. */
const MIN_EDGE_IMAGE_PX = 2

function clampPoint(point: Point, bounds: Size): Point {
  return {
    x: Math.min(Math.max(point.x, 0), bounds.width),
    y: Math.min(Math.max(point.y, 0), bounds.height)
  }
}

export function pressPendingBox(point: Point, bounds: Size): PendingBoxModel {
  return { anchor: clampPoint(point, bounds), rect: null }
}

export function movePendingBox(
  model: PendingBoxModel,
  point: Point,
  bounds: Size
): PendingBoxModel {
  if (model.anchor === null) return model
  return { anchor: model.anchor, rect: rectFromPoints(model.anchor, clampPoint(point, bounds)) }
}

export function releasePendingBox(model: PendingBoxModel): PendingBoxModel {
  const { rect } = model
  if (rect === null || rect.w < MIN_EDGE_IMAGE_PX || rect.h < MIN_EDGE_IMAGE_PX)
    return EMPTY_PENDING_BOX
  return { anchor: null, rect }
}
