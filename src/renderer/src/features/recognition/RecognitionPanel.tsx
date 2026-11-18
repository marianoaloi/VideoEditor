/** One panel of the strip: loads the image, fits it to the panel, hosts the annotation canvas. */
import type { Point } from '@shared/core/cropMath'
import { fitScale } from '@shared/core/cropMath'
import type { Size } from '@shared/domain/geometry'
import type { Box as RecognitionBox, RecognitionItem } from '@shared/domain/recognition'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import AnnotationStage from '../../components/RecognitionCanvas/AnnotationStage'
import { useElementSize, useLoadedImage } from '../../components/CropDialog/hooks'
import type { PendingBoxModel } from '../../components/RecognitionCanvas/boxSelection'
import { ClassCountBar, ClassCountItem, ImageWrap, PanelFrame } from './RecognitionPanel.styled'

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
    <PanelFrame ref={ref} data-testid="recognition-panel" $active={active}>
      {image !== null && source.width > 0 && (
        <ImageWrap>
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
        </ImageWrap>
      )}
      {image !== null && source.width > 0 && classCountEntries.length > 0 && (
        <ClassCountBar data-testid="recognition-class-count-bar">
          {classCountEntries.map((entry) => (
            <ClassCountItem
              key={entry.classId}
              data-testid="recognition-class-count-item"
              component="span"
            >
              {entry.name}: {entry.count}
            </ClassCountItem>
          ))}
        </ClassCountBar>
      )}
    </PanelFrame>
  )
}
