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
 * `Ctrl+Shift+S`, `+`, `-`, `1`, `F`, `2`) does not get bound here -- the fixed key wins, same
 * policy as the main panel's own collisions -- and a warning banner says why.
 *
 * A floating panel (`ZoomClassPanel`) on the right lets re-classing/deleting act on a whole class
 * or on a single box within it -- see that file for the hover/click/Shift+click details. It can
 * cover boxes underneath it, so `2` (or the "Hide/show classes" button) toggles it off.
 *
 * "Paint white" tool (the "Paint" button only -- deliberately no keyboard shortcut, so it can
 * never collide with a configured class key and silently swallow clicks meant for re-classing,
 * which is used far more often): while on, a plain drag (no Shift, so it never fights with
 * Shift+drag's box-drawing or ZoomCanvas's own pan) paints a white brush stroke instead, in source
 * pixels so the brush looks the same size on screen at any zoom. Strokes stay local (a live
 * preview canvas) until "Apply paint" bakes them into the file via `recognition:paint` -- a
 * destructive edit, same as rotate/crop, with a backup kept on disk. Meant for masking out a
 * look-alike part of the picture (e.g. a toy/animation) that would otherwise teach the detector
 * the wrong thing.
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
import type {
  Box as RecognitionBox,
  ClassEntry,
  PaintStroke
} from '@shared/domain/recognition'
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
import {
  DialogRoot,
  HeaderRow,
  HintRow,
  HintText,
  KeyCollisionWarning,
  OverlayContainer,
  StageArea,
  TitleText,
  ZoomControlsRow,
  ZoomLabel,
  ZoomSlider
} from './RecognitionZoomDialog.styled'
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
  onPaint: (strokes: readonly PaintStroke[]) => void
}

