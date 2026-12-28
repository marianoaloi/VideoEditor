/** Image Triage workspace (image-triage.md): strips, status line, keys, timer, crop and zoom. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import Typography from '@mui/material/Typography'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import type { Rect } from '@shared/domain/geometry'
import { basename, dirname } from '@shared/core/paths'
import { mediaKindOf } from '@shared/core/mediaKind'
import { call, pathForFile } from '../../app/api'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import type { KeyBinding } from '../../app/keymap/types'
import { useKeymap } from '../../app/keymap/useKeymap'
import { useNotify } from '../../app/notifications/notify'
import { currentItem, type TriageItem } from '../../app/triage/triageCore'
import CropDialog from '../../components/CropDialog/CropDialog'
import ConfirmDialog from '../settings/ConfirmDialog'
import { updateSettings } from '../settings/settingsSlice'
import ZoomViewer from '../../components/ZoomViewer/ZoomViewer'
import ControlsBar from './ControlsBar'
import ImageTile from './ImageTile'
import { measureImage } from './imageSize'
import {
  HistoryColumn,
  HistoryGrid,
  HistoryRow,
  MainStrip,
  Root,
  StatusLine,
  TileSlot
} from './ImageTriageScreen.styled'
import {
  applyCropResult,
  cropNext,
  moveOrAdvance,
  openFolderReplacing,
  rotateCurrent,
  sendImages,
  timerTick,
  toggleAutoAdvance,
  uncropCurrent
} from './imageTriageThunks'
import { imageTriageThunks, selectImageTriage, settingsSeeded, timerChanged } from './imageTriageSlice'
import {
  historyItems,
  isAnimatedFormat,
  mainStripItems,
  sendConfirmMessage,
  slideDeltas,
  slideDurationMs,
  statusParts,
  type TileRect
} from './logic'

interface Overlay {
  kind: 'crop' | 'zoom'
  url: string
  width: number
  height: number
  title: string
  /** The item the overlay is showing; a zoom overlay decides for this one, not necessarily `current`. */
  itemId: string
}

function useSeedFromSettings(): void {
  const dispatch = useAppDispatch()
  const cfg = useAppSelector((s) => s.settings.value?.imageTriage)
  useEffect(() => {
    if (cfg === undefined) return
    dispatch(settingsSeeded({ left: cfg.leftDir, right: cfg.rightDir, intervalMs: cfg.autoAdvanceMs }))
  }, [cfg, dispatch])
}

/** `onAutoAdvance` fires synchronously right before each tick, so the caller can mark the
 * strip change that follows (whenever the move IPC resolves) as one to animate. */
