/**
 * Recognition's zoom/inspect window (spec §4.9): the same pan/zoom/brightness/contrast/rotation
 * preview as `ZoomViewer` (never saved to disk), with the active image's boxes overlaid so they
 * can be re-classed or deleted, plus drawing a brand-new box.
 *
 * A plain drag still pans (ZoomCanvas's own behaviour); Shift+drag draws a box instead, so the
 * two gestures never fight over the same mouse-down -- holding Shift (even without moving the
 * mouse) switches the cursor to a crosshair over the picture, as a hint. A Shift+click without
 * dragging closes the window: every edit made here is already dispatched to the store, so
 * closing is saving. The overlay (existing boxes, drawing, and labels) is hidden while the
 * preview rotation is non-zero, since its screen position is only simple to compute for the
 * unrotated case.
 *
 * The configured class keys work here too, same add/remove-class semantics as the main panel.
 * A class key that collides with one of this window's own fixed keys (`Escape`, `Ctrl+S`,
 * `Ctrl+Shift+S`, `+`, `-`, `1`, `F`) does not get bound here -- the fixed key wins, same policy
 * as the main panel's own collisions -- and a warning banner says why.
 *
 * A floating panel (`ZoomClassPanel`) on the right lets re-classing/deleting act on a whole class
 * or on a single box within it -- see that file for the hover/click/Shift+click details.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import CloseIcon from '@mui/icons-material/Close'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Slider from '@mui/material/Slider'
import Typography from '@mui/material/Typography'
import { NEUTRAL_SLIDERS, type SliderValues } from '@shared/core/adjustments'
import { pixelBoundsToBox } from '@shared/core/boxMath'
import type { Point } from '@shared/core/cropMath'
import {
  ZOOM_SLIDER_MAX,
  ZOOM_SLIDER_MIN,
  clampPan,
  clampZoom,
  formatZoom,
  panForZoomAbout,
  sliderFromZoom,
  wheelZoom,
  zoomFromSlider,
  zoomToFit,
  type Pan
} from '@shared/core/zoomMath'
import type { Box as RecognitionBox, ClassEntry } from '@shared/domain/recognition'
import { useAppDispatch } from '../../app/hooks'
import { modalClosed, modalOpened } from '../../app/keymap/keymapSlice'
import type { KeyBinding } from '../../app/keymap/types'
import { useKeymap } from '../../app/keymap/useKeymap'
import ClassButtons from './ClassButtons'
import ReclassDialog from './ReclassDialog'
import ZoomBoxOverlay from './ZoomBoxOverlay'
import ZoomClassPanel from './ZoomClassPanel'
import {
  EMPTY_PENDING_BOX,
  movePendingBox,
  pressPendingBox,
  releasePendingBox,
  type PendingBoxModel
} from './boxSelection'
import CropSliders from '../CropDialog/CropSliders'
import { useElementSize, useLoadedImage } from '../CropDialog/hooks'
import ZoomCanvas from '../ZoomViewer/ZoomCanvas'

export interface RecognitionZoomDialogProps {
  open: boolean
  imageUrl: string
  title?: string
  boxes: readonly RecognitionBox[]
  classes: readonly ClassEntry[]
  classNameById: Readonly<Record<number, string>>
  onClose: () => void
  onBoxClick: (box: RecognitionBox) => void
  onAddBox: (box: RecognitionBox) => void
  onRemoveClass: (classId: number) => void
  onReclassClass: (classId: number, newClassId: number) => void
  onRemoveBox: (boxId: string) => void
}

const FALLBACK_VIEWPORT = { width: 900, height: 560 }

/** A Shift press released within this many screen pixels is a click (save and close), not a draw. */
const CLICK_SLOP_PX = 4

function distance(event: { clientX: number; clientY: number }, from: { x: number; y: number }) {
  return Math.hypot(event.clientX - from.x, event.clientY - from.y)
}

interface View {
  scale: number
  pan: Pan
}

function centred(width: number, height: number, scale: number, viewport = FALLBACK_VIEWPORT): View {
  return { scale, pan: clampPan({ x: 0, y: 0 }, { width, height }, scale, viewport) }
}

/** No `width`/`height` props (unlike `ZoomViewer`): Recognition doesn't track them on the item,
 * so the natural size comes from the loaded `<img>` itself once it decodes. */