/** A brush stroke still being drawn, or waiting locally for "Apply paint": natural pixels. */
interface ActiveStroke {
  readonly points: readonly Point[]
  readonly radius: number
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
    onRemoveBox,
    onPaint
  } = props
  const dispatch = useAppDispatch()
  const { ref, size } = useElementSize<HTMLDivElement>()
  const container = useRef<HTMLDivElement | null>(null)
  const paintCanvas = useRef<HTMLCanvasElement | null>(null)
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
  const [showClassPanel, setShowClassPanel] = useState(true)
  const [paintMode, setPaintMode] = useState(false)
  const [brushRadius, setBrushRadius] = useState(16) // screen pixels, independent of zoom
  const [strokes, setStrokes] = useState<readonly PaintStroke[]>([])
  const [currentStroke, setCurrentStroke] = useState<ActiveStroke | null>(null)
  const pressAt = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  useEffect(() => {
    if (!open || natural.width === 0) return
    setView(centred(natural.width, natural.height, 1, viewport))
    setSliders(NEUTRAL_SLIDERS)
    setPending(EMPTY_PENDING_BOX)
    setHoveredClassId(null)
    setHoveredBoxId(null)
    setReclassClassId(null)
    setStrokes([])
    setCurrentStroke(null)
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
      setStrokes([])
      setCurrentStroke(null)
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
    },
    {
      id: 'recognitionZoom.toggleClassPanel',
      keys: ['2'],
      description: 'Hide/show the classes panel',
      run: () => setShowClassPanel((prev) => !prev)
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
    if (!showOverlay || event.button !== 0) return
    if (event.shiftKey) {
      // Stop ZoomCanvas's own drag-to-pan for this gesture: Shift+drag draws a box instead.
      event.stopPropagation()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      pressAt.current = { x: event.clientX, y: event.clientY, moved: false }
      setPending(pressPendingBox(toNaturalPoint(event), natural))
      return
    }
    if (paintMode) {
      // A plain drag paints instead of panning while this tool is on.
      event.stopPropagation()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      setCurrentStroke({ points: [toNaturalPoint(event)], radius: brushRadius / view.scale })
    }
  }
  const onOverlayPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // The window may have opened with Shift already held (Shift+click in the main panel), before
    // the keydown listener existed.
    setShiftHeld(event.shiftKey)
    const press = pressAt.current
    // A drag that wanders back near its start is still a drag, not a click.
    if (press !== null && distance(event, press) >= CLICK_SLOP_PX) press.moved = true
    if (pending.anchor !== null) setPending((prev) => movePendingBox(prev, toNaturalPoint(event), natural))
    if (currentStroke !== null) {
      const point = toNaturalPoint(event)
      setCurrentStroke((prev) => (prev === null ? prev : { ...prev, points: [...prev.points, point] }))
    }
  }
  const finishDraw = (): void => {
    pressAt.current = null
    if (pending.anchor === null) return
    setPending((prev) => releasePendingBox(prev))
  }
  const finishPaint = (): void => {
    setCurrentStroke((prev) => {
      if (prev !== null) setStrokes((prevStrokes) => [...prevStrokes, prev])
      return null
    })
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
    finishPaint()
  }

  useEffect(() => {
    const canvas = paintCanvas.current
    const ctx = canvas?.getContext('2d') ?? null
    if (canvas === null || ctx === null) return
    canvas.width = viewport.width
    canvas.height = viewport.height
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#ffffff'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const drawStroke = (points: readonly Point[], radius: number): void => {
      const screenRadius = radius * view.scale
      const toScreen = (p: Point): Point => ({
        x: view.pan.x + p.x * view.scale,
        y: view.pan.y + p.y * view.scale
      })
      const first = points[0]
      if (first === undefined) return
      if (points.length === 1) {
        const p = toScreen(first)
        ctx.beginPath()
        ctx.arc(p.x, p.y, screenRadius, 0, Math.PI * 2)
        ctx.fill()
        return
      }
      ctx.lineWidth = screenRadius * 2
      ctx.beginPath()
      const start = toScreen(first)
      ctx.moveTo(start.x, start.y)
      for (const point of points.slice(1)) {
        const p = toScreen(point)
        ctx.lineTo(p.x, p.y)
      }
      ctx.stroke()
    }
    for (const stroke of strokes) drawStroke(stroke.points, stroke.radius)
    if (currentStroke !== null) drawStroke(currentStroke.points, currentStroke.radius)
  }, [strokes, currentStroke, view.pan.x, view.pan.y, view.scale, viewport.width, viewport.height])

  return (
    <Dialog open={open} onClose={onClose} fullScreen aria-labelledby="recognition-zoom-title">
      <DialogRoot>
        <HeaderRow>
          <TitleText id="recognition-zoom-title" variant="subtitle1" noWrap>
            {title ?? 'Zoom'}
          </TitleText>
          <IconButton aria-label="Close" onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </HeaderRow>
        {zoomKeyCollisions.length > 0 && (
          <KeyCollisionWarning color="warning.main" variant="caption">
            Class key collision with a zoom-window shortcut:{' '}
            {zoomKeyCollisions.map((c) => `${c.class} [${c.key}]`).join(', ')}
          </KeyCollisionWarning>
        )}
        <StageArea>
          <OverlayContainer
            ref={setContainerRef}
            data-testid="recognition-zoom-overlay"
            onPointerDownCapture={onOverlayPointerDownCapture}
            onPointerMove={onOverlayPointerMove}
            onPointerUp={onOverlayPointerUp}
            onPointerCancel={() => {
              finishDraw()
              finishPaint()
            }}
            $drawMode={drawMode || paintMode}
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
              cursor={drawMode ? 'crosshair' : paintMode ? 'cell' : 'grab'}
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
            <canvas
              ref={paintCanvas}
              data-testid="recognition-zoom-paint-canvas"
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            />
          </OverlayContainer>
          {showOverlay && showClassPanel && (
            <ZoomClassPanel
              boxes={boxes}
              classes={classes}
              onHoverGroup={setHoveredClassId}
              onHoverBox={setHoveredBoxId}
              onPickGroup={handleClassItemClick}
              onPickBox={handleBoxItemClick}
            />
          )}
        </StageArea>
        {showOverlay && (classes.length > 0 || paintMode) && (
          <HintRow>
            <HintText variant="caption">
              {paintMode
                ? 'Drag to paint white · "Apply paint" bakes it into the file'
                : pending.rect === null
                  ? 'Shift+drag to draw a box · Shift+click to save and close'
                  : 'Pick a class to add the drawn box:'}
            </HintText>
            {!paintMode && <ClassButtons classes={classes} onPick={handleClassPick} />}
          </HintRow>
        )}
        <CropSliders values={sliders} rotationStep={1} onChange={setSliders} />
        <ZoomControlsRow>
          <ZoomLabel
            component="span"
            data-testid="recognition-zoom-label"
            onWheel={(event) => zoomTo(wheelZoom(view.scale, event.deltaY))}
            onDoubleClick={() => zoomTo(1)}
          >
            {formatZoom(view.scale)}
          </ZoomLabel>
          <ZoomSlider
            size="small"
            aria-label="Zoom"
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
          <Button size="small" onClick={() => setShowClassPanel((prev) => !prev)}>
            {showClassPanel ? 'Hide classes [2]' : 'Show classes [2]'}
          </Button>
          <Button
            size="small"
            variant={paintMode ? 'contained' : 'text'}
            onClick={() => setPaintMode((prev) => !prev)}
          >
            Paint
          </Button>
          {paintMode && (
            <>
              <Typography variant="caption" noWrap>
                Brush
              </Typography>
              <Slider
                size="small"
                aria-label="Brush size"
                min={4}
                max={60}
                value={brushRadius}
                onChange={(_, v) => setBrushRadius(Array.isArray(v) ? (v[0] ?? brushRadius) : v)}
                sx={{ width: 80 }}
              />
            </>
          )}
          {(strokes.length > 0 || currentStroke !== null) && (
            <>
              <Button
                size="small"
                onClick={() => {
                  setStrokes([])
                  setCurrentStroke(null)
                }}
              >
                Clear paint
              </Button>
              <Button
                size="small"
                variant="contained"
                color="error"
                onClick={() => {
                  onPaint(currentStroke === null ? strokes : [...strokes, currentStroke])
                  setStrokes([])
                  setCurrentStroke(null)
                }}
              >
                Apply paint
              </Button>
            </>
          )}
        </ZoomControlsRow>
      </DialogRoot>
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
