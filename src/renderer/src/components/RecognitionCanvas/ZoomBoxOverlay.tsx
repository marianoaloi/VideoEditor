/**
 * Renders one outline + label per box over the zoomed picture (spec §4.9). Pulled out of
 * `RecognitionZoomDialog` so that file stays a reasonable size; this component only draws --
 * `hoveredClassId` (hovering a group in `ZoomClassPanel`) recolors every box of that class opaque
 * white, and `hoveredBoxId` (hovering one of that group's boxes) does the same for just that box.
 */
import { Fragment } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { boxToPixelBounds } from '@shared/core/boxMath'
import type { Pan } from '@shared/core/zoomMath'
import type { Size } from '@shared/domain/geometry'
import type { Box as RecognitionBox } from '@shared/domain/recognition'
import { COLOR_BY_SOURCE } from './boxSelection'

export interface ZoomBoxOverlayProps {
  boxes: readonly RecognitionBox[]
  natural: Size
  pan: Pan
  scale: number
  classNameById: Readonly<Record<number, string>>
  hoveredClassId: number | null
  hoveredBoxId: string | null
  drawMode: boolean
  onBoxClick: (box: RecognitionBox) => void
}

export default function ZoomBoxOverlay({
  boxes,
  natural,
  pan,
  scale,
  classNameById,
  hoveredClassId,
  hoveredBoxId,
  drawMode,
  onBoxClick
}: ZoomBoxOverlayProps) {
  return (
    <>
      {boxes.map((box) => {
        const bounds = boxToPixelBounds(box, natural)
        const highlighted = box.classId === hoveredClassId || box.id === hoveredBoxId
        const color = highlighted ? '#ffffff' : COLOR_BY_SOURCE[box.source]
        const name = classNameById[box.classId] ?? `#${box.classId}`
        const left = pan.x + bounds.x1 * scale
        const top = pan.y + bounds.y1 * scale
        return (
          <Fragment key={box.id}>
            <Box
              data-testid="recognition-zoom-box"
              onClick={() => onBoxClick(box)}
              sx={{
                position: 'absolute',
                left,
                top,
                width: (bounds.x2 - bounds.x1) * scale,
                height: (bounds.y2 - bounds.y1) * scale,
                border: `2px solid ${color}`,
                bgcolor: highlighted ? '#ffffff' : 'transparent',
                cursor: drawMode ? 'crosshair' : 'pointer'
              }}
            />
            <Typography
              data-testid="recognition-zoom-box-label"
              onClick={() => onBoxClick(box)}
              sx={{
                position: 'absolute',
                left,
                top: top - 18,
                bgcolor: color,
                color: '#000000',
                fontSize: 12,
                lineHeight: '16px',
                px: 0.5,
                borderRadius: 0.5,
                cursor: drawMode ? 'crosshair' : 'pointer',
                userSelect: 'none'
              }}
            >
              {name}
            </Typography>
          </Fragment>
        )
      })}
    </>
  )
}
