/** One panel of the strip: loads the image, fits it to the panel, hosts the annotation canvas. */
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import type { Point } from '@shared/core/cropMath'
import { fitScale } from '@shared/core/cropMath'
import type { Size } from '@shared/domain/geometry'
import type { Box as RecognitionBox, RecognitionItem } from '@shared/domain/recognition'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import AnnotationStage from '../../components/RecognitionCanvas/AnnotationStage'
import { useElementSize, useLoadedImage } from '../../components/CropDialog/hooks'
import type { PendingBoxModel } from '../../components/RecognitionCanvas/boxSelection'

export interface RecognitionPanelProps {
  item: RecognitionItem
  index: number
  active: boolean
  pending: PendingBoxModel
  /** Spec §4.3 key `3`: view-only, never written to disk. */
  hideTags: boolean
  /** `classId -> class name`, for the label drawn on each box. */
  classNameById: Readonly<Record<number, string>>
  onActivate: (index: number, source: Size) => void
  onPress: (index: number, point: Point, source: Size) => void
  onMove: (index: number, point: Point) => void
  onRelease: (index: number) => void
  onBoxClick: (index: number, box: RecognitionBox) => void
  /** Shift+click on the image: open it in the zoom window. */
  onShiftPress: (index: number) => void
}

export default function RecognitionPanel(props: RecognitionPanelProps) {
  const {
    item,
    index,
    active,
    pending,
    hideTags,
    classNameById,
    onActivate,
    onPress,
    onMove,
    onRelease,
    onBoxClick,
    onShiftPress
  } = props
  const { ref, size } = useElementSize<HTMLDivElement>()
  const { image } = useLoadedImage(toMediaUrl(item.path, { version: item.version }))
  const source: Size = { width: image?.naturalWidth ?? 0, height: image?.naturalHeight ?? 0 }
  const scale = size === null || source.width === 0 ? 1 : fitScale(source, size)

  // Counted from every manual box regardless of the hide-tags toggle, so the summary still helps
  // spot a wrong class even while the on-canvas labels are hidden.
  const classCounts = new Map<number, number>()
  for (const box of item.manualBoxes ?? []) {
    classCounts.set(box.classId, (classCounts.get(box.classId) ?? 0) + 1)
  }
  const classCountEntries = Array.from(classCounts.entries())
    .map(([classId, count]) => ({ classId, name: classNameById[classId] ?? `#${classId}`, count }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <Box
      ref={ref}
      data-testid="recognition-panel"
      sx={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        bgcolor: 'common.black',
        border: 2,
        borderColor: active ? 'primary.main' : 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
      }}
    >
      {image !== null && source.width > 0 && (
        <Box sx={{ position: 'relative', display: 'inline-block' }}>
          <AnnotationStage
            image={image}
            source={source}
            scale={scale}
            boxes={hideTags ? [] : (item.manualBoxes ?? [])}
            classNameById={classNameById}
            deleted={item.deleted}
            pending={active ? pending.rect : null}
            onPress={(point) => {
              onActivate(index, source)
              onPress(index, point, source)
            }}
            onMove={(point) => onMove(index, point)}
            onRelease={() => onRelease(index)}
            onBoxClick={(box) => onBoxClick(index, box)}
            onShiftPress={() => onShiftPress(index)}
          />
          {classCountEntries.length > 0 && (
            <Box
              data-testid="recognition-class-count-bar"
              sx={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 1,
                bgcolor: 'rgba(0, 0, 0, 0.65)',
                py: 0.25,
                px: 0.5,
                pointerEvents: 'none'
              }}
            >
              {classCountEntries.map((entry) => (
                <Typography
                  key={entry.classId}
                  data-testid="recognition-class-count-item"
                  component="span"
                  sx={{ fontSize: 12, color: '#ffffff', whiteSpace: 'nowrap' }}
                >
                  {entry.name}: {entry.count}
                </Typography>
              ))}
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
}
