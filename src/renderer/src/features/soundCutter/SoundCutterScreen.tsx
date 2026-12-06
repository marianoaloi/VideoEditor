import { useCallback, useEffect, useRef, type DragEvent, type PointerEvent, type WheelEvent } from 'react'
import Box from '@mui/material/Box'
import { pendingLengthMs } from '@shared/core/rangeEditor'
import { seekDeltaMs, wheelNotches, type WheelAccumulator } from '@shared/core/seekStep'
import { toPercent } from '@shared/core/volume'
import type { Range } from '@shared/domain/job'
import { pathForFile } from '../../app/api'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { fetchMediaInfo } from '../../app/mediaInfo/mediaInfoSlice'
import { notify } from '../../app/notifications/notify'
import { durationChanged, fileOpened as playerFileOpened, playingChanged, positionChanged } from '../../app/player/playerSlice'
import { RangeSlider } from '../../components/RangeSlider/RangeSlider'
import { TimeRanges } from '../../components/TimeRanges/TimeRanges'
import { scrubMs } from '../cutter/cutterMath'
import { RangeFields } from '../cutter/RangeFields'
import { AudioPlayer, type AudioPlayerHandle } from './AudioPlayer'
import { SoundProcessDialog } from './ProcessDialog'
import {
  ControlsRow,
  EmptyState,
  RangesSection,
  Screen,
  VolumeLabel,
  Workspace
} from './SoundCutterScreen.styled'
import { SoundCutterToolbar } from './SoundCutterToolbar'
import { planAudioDrop } from './soundCutterMath'
import { handlesSet, modeSet, selectedSet } from './soundCutterSlice'
import Spectrogram from './Spectrogram'
import { useSoundCutterActions } from './useSoundCutterActions'
import { useSoundCutterKeys } from './useSoundCutterKeys'

/** Sound Cutter workspace: spectrogram + player, range editor, cut/concat and "process now". */
export default function SoundCutterScreen() {
  const dispatch = useAppDispatch()
  const playerRef = useRef<AudioPlayerHandle | null>(null)
  const spectrogramRef = useRef<HTMLDivElement>(null)
  const scrubbing = useRef(false)
  const wheelAcc = useRef<WheelAccumulator>({ remainder: 0 })

  const sc = useAppSelector((s) => s.soundCutter)
  const player = useAppSelector((s) => s.player)
  const settings = useAppSelector((s) => s.settings.value)
  const { audioPath, draft, spectrogram, selectedIndex, process } = sc
  const actions = useSoundCutterActions(playerRef)

  const requestClose = useCallback(() => actions.close(), [actions])
  const keysEnabled = audioPath !== null && !process.open
  useSoundCutterKeys({ actions, requestClose, enabled: keysEnabled })

  // A new file (opened here or by a drop): reset the player and probe it.
  useEffect(() => {
    if (audioPath === null) return
    dispatch(playerFileOpened({ path: audioPath }))
    void dispatch(fetchMediaInfo(audioPath))
  }, [audioPath, dispatch])

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    const paths = Array.from(event.dataTransfer.files).map((file) => pathForFile(file))
    const plan = planAudioDrop(paths)
    if (plan.open === null) {
      dispatch(notify('warning', 'Drop an audio file to open it'))
      return
    }
    actions.open(plan.open)
  }

  const duration = player.durationMs
  const editor = { ranges: draft.ranges, pendingStartMs: draft.pendingStartMs }
  const volumePercent = toPercent(player.volume)

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    const box = spectrogramRef.current?.getBoundingClientRect()
    if (!scrubbing.current || box === undefined) return
    const target = scrubMs(event.clientX - box.left, box.width, duration)
    if (target !== null) actions.seekTo(target)
  }

  // Video Triage's wheel convention: one notch per 100 `deltaY` units, 1 s nominal x the event's modifiers.
  const onWheel = (event: WheelEvent<HTMLElement>): void => {
    const result = wheelNotches(wheelAcc.current, -event.deltaY)
    wheelAcc.current = result.acc
    if (result.notches === 0) return
    const dir = result.notches > 0 ? 1 : -1
    for (let i = 0; i < Math.abs(result.notches); i += 1) actions.seekBy(seekDeltaMs(1, event, dir))
  }

  return (
    <Screen onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      <SoundCutterToolbar actions={actions} onClose={requestClose} />
      {audioPath === null ? (
        <EmptyState color="text.secondary">Open an audio file (Ctrl+O) or drop one here.</EmptyState>
      ) : (
        <Workspace>
          <Spectrogram
            status={spectrogram.status}
            imageUrl={spectrogram.imageUrl}
            error={spectrogram.error?.message ?? null}
            scrubRef={spectrogramRef}
            onPointerDown={(event) => {
              scrubbing.current = event.button === 0
            }}
            onPointerMove={scrub}
            onPointerUp={() => {
              scrubbing.current = false
            }}
            onWheel={onWheel}
          />
          <AudioPlayer
            ref={playerRef}
            path={audioPath}
            volume={player.volume}
            muted={player.muted}
            onPosition={(ms) => dispatch(positionChanged(ms))}
            onDuration={(ms) => dispatch(durationChanged(ms))}
            onPlayingChange={(playing) => dispatch(playingChanged(playing))}
            onError={(message) => dispatch(notify('error', message))}
          />
          <Box onWheel={onWheel}>
            <RangeSlider
              durationMs={duration}
              lowMs={draft.low}
              highMs={draft.high}
              positionMs={player.positionMs}
              ranges={draft.ranges}
              onChange={({ lowMs, highMs }) => dispatch(handlesSet({ low: lowMs, high: highMs }))}
              onSeek={actions.seekTo}
            />
          </Box>
          <ControlsRow>
            <RangeFields
              positionMs={player.positionMs}
              pendingStartMs={draft.pendingStartMs}
              pendingLengthMs={pendingLengthMs(editor, player.positionMs)}
              onSeekTyped={actions.seekTyped}
              onPendingStartTyped={actions.setPendingStart}
              onMark={actions.mark}
            />
            <VolumeLabel
              variant="body2"
              aria-label="Volume"
              title="Volume (arrow keys)"
              onWheel={(event) => {
                event.preventDefault()
                actions.volumeBy(event.deltaY < 0 ? 1 : -1)
              }}
            >
              {volumePercent}%
            </VolumeLabel>
          </ControlsRow>
          <RangesSection>
            <TimeRanges
              ranges={draft.ranges as Range[]}
              durationMs={duration}
              mode={draft.posExecution}
              selectedIndex={selectedIndex}
              onSelect={(index) => dispatch(selectedSet(index))}
              onSeek={actions.seekTo}
              onRemove={actions.removeAt}
              onChange={actions.editAt}
              onModeChange={(mode) => dispatch(modeSet(mode))}
              onSplit={actions.split}
              thresholds={settings?.thresholds.selection ?? { greenBelowMs: 600000, yellowBelowMs: 1680000 }}
            />
          </RangesSection>
        </Workspace>
      )}
      <SoundProcessDialog />
    </Screen>
  )
}