function useTimer(onAutoAdvance: () => void): void {
  const dispatch = useAppDispatch()
  const { running, intervalMs } = useAppSelector((s) => selectImageTriage(s).timer)
  useEffect(() => {
    if (!running) return undefined
    const id = window.setInterval(() => {
      onAutoAdvance()
      void dispatch(timerTick())
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [running, intervalMs, dispatch, onAutoAdvance])
}

function History({ title, items }: { title: string; items: ReturnType<typeof historyItems> }) {
  return (
    <HistoryColumn aria-label={`${title} history`}>
      <Typography variant="caption">{title}</Typography>
      <HistoryGrid>
        {items.map((item) => (
          <ImageTile key={item.id} item={item} minHeight={60} />
        ))}
      </HistoryGrid>
    </HistoryColumn>
  )
}

export default function ImageTriageScreen() {
  const dispatch = useAppDispatch()
  const toast = useNotify()
  const s = useAppSelector(selectImageTriage)
  const visible = useAppSelector((st) => st.settings.value?.imageTriage.visibleCount ?? 5)
  const personal = useAppSelector((st) => st.settings.value?.folders.personal ?? null)
  const maloiPath = useAppSelector((st) => st.settings.value?.videoTriage.maloiPath ?? null)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [confirmSend, setConfirmSend] = useState(false)
  useSeedFromSettings()

  const stripRef = useRef<HTMLDivElement | null>(null)
  const tileRefs = useRef(new Map<string, HTMLDivElement>())
  const prevRectsRef = useRef(new Map<string, TileRect>())
  const pendingAutoAdvance = useRef(false)
  const markAutoAdvance = useCallback(() => {
    pendingAutoAdvance.current = true
  }, [])
  useTimer(markAutoAdvance)

  const current = currentItem(s)
  const strip = useMemo(() => mainStripItems(s.items, s.cursor, visible), [s.items, s.cursor, visible])

  // Auto-advance (spec image-triage.md §4.3): slide each tile into its new slot (FLIP) instead
  // of letting it jump, so "the second photo arrives at the first" reads as motion, not a cut.
  useLayoutEffect(() => {
    const animate = pendingAutoAdvance.current
    pendingAutoAdvance.current = false
    const nextRects = new Map<string, TileRect>()
    for (const item of strip) {
      const el = tileRefs.current.get(item.id)
      if (el === undefined) continue
      const rect = el.getBoundingClientRect()
      nextRects.set(item.id, { left: rect.left, width: rect.width })
    }
    const containerRight = stripRef.current?.getBoundingClientRect().right
    if (animate && containerRight !== undefined) {
      const deltas = slideDeltas(strip.map((item) => item.id), prevRectsRef.current, nextRects, containerRight)
      const duration = slideDurationMs(s.timer.intervalMs)
      for (const item of strip) {
        const el = tileRefs.current.get(item.id)
        const dx = deltas.get(item.id)
        if (el === undefined || dx === undefined) continue
        el.style.transition = 'none'
        el.style.transform = `translateX(${dx}px)`
        void el.offsetWidth // force layout so the reset below is a real transition, not a no-op
        el.style.transition = `transform ${duration}ms ease`
        el.style.transform = 'translateX(0)'
      }
    }
    prevRectsRef.current = nextRects
  }, [strip, s.timer.intervalMs])
  const left = useMemo(() => historyItems(s.items, s.cursor, visible, 'left'), [s.items, s.cursor, visible])
  const right = useMemo(() => historyItems(s.items, s.cursor, visible, 'right'), [s.items, s.cursor, visible])
  const status = statusParts(s.items, s.cursor, s.root)

  const openOverlayFor = (kind: Overlay['kind'], item: TriageItem): void => {
    const url = toMediaUrl(item.path, { version: item.version })
    measureImage(url).then(
      (size) => setOverlay({ kind, url, title: item.name, itemId: item.id, ...size }),
      (error: unknown) => toast.apiError(error, item.name)
    )
  }
  const openOverlay = (kind: Overlay['kind']): void => {
    if (current !== null) openOverlayFor(kind, current)
  }
  const copyPersonal = (): void => {
    if (personal === null) toast.info('Set the personal folder in Settings to use P')
    else void dispatch(imageTriageThunks.copyToPersonal())
  }
  const openCurrentFolder = (): void => {
    if (current !== null) void dispatch(openFolderReplacing({ dir: dirname(current.path), recursive: false }))
  }
  const decideFromZoom = (side: 'left' | 'right'): void => {
    const itemId = overlay?.itemId
    setOverlay(null)
    void dispatch(moveOrAdvance(itemId === undefined ? { side } : { side, itemId }))
  }
  /** The same `.maloi` Video Triage remembers (`videoTriage.maloiPath`); asked for once, then kept. */
  const chooseMaloiModel = async (): Promise<string | null> => {
    try {
      const picked = await call('app:openFilesDialog', {
        title: 'Choose the .maloi model',
        multi: false,
        filters: [{ name: 'Maloi model', extensions: ['maloi'] }]
      })
      const file = picked.canceled ? null : (picked.paths[0] ?? null)
      if (file !== null) await dispatch(updateSettings({ videoTriage: { maloiPath: file } }))
      return file
    } catch (error: unknown) {
      toast.apiError(error, 'Choosing the model')
      return null
    }
  }
  /** "Strip by Class" in the crop dialog: detect the hovered/current item's focus-class box. */
  const detectClassBoxFor = (item: TriageItem) => async (): Promise<Rect | null> => {
    const model = maloiPath ?? (await chooseMaloiModel())
    if (model === null) return null
    return call('focus:detectClassBox', { imagePath: item.path, maloiPath: model })
  }
  /**
   * Hovering a tile with a modifier held acts on that tile without a click:
   * Shift (any timer state) stops the auto-advance and zooms it; Ctrl opens it for crop.
   */
  const onHoverModifier = (item: TriageItem, event: MouseEvent): void => {
    if (event.shiftKey) {
      if (s.timer.running) dispatch(timerChanged({ running: false }))
      openOverlayFor('zoom', item)
    } else if (event.ctrlKey) {
      openOverlayFor('crop', item)
    }
  }

  const bindings: KeyBinding[] = [
    { id: 'imageTriage.moveLeft', keys: ['A', 'ArrowLeft'], description: 'Move to the left folder', allowRepeat: true, run: () => void dispatch(moveOrAdvance({ side: 'left' })) },
    { id: 'imageTriage.moveRight', keys: ['F', 'ArrowRight'], description: 'Move to the right folder', allowRepeat: true, run: () => void dispatch(moveOrAdvance({ side: 'right' })) },
    { id: 'imageTriage.skip', keys: ['D'], description: 'Skip (no file operation)', allowRepeat: true, run: () => void dispatch(imageTriageThunks.skipItem()) },
    { id: 'imageTriage.undo', keys: ['ArrowUp', 'B', 'W'], description: 'Undo the latest decision', allowRepeat: true, run: () => void dispatch(imageTriageThunks.undo()) },
    { id: 'imageTriage.rotate', keys: ['End'], description: 'Rotate 90 degrees counter-clockwise (backup first)', run: () => void dispatch(rotateCurrent()) },
    { id: 'imageTriage.crop', keys: ['Ctrl+Shift+S'], description: 'Crop the current image', run: () => openOverlay('crop') },
    { id: 'imageTriage.cropNext', keys: ['Ctrl+Shift+F'], description: 'Move left, then crop the next image with the last crop', run: () => void dispatch(cropNext()) },
    { id: 'imageTriage.uncrop', keys: ['Ctrl+F'], description: 'Restore the original from bkp/', run: () => void dispatch(uncropCurrent()) },
    { id: 'imageTriage.openFolder', keys: ['F6'], description: 'Open the folder of this image', run: openCurrentFolder },
    { id: 'imageTriage.copyPersonal', keys: ['P'], description: 'Copy to the personal folder', run: copyPersonal },
    { id: 'imageTriage.send', keys: ['L'], description: 'Send: clean L, trash R, upload L', enabled: s.sessionId !== null && !confirmSend, run: () => setConfirmSend(true) },
    { id: 'imageTriage.toggleTimer', keys: ['S'], description: 'Start or stop the auto-advance timer', run: () => void dispatch(toggleAutoAdvance()) },
    { id: 'imageTriage.zoom', keys: ['Z'], description: 'Zoom the current image', run: () => openOverlay('zoom') }
  ]
  useKeymap('imageTriage', bindings)

  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file === undefined) return
    const path = pathForFile(file)
    if (path === '') return
    const kind = mediaKindOf(basename(path))
    const dir = kind === 'image' || kind === 'gif' ? dirname(path) : path
    void dispatch(openFolderReplacing({ dir, recursive: false }))
  }

  const empty = s.sessionId !== null && s.items.length === 0
  const done = s.sessionId !== null && s.items.length > 0 && current === null

  return (
    <Root onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <ControlsBar />
      <StatusLine data-testid="status-line" $animated={current !== null && isAnimatedFormat(current.name)}>
        {s.sessionId === null ? 'Open a folder (or drop one here) to start' : `${status.size}${status.size ? '   ' : ''}${status.path}  ${status.counter}`}
      </StatusLine>
      <MainStrip aria-label="Main strip" ref={stripRef}>
        {strip.map((item, index) => (
          <TileSlot
            key={item.id}
            ref={(el: HTMLDivElement | null) => {
              if (el === null) tileRefs.current.delete(item.id)
              else tileRefs.current.set(item.id, el)
            }}
          >
            <ImageTile
              item={item}
              onLeftClick={s.noMove && index > 0 ? undefined : () => void dispatch(moveOrAdvance({ side: 'left', itemId: item.id }))}
              onRightClick={s.noMove && index > 0 ? undefined : () => void dispatch(moveOrAdvance({ side: 'right', itemId: item.id }))}
              onMiddleClick={() => openOverlayFor('zoom', item)}
              onMouseEnter={(e) => onHoverModifier(item, e)}
              minHeight={200}
            />
          </TileSlot>
        ))}
        {s.status === 'opening' && <Typography>Scanning... {s.scan?.matched ?? 0} images</Typography>}
        {empty && <Typography>No images in this folder.</Typography>}
        {done && <Typography>All {s.items.length} images are decided. B steps back.</Typography>}
      </MainStrip>
      <HistoryRow>
        <History title={s.leftName} items={left} />
        <History title={s.rightName} items={right} />
      </HistoryRow>
      <ConfirmDialog
        open={confirmSend}
        title="Send"
        message={sendConfirmMessage(s.items.filter((i) => i.status === 'right').length, s.root, s.rightName, s.leftName)}
        confirmLabel="Send"
        onConfirm={() => {
          setConfirmSend(false)
          void dispatch(sendImages())
        }}
        onCancel={() => setConfirmSend(false)}
      />
      {overlay?.kind === 'crop' && (() => {
        const cropItem = s.items.find((i) => i.id === overlay.itemId) ?? null
        return (
          <CropDialog
            open
            mode="image"
            title={overlay.title}
            image={{ url: overlay.url, width: overlay.width, height: overlay.height }}
            detectBars={cropItem === null ? undefined : () => call('media:detectBlackBars', { path: cropItem.path })}
            detectClassBox={cropItem === null ? undefined : detectClassBoxFor(cropItem)}
            onAccept={(result) => {
              setOverlay(null)
              void dispatch(applyCropResult({ itemId: overlay.itemId, result }))
            }}
            onCancel={() => setOverlay(null)}
          />
        )
      })()}
      {overlay?.kind === 'zoom' && (
        <ZoomViewer
          open
          imageUrl={overlay.url}
          width={overlay.width}
          height={overlay.height}
          title={overlay.title}
          onClose={() => setOverlay(null)}
          initialZoom="fit"
          onDecide={decideFromZoom}
        />
      )}
    </Root>
  )
}
