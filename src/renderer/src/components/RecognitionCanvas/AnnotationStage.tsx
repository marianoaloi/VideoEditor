/**
 * The image plus its manual/AI boxes, drawn with react-konva (spec §4.2). Pointer input is
 * captured on the wrapper `div` (pointer capture keeps a drag alive outside the image) and
 * reported in IMAGE pixels; the drag state machine lives in `boxSelection.ts`. Mirrors
 * `CropDialog/CropStage.tsx`.
 */
import { useRef, type PointerEvent } from 'react'
import { Group, Image as KonvaImage, Label, Layer, Rect, Tag, Text, Stage } from 'react-konva'
import { boxToPixelBounds } from '@shared/core/boxMath'
import type { FloatRect, Point } from '@shared/core/cropMath'
import type { Box } from '@shared/domain/recognition'
import type { Size } from '@shared/domain/geometry'
import { StageWrapper } from './AnnotationStage.styled'
import { COLOR_BY_SOURCE } from './boxSelection'

export interface AnnotationStageProps {
  image: HTMLImageElement | null
  /** Natural pixel size of `image`. */
  source: Size
  /** View pixels per image pixel. */
  scale: number
  boxes: readonly Box[]
  /** `classId -> class name` (spec §3.3's configured classes), for each box's label. */
  classNameById: Readonly<Record<number, string>>
  deleted: boolean
  /** The box being drawn, in image pixels; `null` when nothing is pending. */
  pending: FloatRect | null
  onPress: (point: Point) => void
  onMove: (point: Point) => void
  onRelease: () => void
  onBoxClick?: (box: Box) => void
  /** A Shift+press on the image: replaces drawing for that gesture when set. */
  onShiftPress?: () => void
}

function boxToView(box: Box, source: Size, scale: number): FloatRect {
  const bounds = boxToPixelBounds(box, source)
  return {
    x: bounds.x1 * scale,
    y: bounds.y1 * scale,
    w: (bounds.x2 - bounds.x1) * scale,
    h: (bounds.y2 - bounds.y1) * scale
  }
}

export default function AnnotationStage(props: AnnotationStageProps) {
  const {
    image,
    source,
    scale,
    boxes,
    classNameById,
    deleted,
    pending,
    onPress,
    onMove,
    onRelease,
    onBoxClick,
    onShiftPress
  } = props
  const wrapper = useRef<HTMLDivElement>(null)
  const view: Size = {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale))
  }

  const toPoint = (event: PointerEvent<HTMLDivElement>): Point => {
    const box = wrapper.current?.getBoundingClientRect()
    return {
      x: (event.clientX - (box?.left ?? 0)) / scale,
      y: (event.clientY - (box?.top ?? 0)) / scale
    }
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    if (event.shiftKey && onShiftPress !== undefined) {
      onShiftPress()
      return
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onPress(toPoint(event))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.buttons === 1) onMove(toPoint(event))
  }

  return (
    <StageWrapper
      ref={wrapper}
      data-testid="annotation-stage"
      $width={view.width}
      $height={view.height}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onRelease}
      onPointerCancel={onRelease}
    >
      <Stage width={view.width} height={view.height}>
        <Layer listening={false}>
          <Rect x={0} y={0} width={view.width} height={view.height} fill="#000000" />
          {image !== null && (
            <KonvaImage image={image} x={0} y={0} width={view.width} height={view.height} />
          )}
          {deleted && (
            <Rect x={0} y={0} width={view.width} height={view.height} fill="rgba(200,0,0,0.35)" />
          )}
        </Layer>
        <Layer listening={onBoxClick !== undefined}>
          {boxes.map((box) => {
            const r = boxToView(box, source, scale)
            const color = COLOR_BY_SOURCE[box.source]
            const name = classNameById[box.classId] ?? `#${box.classId}`
            return (
              <Group key={box.id}>
                <Rect
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  stroke={color}
                  strokeWidth={2}
                  onClick={onBoxClick === undefined ? undefined : () => onBoxClick(box)}
                />
                <Label
                  x={r.x}
                  y={r.y - 16}
                  onClick={onBoxClick === undefined ? undefined : () => onBoxClick(box)}
                >
                  <Tag fill={color} />
                  <Text text={name} fontSize={12} padding={2} fill="#000000" />
                </Label>
              </Group>
            )
          })}
          {pending !== null && (
            <Rect
              x={pending.x * scale}
              y={pending.y * scale}
              width={pending.w * scale}
              height={pending.h * scale}
              stroke="#ffffff"
              dash={[4, 4]}
              strokeWidth={2}
            />
          )}
        </Layer>
      </Stage>
    </StageWrapper>
  )
}
