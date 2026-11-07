/**
 * Pure geometry for YOLO boxes (`domain/recognition.ts`'s `Box`): pixel conversion, IoU, clipping
 * to a crop, 90°-turn rotation and deep-cloning. Owner (new feature): ui-recognition.
 *
 * `clipToCrop`/`rotateQuarterTurn` exist specifically so the Recognition crop/rotate tools never
 * repeat the ported app's own bugs (crop leaves boxes un-clipped; rotate leaves boxes un-rotated).
 */
import type { Box } from '../domain/recognition';
import type { Rect, Size } from '../domain/geometry';

/** A box's bounds in pixels of the image it belongs to (`{x1,y1,x2,y2}`, half-open). */
export interface PixelBounds {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export function boxToPixelBounds(box: Box, size: Size): PixelBounds {
  const halfW = (box.w * size.width) / 2;
  const halfH = (box.h * size.height) / 2;
  const cx = box.cx * size.width;
  const cy = box.cy * size.height;
  return { x1: cx - halfW, y1: cy - halfH, x2: cx + halfW, y2: cy + halfH };
}

/** Builds a `Box` from pixel bounds of an image of the given size. Does not clamp to `[0,1]`. */
export function pixelBoundsToBox(
  bounds: PixelBounds,
  size: Size,
  fields: Pick<Box, 'id' | 'classId' | 'confidence' | 'source'>
): Box {
  const w = (bounds.x2 - bounds.x1) / size.width;
  const h = (bounds.y2 - bounds.y1) / size.height;
  const cx = (bounds.x1 + bounds.x2) / 2 / size.width;
  const cy = (bounds.y1 + bounds.y2) / 2 / size.height;
  return { ...fields, cx, cy, w, h };
}

/**
 * Intersection over union of two boxes. Computed directly in normalised units: since both axes
 * are scaled by the same image size, the area ratio (and so the IoU) is identical to pixel units.
 */
export function iou(a: Box, b: Box): number {
  const ax1 = a.cx - a.w / 2;
  const ay1 = a.cy - a.h / 2;
  const ax2 = a.cx + a.w / 2;
  const ay2 = a.cy + a.h / 2;
  const bx1 = b.cx - b.w / 2;
  const by1 = b.cy - b.h / 2;
  const bx2 = b.cx + b.w / 2;
  const by2 = b.cy + b.h / 2;

  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const interW = Math.max(0, ix2 - ix1);
  const interH = Math.max(0, iy2 - iy1);
  const interArea = interW * interH;
  if (interArea === 0) return 0;

  const areaA = a.w * a.h;
  const areaB = b.w * b.h;
  const unionArea = areaA + areaB - interArea;
  return unionArea <= 0 ? 0 : interArea / unionArea;
}

/**
 * Re-expresses `box` (normalised to `imageSize`) in the frame of a `crop` rectangle (pixels of
 * the same image). Returns `null` when the box has no overlap with the crop at all.
 */
export function clipToCrop(box: Box, imageSize: Size, crop: Rect): Box | null {
  const bounds = boxToPixelBounds(box, imageSize);
  const x1 = Math.max(bounds.x1, crop.x);
  const y1 = Math.max(bounds.y1, crop.y);
  const x2 = Math.min(bounds.x2, crop.x + crop.w);
  const y2 = Math.min(bounds.y2, crop.y + crop.h);
  if (x2 <= x1 || y2 <= y1) return null;

  const clipped: PixelBounds = { x1: x1 - crop.x, y1: y1 - crop.y, x2: x2 - crop.x, y2: y2 - crop.y };
  return pixelBoundsToBox(clipped, { width: crop.w, height: crop.h }, box);
}

export type QuarterTurn = 'cw' | 'ccw';

/**
 * Rotates a normalised box by one 90° turn of the image it belongs to (the caller applies this
 * once per quarter turn). `cw`/`ccw` match the standard screen convention (y grows downward).
 */
export function rotateQuarterTurn(box: Box, direction: QuarterTurn): Box {
  const { cx, cy, w, h } = box;
  const [newCx, newCy] = direction === 'ccw' ? [cy, 1 - cx] : [1 - cy, cx];
  return { ...box, cx: newCx, cy: newCy, w: h, h: w };
}

/** Deep-clones boxes so copying them to another image never shares references (spec §7 bug 3). */
export function cloneBoxes(boxes: readonly Box[]): Box[] {
  return boxes.map((box) => ({ ...box }));
}
