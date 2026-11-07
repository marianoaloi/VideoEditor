/**
 * Recognition's zoom/inspect window (spec §4.9): the same pan/zoom/brightness/contrast/rotation
 * preview as `ZoomViewer` (never saved to disk), with the active image's boxes overlaid so they
 * can be re-classed or deleted. Modal keymap scope `zoom`, opened by `Ctrl+S`/`Ctrl+Shift+S`.
 *
 * Simplified from the spec: drawing a NEW box in the zoom window is not supported here (use the
 * main panel); the overlay is also hidden while the preview rotation is non-zero, since its
 * screen position is only simple to compute for the unrotated case. Re-class/delete of an
 * existing box both work at any zoom/pan.
 */
import { useCallback, useEffect, useState } from 'react'
import CloseIcon from '@mui/icons-material/Close'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import Slider from '@mui/material/Slider'
import Typography from '@mui/material/Typography'
import { NEUTRAL_SLIDERS, type SliderValues } from '@shared/core/adjustments'
import { boxToPixelBounds } from '@shared/core/boxMath'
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
import type { Box as RecognitionBox } from '@shared/domain/recognition'
import { useAppDispatch } from '../../app/hooks'
import { modalClosed, modalOpened } from '../../app/keymap/keymapSlice'
import type { KeyBinding } from '../../app/keymap/types'
import { useKeymap } from '../../app/keymap/useKeymap'
import CropSliders from '../CropDialog/CropSliders'
import { useElementSize, useLoadedImage } from '../CropDialog/hooks'
import ZoomCanvas from '../ZoomViewer/ZoomCanvas'

export interface RecognitionZoomDialogProps {
  open: boolean
  imageUrl: string
  title?: string
  boxes: readonly RecognitionBox[]
  onClose: () => void
  onBoxClick: (box: RecognitionBox) => void
}

const FALLBACK_VIEWPORT = { width: 900, height: 560 }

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
  const { open, imageUrl, title, boxes, onClose, onBoxClick } = props
  const dispatch = useAppDispatch()
  const { ref, size } = useElementSize<HTMLDivElement>()
  const viewport = size ?? FALLBACK_VIEWPORT
  const loaded = useLoadedImage(open ? imageUrl : null)
  const natural = {
    width: loaded.image?.naturalWidth ?? 0,
    height: loaded.image?.naturalHeight ?? 0
  }
  const [view, setView] = useState<View>(() => centred(0, 0, 1))
  const [sliders, setSliders] = useState<SliderValues>(NEUTRAL_SLIDERS)

  useEffect(() => {
    if (!open || natural.width === 0) return
    setView(centred(natural.width, natural.height, 1, viewport))
    setSliders(NEUTRAL_SLIDERS)
    // Reset only when another picture is opened/decoded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, imageUrl, natural.width, natural.height])

  useEffect(() => {
    if (!open) return undefined
    dispatch(modalOpened('zoom'))
    return () => {
      dispatch(modalClosed('zoom'))
    }
  }, [open, dispatch])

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
  useKeymap('zoom', bindings, { enabled: open })

  const showOverlay = sliders.rotation === 0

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
        <Box ref={ref} sx={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
          <ZoomCanvas
            image={loaded.image}
            natural={natural}
            viewport={viewport}
            scale={view.scale}
            pan={view.pan}
            rotation={sliders.rotation}
            adjust={{ bright: sliders.brightness / 255, contrast: sliders.contrast / 100 }}
            onView={(scale, pan) => setView({ scale, pan })}
          />
          {showOverlay &&
            boxes.map((box) => {
              const bounds = boxToPixelBounds(box, natural)
              return (
                <Box
                  key={box.id}
                  data-testid="recognition-zoom-box"
                  onClick={() => onBoxClick(box)}
                  sx={{
                    position: 'absolute',
                    left: view.pan.x + bounds.x1 * view.scale,
                    top: view.pan.y + bounds.y1 * view.scale,
                    width: (bounds.x2 - bounds.x1) * view.scale,
                    height: (bounds.y2 - bounds.y1) * view.scale,
                    border: '2px solid #facc15',
                    cursor: 'pointer'
                  }}
                />
              )
            })}
        </Box>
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
    </Dialog>
  )
}