export default function RecognitionZoomDialog(props: RecognitionZoomDialogProps) {
  const {
    open,
    imageUrl,
    title,
    boxes,
    classes,
    classNameById,
    onClose,
    onBoxClick,
    onAddBox,
    onRemoveClass,
    onReclassClass,
    onRemoveBox
  } = props
  const dispatch = useAppDispatch()
  const { ref, size } = useElementSize<HTMLDivElement>()
  const container = useRef<HTMLDivElement | null>(null)
  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      container.current = node
      ref(node)
    },
    [ref]
  )
  const viewport = size ?? FALLBACK_VIEWPORT
  const loaded = useLoadedImage(open ? imageUrl : null)
  const natural = {
    width: loaded.image?.naturalWidth ?? 0,
    height: loaded.image?.naturalHeight ?? 0
  }
  const [view, setView] = useState<View>(() => centred(0, 0, 1))
  const [sliders, setSliders] = useState<SliderValues>(NEUTRAL_SLIDERS)
  const [pending, setPending] = useState<PendingBoxModel>(EMPTY_PENDING_BOX)
  const [shiftHeld, setShiftHeld] = useState(false)
  const [hoveredClassId, setHoveredClassId] = useState<number | null>(null)
  const [hoveredBoxId, setHoveredBoxId] = useState<string | null>(null)
  const [reclassClassId, setReclassClassId] = useState<number | null>(null)
  const pressAt = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  useEffect(() => {
    if (!open || natural.width === 0) return
    setView(centred(natural.width, natural.height, 1, viewport))
    setSliders(NEUTRAL_SLIDERS)
    setPending(EMPTY_PENDING_BOX)
    setHoveredClassId(null)
    setHoveredBoxId(null)
    setReclassClassId(null)
    // Reset only when another picture is opened/decoded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, imageUrl, natural.width, natural.height])

  useEffect(() => {
    if (!open) return undefined
    dispatch(modalOpened('zoom'))
    return () => {
      dispatch(modalClosed('zoom'))
      setPending(EMPTY_PENDING_BOX)
      setHoveredClassId(null)
      setHoveredBoxId(null)
      setReclassClassId(null)
      pressAt.current = null
    }
  }, [open, dispatch])

  // Shift shows a crosshair cursor over the picture as a drawing-mode hint; a window-level
  // listener (not an element handler) also catches Shift pressed/released while focus is
  // elsewhere, and losing focus (Alt+Tab, DevTools, ...) can't leave the cursor stuck.
  useEffect(() => {
    if (!open) {
      setShiftHeld(false)
      return undefined
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') setShiftHeld(true)
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') setShiftHeld(false)
    }
    const onBlur = (): void => setShiftHeld(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [open])

  const zoomTo = useCallback(
    (next: number) => {
      const scale = clampZoom(next)
      const centre = { x: viewport.width / 2, y: viewport.height / 2 }
      setView((v) => ({
        scale,
        pan: clampPan(panForZoomAbout(v.pan, centre, v.scale, scale), natural, scale, viewport)
      }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewport.width, viewport.height, natural.width, natural.height]
  )
  const fit = useCallback(() => {
    setView(centred(natural.width, natural.height, zoomToFit(natural, viewport), viewport))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural.width, natural.height, viewport.width, viewport.height])

  const handleClassPick = (classId: number): void => {
    const rect = pending.rect
    if (rect === null) {
      onRemoveClass(classId)
      return
    }
    const box = pixelBoundsToBox(
      { x1: rect.x, y1: rect.y, x2: rect.x + rect.w, y2: rect.y + rect.h },
      natural,
      { id: crypto.randomUUID(), classId, confidence: 1, source: 'user' }
    )
    onAddBox(box)
    setPending(EMPTY_PENDING_BOX)
  }

  const handleClassItemClick = (classId: number, shiftKey: boolean): void => {
    if (shiftKey) {
      onRemoveClass(classId)
      return
    }
    setReclassClassId(classId)
  }

  const handleBoxItemClick = (box: RecognitionBox, shiftKey: boolean): void => {
    if (shiftKey) {
      onRemoveBox(box.id)
      return
    }
    onBoxClick(box)
  }

  const bindings: KeyBinding[] = [
    {
      id: 'recognitionZoom.close',
      keys: ['Escape', 'Ctrl+S', 'Ctrl+Shift+S'],
      description: 'Close the zoom window',
      allowInInput: true,
      run: onClose
    },
    {
      id: 'recognitionZoom.in',
      keys: ['Plus'],
      description: 'Zoom in',
      allowRepeat: true,
      run: () => zoomTo(view.scale * 1.1)
    },
    {
      id: 'recognitionZoom.out',
      keys: ['Minus'],
      description: 'Zoom out',
      allowRepeat: true,
      run: () => zoomTo(view.scale * 0.9)
    },
    {
      id: 'recognitionZoom.actual',
      keys: ['1'],
      description: 'Zoom to 100 %',
      run: () => zoomTo(1)
    },
    {
      id: 'recognitionZoom.fit',
      keys: ['F'],
      description: 'Fit the picture to the window',
      run: fit
    }
  ]
  // This window's own fixed keys win over a configured class key, same policy as the main
  // panel's `detectKeyCollisions` (spec §7 bug 12): the colliding class keeps its button, just
  // not its keyboard shortcut here.
  const zoomBuiltinKeys = new Set(bindings.flatMap((b) => b.keys).map((k) => k.toUpperCase()))
  const zoomKeyCollisions = classes.filter(
    (entry) => entry.key !== undefined && zoomBuiltinKeys.has(entry.key.toUpperCase())
  )
  const classBindings: KeyBinding[] = classes
    .filter((entry): entry is ClassEntry & { key: string } => entry.key !== undefined)
    .filter((entry) => !zoomBuiltinKeys.has(entry.key.toUpperCase()))
    .map((entry) => ({
      id: `recognitionZoom.class.${entry.id}`,
      keys: [entry.key],
      description: `${entry.class}: add the pending box, or remove the class`,
      run: () => handleClassPick(entry.id)
    }))
  useKeymap('zoom', [...bindings, ...classBindings], { enabled: open })

  const showOverlay = sliders.rotation === 0

  useEffect(() => {
    if (!showOverlay) setPending(EMPTY_PENDING_BOX)
  }, [showOverlay])

  const toNaturalPoint = (event: ReactPointerEvent<HTMLDivElement>): Point => {
    const rect = container.current?.getBoundingClientRect()
    const screenX = event.clientX - (rect?.left ?? 0)
    const screenY = event.clientY - (rect?.top ?? 0)
    return { x: (screenX - view.pan.x) / view.scale, y: (screenY - view.pan.y) / view.scale }
  }
  const drawMode = showOverlay && (shiftHeld || pending.anchor !== null)

  const onOverlayPointerDownCapture = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!showOverlay || !event.shiftKey || event.button !== 0) return
    // Stop ZoomCanvas's own drag-to-pan from starting for this gesture: Shift+drag draws instead.
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pressAt.current = { x: event.clientX, y: event.clientY, moved: false }
    setPending(pressPendingBox(toNaturalPoint(event), natural))
  }
  const onOverlayPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // The window may have opened with Shift already held (Shift+click in the main panel), before
    // the keydown listener existed.
    setShiftHeld(event.shiftKey)
    const press = pressAt.current
    // A drag that wanders back near its start is still a drag, not a click.
    if (press !== null && distance(event, press) >= CLICK_SLOP_PX) press.moved = true
    if (pending.anchor === null) return
    setPending((prev) => movePendingBox(prev, toNaturalPoint(event), natural))
  }
  const finishDraw = (): void => {
    pressAt.current = null
    if (pending.anchor === null) return
    setPending((prev) => releasePendingBox(prev))
  }
  const onOverlayPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const press = pressAt.current
    if (press !== null && !press.moved && distance(event, press) < CLICK_SLOP_PX) {
      pressAt.current = null
      setPending(EMPTY_PENDING_BOX)
      onClose()
      return
    }
    finishDraw()
  }

  return (
    <Dialog open={open} onClose={onClose} fullScreen aria-labelledby="recognition-zoom-title">
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          bgcolor: 'background.default'
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', px: 2, py: 0.5, gap: 1 }}>
          <Typography id="recognition-zoom-title" variant="subtitle1" noWrap sx={{ flex: 1 }}>
            {title ?? 'Zoom'}
          </Typography>
          <IconButton aria-label="Close" onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </Box>
        {zoomKeyCollisions.length > 0 && (
          <Typography color="warning.main" variant="caption" sx={{ px: 2 }}>
            Class key collision with a zoom-window shortcut:{' '}
            {zoomKeyCollisions.map((c) => `${c.class} [${c.key}]`).join(', ')}
          </Typography>
        )}
        <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <Box
            ref={setContainerRef}
            data-testid="recognition-zoom-overlay"
            onPointerDownCapture={onOverlayPointerDownCapture}
            onPointerMove={onOverlayPointerMove}
            onPointerUp={onOverlayPointerUp}
            onPointerCancel={finishDraw}
            sx={{
              position: 'absolute',
              inset: 0,
              overflow: 'hidden',
              touchAction: 'none',
              cursor: drawMode ? 'crosshair' : 'default'
            }}
          >
            <ZoomCanvas
              image={loaded.image}
              natural={natural}
              viewport={viewport}
              scale={view.scale}
              pan={view.pan}
              rotation={sliders.rotation}
              adjust={{ bright: sliders.brightness / 255, contrast: sliders.contrast / 100 }}
              onView={(scale, pan) => setView({ scale, pan })}
              cursor={drawMode ? 'crosshair' : 'grab'}
            />
            {showOverlay && (
              <ZoomBoxOverlay
                boxes={boxes}
                natural={natural}
                pan={view.pan}
                scale={view.scale}
                classNameById={classNameById}
                hoveredClassId={hoveredClassId}
                hoveredBoxId={hoveredBoxId}
                drawMode={drawMode}
                onBoxClick={onBoxClick}
              />
            )}
            {showOverlay && pending.rect !== null && (
              <Box
                sx={{
                  position: 'absolute',
                  left: view.pan.x + pending.rect.x * view.scale,
                  top: view.pan.y + pending.rect.y * view.scale,
                  width: pending.rect.w * view.scale,
                  height: pending.rect.h * view.scale,
                  border: '2px dashed #ffffff',
                  pointerEvents: 'none'
                }}
              />
            )}
          </Box>
          {showOverlay && (
            <ZoomClassPanel
              boxes={boxes}
              classes={classes}
              onHoverGroup={setHoveredClassId}
              onHoverBox={setHoveredBoxId}
              onPickGroup={handleClassItemClick}
              onPickBox={handleBoxItemClick}
            />
          )}
        </Box>
        {showOverlay && classes.length > 0 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {pending.rect === null
                ? 'Shift+drag to draw a box · Shift+click to save and close'
                : 'Pick a class to add the drawn box:'}
            </Typography>
            <ClassButtons classes={classes} onPick={handleClassPick} />
          </Box>
        )}
        <CropSliders values={sliders} rotationStep={1} onChange={setSliders} />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1 }}>
          <Typography
            component="span"
            data-testid="recognition-zoom-label"
            onWheel={(event) => zoomTo(wheelZoom(view.scale, event.deltaY))}
            onDoubleClick={() => zoomTo(1)}
            sx={{
              bgcolor: 'secondary.light',
              color: 'secondary.contrastText',
              px: 1,
              borderRadius: 1,
              minWidth: 90,
              textAlign: 'center',
              userSelect: 'none'
            }}
          >
            {formatZoom(view.scale)}
          </Typography>
          <Slider
            size="small"
            aria-label="Zoom"
            sx={{ flex: 1 }}
            min={ZOOM_SLIDER_MIN}
            max={ZOOM_SLIDER_MAX}
            step={5}
            value={sliderFromZoom(view.scale)}
            onChange={(_, v) => zoomTo(zoomFromSlider(Array.isArray(v) ? (v[0] ?? 100) : v))}
            onDoubleClick={() => zoomTo(1)}
          />
          <Button size="small" onClick={() => zoomTo(1)}>
            100 % [1]
          </Button>
          <Button size="small" onClick={fit}>
            Fit [F]
          </Button>
        </Box>
      </Box>
      <ReclassDialog
        open={reclassClassId !== null}
        classes={classes}
        onPick={(newClassId) => {
          if (reclassClassId !== null) onReclassClass(reclassClassId, newClassId)
          setReclassClassId(null)
        }}
        onDelete={() => {
          if (reclassClassId !== null) onRemoveClass(reclassClassId)
          setReclassClassId(null)
        }}
        onCancel={() => setReclassClassId(null)}
      />
    </Dialog>
  )
}
