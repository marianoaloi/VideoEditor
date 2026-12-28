/**
 * Recognition workspace (spec §4.1-§4.4): a 1/4-panel image strip with accept/ignore/restore
 * navigation and manual box annotation (draw, class, re-class, delete).
 */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import { pixelBoundsToBox } from '@shared/core/boxMath'
import type { Point } from '@shared/core/cropMath'
import type { Size } from '@shared/domain/geometry'
import type { Box as RecognitionBox } from '@shared/domain/recognition'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import CropDialog from '../../components/CropDialog'
import ClassButtons from '../../components/RecognitionCanvas/ClassButtons'
import ReclassDialog from '../../components/RecognitionCanvas/ReclassDialog'
import RecognitionZoomDialog from '../../components/RecognitionCanvas/RecognitionZoomDialog'
import {
  COLOR_BY_SOURCE,
  EMPTY_PENDING_BOX,
  movePendingBox,
  pressPendingBox,
  releasePendingBox,
  type PendingBoxModel
} from '../../components/RecognitionCanvas/boxSelection'
import { call } from '../../app/api'
import { collectDroppedPaths } from '../../app/dropFiles'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { useNotify } from '../../app/notifications/notify'
import { measureImage } from '../imageTriage/imageSize'
import { detectKeyCollisions } from './keyCollisions'
import {
  activeItem,
  activeItemIndex,
  autoReviewStatusColor,
  autoReviewStatusLabel,
  classNameById,
  descriptionLine,
  visiblePanels
} from './logic'
import RecognitionPanel from './RecognitionPanel'
import {
  AutoReviewStatus,
  DescriptionLabel,
  FooterRow,
  HeaderRow,
  LegendItem,
  LegendRow,
  LegendSwatch,
  PanelsRow,
  ScreenRoot,
  StatusText
} from './RecognitionScreen.styled'
import {
  activePanelSet,
  boxAdded,
  boxRemoved,
  boxesReclassed,
  classRemoved,
  hideTagsToggled,
  recursiveToggled,
  selectRecognition
} from './recognitionSlice'
import {
  acceptCurrent,
  cleanRecognitionNames,
  clearActiveBoxes,
  copyAiToManualThenNext,
  copyBoxesToPrev,
  cropActive,
  ensureBoxesLoaded,
  ignoreCurrent,
  loadRecognitionConfigFromFile,
  openRecognitionFolder,
  paintActive,
  reloadFromFile,
  rerunAi,
  restorePrevious,
  rotateActive,
  runAutoReview,
  stopAutoReview
} from './recognitionThunks'
import { BUILTIN_RECOGNITION_KEYS, useRecognitionKeys } from './useRecognitionKeys'

interface ReclassTarget {
  index: number
  boxId: string
}

/** Legend for a box's border/label colour (`AnnotationStage`'s `COLOR_BY_SOURCE`), in the order
 * the user reads it: hand-drawn first, then AI-predicted, then loaded from a label file. */
const SOURCE_LEGEND: ReadonlyArray<{ source: RecognitionBox['source']; label: string }> = [
  { source: 'user', label: 'Manual' },
  { source: 'ai', label: 'AI' },
  { source: 'file', label: 'File' }
]

