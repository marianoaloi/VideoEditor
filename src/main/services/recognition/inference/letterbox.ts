/** YOLOv5 letterbox preprocessing: resize+pad to a square input, normalise to NCHW float32. */
import sharp from 'sharp'
import type { RawImage } from '../../media/imageOps'

export interface LetterboxGeometry {
  readonly scale: number
  readonly padX: number
  readonly padY: number
  readonly resizedWidth: number
  readonly resizedHeight: number
}

/** YOLOv5's grey pad colour (114, 114, 114). */
const LETTERBOX_BACKGROUND = { r: 114, g: 114, b: 114 }

/** The resize+pad geometry alone (pure, testable without sharp). */
export function computeLetterbox(
  srcWidth: number,
  srcHeight: number,
  target: number
): LetterboxGeometry {
  const scale = Math.min(target / srcWidth, target / srcHeight)
  const resizedWidth = Math.max(1, Math.round(srcWidth * scale))
  const resizedHeight = Math.max(1, Math.round(srcHeight * scale))
  return {
    scale,
    padX: Math.floor((target - resizedWidth) / 2),
    padY: Math.floor((target - resizedHeight) / 2),
    resizedWidth,
    resizedHeight
  }
}

/** Interleaved RGB `Uint8` pixels -> planar (channel-first) `Float32`, scaled to `[0,1]`. */
function toChwFloat32(rgb: Buffer, size: number): Float32Array {
  const pixels = size * size
  const tensor = new Float32Array(pixels * 3)
  for (let i = 0; i < pixels; i += 1) {
    tensor[i] = (rgb[i * 3] ?? 0) / 255
    tensor[pixels + i] = (rgb[i * 3 + 1] ?? 0) / 255
    tensor[pixels * 2 + i] = (rgb[i * 3 + 2] ?? 0) / 255
  }
  return tensor
}

/** Resizes+pads `image` to `target`x`target` and returns a normalised NCHW tensor. */
export async function letterboxToTensor(
  image: RawImage,
  target: number
): Promise<{ tensor: Float32Array; geometry: LetterboxGeometry }> {
  const geometry = computeLetterbox(image.width, image.height, target)
  const { data } = await sharp(image.data, {
    raw: { width: image.width, height: image.height, channels: image.channels }
  })
    .resize(geometry.resizedWidth, geometry.resizedHeight)
    .extend({
      top: geometry.padY,
      bottom: Math.max(0, target - geometry.resizedHeight - geometry.padY),
      left: geometry.padX,
      right: Math.max(0, target - geometry.resizedWidth - geometry.padX),
      background: LETTERBOX_BACKGROUND
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { tensor: toChwFloat32(data, target), geometry }
}

/** Maps a detection's pixel-space center/size in the letterboxed frame back to a normalised box. */
export function deletterboxToBox(
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  geometry: LetterboxGeometry,
  originalSize: { width: number; height: number }
): { cx: number; cy: number; w: number; h: number } {
  return {
    cx: (centerX - geometry.padX) / geometry.scale / originalSize.width,
    cy: (centerY - geometry.padY) / geometry.scale / originalSize.height,
    w: width / geometry.scale / originalSize.width,
    h: height / geometry.scale / originalSize.height
  }
}