export default function RecognitionScreen() {
  const dispatch = useAppDispatch()
  const toast = useNotify()
  const state = useAppSelector(selectRecognition)
  const maxPanels = useAppSelector((s) => s.settings.value?.recognition.panelCount ?? 4)
  const panels = visiblePanels(state.items, state.position, maxPanels)
  const description = descriptionLine(state.items, state.position)

  const [pending, setPending] = useState<PendingBoxModel>(EMPTY_PENDING_BOX)
  const boundsRef = useRef<Size>({ width: 0, height: 0 })
  const [reclassTarget, setReclassTarget] = useState<ReclassTarget | null>(null)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [cropImage, setCropImage] = useState<{ url: string; width: number; height: number } | null>(
    null
  )

  const openFolder = async (): Promise<void> => {
    try {
      const picked = await call('app:openDirectoryDialog', { title: 'Open a folder of images' })
      if (picked.canceled || picked.path === null) return
      void dispatch(openRecognitionFolder({ dir: picked.path, recursive: state.recursive }))
    } catch (error: unknown) {
      toast.apiError(error, 'Opening the folder')
    }
  }

  const loadConfigFile = async (): Promise<void> => {
    try {
      const picked = await call('app:openFilesDialog', {
        title: 'Load config.config',
        multi: false,
        filters: [{ name: 'Config', extensions: ['config'] }]
      })
      if (picked.canceled || picked.paths[0] === undefined) return
      void dispatch(loadRecognitionConfigFromFile(picked.paths[0]))
    } catch (error: unknown) {
      toast.apiError(error, 'Loading the config file')
    }
  }

  const handleDrop = (event: DragEvent): void => {
    event.preventDefault()
    const dropped = collectDroppedPaths(event.dataTransfer)
    if (dropped.folders[0] === undefined) {
      toast.warning('Drop a folder of images')
      return
    }
    void dispatch(openRecognitionFolder({ dir: dropped.folders[0], recursive: state.recursive }))
  }

  const handleActivate = (index: number): void => {
    if (index !== state.activePanel) {
      dispatch(activePanelSet(index))
      setPending(EMPTY_PENDING_BOX)
    }
  }
  const handlePress = (_index: number, point: Point, source: Size): void => {
    boundsRef.current = source
    setPending(pressPendingBox(point, source))
  }
  const handleMove = (_index: number, point: Point): void => {
    setPending((prev) => movePendingBox(prev, point, boundsRef.current))
  }
  const handleRelease = (_index: number): void => {
    setPending((prev) => releasePendingBox(prev))
  }
  const handleBoxClick = (index: number, box: RecognitionBox): void => {
    setReclassTarget({ index, boxId: box.id })
  }
  const handleShiftPress = (index: number): void => {
    handleActivate(index)
    setZoomOpen(true)
  }

  const handleClassPick = (classId: number): void => {
    const index = activeItemIndex(state.position, state.activePanel)
    if (pending.rect !== null) {
      const rect = pending.rect
      const box = pixelBoundsToBox(
        { x1: rect.x, y1: rect.y, x2: rect.x + rect.w, y2: rect.y + rect.h },
        boundsRef.current,
        { id: crypto.randomUUID(), classId, confidence: 1, source: 'user' }
      )
      dispatch(boxAdded({ index, box }))
      setPending(EMPTY_PENDING_BOX)
    } else {
      dispatch(classRemoved({ index, classId }))
    }
  }

  const zoomItem = activeItem(state.items, state.position, state.activePanel)

  // Auto-load each VISIBLE item's label sidecar the first time it's shown (spec §4.6's
  // "for each visible panel..." -- not the whole folder at once).
  useEffect(() => {
    if (state.sessionId === null) return
    panels.forEach((item, i) => {
      if (item.manualBoxes === null) void dispatch(ensureBoxesLoaded(state.position + i))
    })
  }, [panels, state.position, state.sessionId, dispatch])

  const openCrop = (): void => {
    if (zoomItem === null) return
    const url = toMediaUrl(zoomItem.path, { version: zoomItem.version })
    measureImage(url).then(
      (size) => setCropImage({ url, ...size }),
      (error: unknown) => toast.apiError(error, zoomItem.path)
    )
  }

  useRecognitionKeys(
    {
      next: () => void dispatch(acceptCurrent('train')),
      nextTest: () => void dispatch(acceptCurrent('test')),
      nextValidation: () => void dispatch(acceptCurrent('validation')),
      prev: () => void dispatch(restorePrevious()),
      ignore: () => void dispatch(ignoreCurrent()),
      rerunAi: () => void dispatch(rerunAi()),
      reloadFromFile: () => void dispatch(reloadFromFile()),
      toggleHideTags: () => dispatch(hideTagsToggled()),
      clearBoxes: () => void dispatch(clearActiveBoxes()),
      rotate: () => void dispatch(rotateActive()),
      copyToPrev: () => void dispatch(copyBoxesToPrev()),
      copyAiToManualThenNext: () => void dispatch(copyAiToManualThenNext()),
      openZoom: () => setZoomOpen(true),
      openCrop,
      onClassKey: handleClassPick
    },
    state.classes
  )

  const collisions = detectKeyCollisions(state.classes, BUILTIN_RECOGNITION_KEYS)
  const empty = state.status === 'ready' && state.items.length === 0
  const namesById = classNameById(state.classes)

  return (
    <ScreenRoot onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
      <HeaderRow>
        <Typography variant="h6" component="h1">
          Recognition
        </Typography>
        <Button size="small" variant="outlined" onClick={() => void openFolder()}>
          Open Folder
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={state.root === null}
          onClick={() => void loadConfigFile()}
        >
          Load Config…
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={state.root === null}
          onClick={() => void dispatch(cleanRecognitionNames())}
        >
          Clean Name
        </Button>
        <FormControlLabel
          control={
            <Checkbox checked={state.recursive} onChange={() => dispatch(recursiveToggled())} />
          }
          label="Recursive"
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={state.autoReview}
              onChange={() =>
                state.autoReview ? void dispatch(stopAutoReview()) : void dispatch(runAutoReview())
              }
            />
          }
          label="Auto Review"
        />
        <LegendRow>
          {SOURCE_LEGEND.map(({ source, label }) => (
            <LegendItem key={source}>
              <LegendSwatch $color={COLOR_BY_SOURCE[source]} />
              <Typography variant="caption">{label}</Typography>
            </LegendItem>
          ))}
        </LegendRow>
      </HeaderRow>
      {state.autoReviewStop !== null && (
        <AutoReviewStatus $bgColor={autoReviewStatusColor(state.autoReviewStop.kind)}>
          {autoReviewStatusLabel(state.autoReviewStop)}
        </AutoReviewStatus>
      )}
      {collisions.length > 0 && (
        <Typography color="warning.main" variant="caption">
          Class key collision with a built-in shortcut:{' '}
          {collisions.map((c) => `${c.class} [${c.key}]`).join(', ')}
        </Typography>
      )}
      <PanelsRow>
        {state.status === 'opening' && <StatusText>Scanning...</StatusText>}
        {empty && <StatusText>No images in this folder.</StatusText>}
        {panels.map((item, index) => (
          <RecognitionPanel
            key={item.id}
            item={item}
            index={index}
            active={index === state.activePanel}
            pending={pending}
            hideTags={state.hideTags}
            classNameById={namesById}
            onActivate={handleActivate}
            onPress={handlePress}
            onMove={handleMove}
            onRelease={handleRelease}
            onBoxClick={handleBoxClick}
            onShiftPress={handleShiftPress}
          />
        ))}
      </PanelsRow>
      <ClassButtons classes={state.classes} onPick={handleClassPick} />
      <FooterRow>
        <Button size="small" onClick={() => void dispatch(ignoreCurrent())}>
          Ignore (↑)
        </Button>
        <Button size="small" onClick={() => void dispatch(restorePrevious())}>
          Prev (←)
        </Button>
        <Button
          size="small"
          variant="contained"
          onClick={() => void dispatch(acceptCurrent('train'))}
        >
          Next (→)
        </Button>
        <DescriptionLabel data-testid="item-label" variant="body2">
          {description}
        </DescriptionLabel>
      </FooterRow>
      <ReclassDialog
        open={reclassTarget !== null}
        classes={state.classes}
        onPick={(classId) => {
          if (reclassTarget === null) return
          dispatch(
            boxesReclassed({ index: reclassTarget.index, boxIds: [reclassTarget.boxId], classId })
          )
          setReclassTarget(null)
        }}
        onDelete={() => {
          if (reclassTarget === null) return
          dispatch(boxRemoved({ index: reclassTarget.index, boxId: reclassTarget.boxId }))
          setReclassTarget(null)
        }}
        onCancel={() => setReclassTarget(null)}
      />
      {cropImage !== null && (
        <CropDialog
          open
          mode="image"
          title={zoomItem?.path}
          image={cropImage}
          onAccept={(result) => {
            setCropImage(null)
            if (result.crop !== null) void dispatch(cropActive(result.crop))
            // A bright/contrast/rotation-only result has nowhere to go: Recognition's crop tool
            // (unlike Image Triage's) only ever persists a pixel crop, never preview adjustments.
          }}
          onCancel={() => setCropImage(null)}
        />
      )}
      {zoomItem !== null && (
        <RecognitionZoomDialog
          open={zoomOpen}
          imageUrl={toMediaUrl(zoomItem.path, { version: zoomItem.version })}
          title={zoomItem.path}
          boxes={zoomItem.manualBoxes ?? []}
          classes={state.classes}
          classNameById={namesById}
          onClose={() => setZoomOpen(false)}
          onBoxClick={(box) =>
            setReclassTarget({
              index: activeItemIndex(state.position, state.activePanel),
              boxId: box.id
            })
          }
          onAddBox={(box) =>
            dispatch(boxAdded({ index: activeItemIndex(state.position, state.activePanel), box }))
          }
          onRemoveClass={(classId) =>
            dispatch(
              classRemoved({ index: activeItemIndex(state.position, state.activePanel), classId })
            )
          }
          onReclassClass={(classId, newClassId) => {
            const boxIds = (zoomItem.manualBoxes ?? [])
              .filter((box) => box.classId === classId)
              .map((box) => box.id)
            dispatch(
              boxesReclassed({
                index: activeItemIndex(state.position, state.activePanel),
                boxIds,
                classId: newClassId
              })
            )
          }}
          onRemoveBox={(boxId) =>
            dispatch(
              boxRemoved({ index: activeItemIndex(state.position, state.activePanel), boxId })
            )
          }
          onPaint={(strokes) => void dispatch(paintActive(strokes))}
        />
      )}
    </ScreenRoot>
  )
}
