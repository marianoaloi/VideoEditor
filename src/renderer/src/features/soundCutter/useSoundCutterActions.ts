import { useMemo, type RefObject } from 'react'
import { AUDIO_EXTENSIONS } from '@shared/core/audioExtensions'
import {
  markRange,
  removeRange,
  replaceRange,
  seekTarget,
  typedPosition,
  type EditorResult,
  type EditorState
} from '@shared/core/rangeEditor'
import { splitRanges } from '@shared/core/splitRanges'
import { fromPercent, toPercent, volumeDown, volumeUp } from '@shared/core/volume'
import { ProcessingMode, type Range } from '@shared/domain/job'
import { call } from '../../app/api'
import { useAppDispatch, useAppStore } from '../../app/hooks'
import { notify } from '../../app/notifications/notify'
import { positionChanged, volumeSet } from '../../app/player/playerSlice'
import { VOLUME_END_KEY_PERCENT } from '../cutter/cutterMath'
import type { AudioPlayerHandle } from './AudioPlayer'
import { editorApplied, modeSet, openSoundFile, processOpened, selectedSet, soundCutterClosed } from './soundCutterSlice'

export interface SoundCutterActions {
  open(path: string): void
  openDialog(): Promise<void>
  togglePlay(): void
  seekTo(ms: number): void
  seekBy(deltaMs: number): void
  seekTyped(valueMs: number | null): void
  setPendingStart(valueMs: number | null): void
  mark(): void
  removeAt(index: number): void
  editAt(index: number, range: Range): void
  split(parts: number): void
  process(mode: ProcessingMode): void
  volumeBy(direction: 1 | -1): void
  volumeEndKey(): void
  close(): void
}

const toEditor = (draft: { ranges: Range[]; pendingStartMs: number | null }): EditorState => ({
  ranges: draft.ranges,
  pendingStartMs: draft.pendingStartMs
})

/** Every Sound Cutter command, reading live state at call time (never a stale render closure). */
export function useSoundCutterActions(playerRef: RefObject<AudioPlayerHandle | null>): SoundCutterActions {
  const dispatch = useAppDispatch()
  const store = useAppStore()

  return useMemo<SoundCutterActions>(() => {
    const state = () => store.getState()
    const duration = () => state().player.durationMs
    const position = () => playerRef.current?.getPositionMs() ?? state().player.positionMs
    const say = (severity: 'info' | 'warning' | 'error', message: string) => dispatch(notify(severity, message))

    const seekTo = (ms: number) => {
      const target = seekTarget(ms, 0, duration())
      playerRef.current?.seekToMs(target)
      dispatch(positionChanged(target))
    }
    const apply = (result: EditorResult): boolean => {
      if (!result.ok) {
        say('warning', result.message)
        return false
      }
      dispatch(editorApplied(result.state))
      return true
    }
    const editor = () => toEditor(state().soundCutter.draft)
    const percent = () => toPercent(state().player.volume)
    const setPercent = (value: number) => dispatch(volumeSet(fromPercent(value)))

    const open = (path: string) => {
      setPercent(toPercent(state().settings.value?.player.volume ?? 0.5))
      void dispatch(openSoundFile(path))
    }

    return {
      open,
      openDialog: async () => {
        try {
          const picked = await call('app:openFilesDialog', {
            title: 'Open Audio',
            multi: false,
            filters: [{ name: 'Audio Files', extensions: [...AUDIO_EXTENSIONS] }]
          })
          const path = picked.paths[0]
          if (!picked.canceled && path !== undefined) open(path)
        } catch (error: unknown) {
          say('error', `Could not open the file dialog: ${String(error)}`)
        }
      },
      togglePlay: () => playerRef.current?.toggle(),
      seekTo,
      seekBy: (deltaMs) => seekTo(seekTarget(position(), deltaMs, duration())),
      seekTyped: (valueMs) => {
        const target = typedPosition(valueMs, duration())
        if (target === null) say('warning', 'That time is outside the file')
        else seekTo(target)
      },
      setPendingStart: (valueMs) => {
        const target = typedPosition(valueMs, duration())
        if (target === null) {
          say('warning', 'That time is outside the file')
          return
        }
        dispatch(editorApplied({ ...editor(), pendingStartMs: target }))
        seekTo(target)
      },
      mark: () => {
        apply(markRange(editor(), position(), duration()))
      },
      removeAt: (index) => {
        const { state: next, seekMs } = removeRange(editor(), index)
        dispatch(editorApplied(next))
        if (seekMs !== null) seekTo(seekMs)
      },
      editAt: (index, range) => {
        apply(replaceRange(editor(), index, range, duration()))
      },
      split: (parts) => {
        const { low, high } = state().soundCutter.draft
        const span = high > low ? { start: low, end: high } : { start: 0, end: duration() }
        const result = splitRanges(span.start, span.end, parts)
        if (!result.ok) {
          say('warning', result.message)
          return
        }
        dispatch(editorApplied({ ranges: result.ranges, pendingStartMs: null }))
        dispatch(selectedSet(null))
      },
      process: (mode) => {
        playerRef.current?.pause()
        if (state().soundCutter.draft.ranges.length === 0) {
          say('warning', 'Add at least one range (X)')
          return
        }
        dispatch(modeSet(mode))
        dispatch(processOpened())
      },
      volumeBy: (direction) => setPercent(direction === 1 ? volumeUp(percent()) : volumeDown(percent())),
      volumeEndKey: () => setPercent(VOLUME_END_KEY_PERCENT),
      close: () => {
        playerRef.current?.pause()
        dispatch(soundCutterClosed())
      }
    }
  }, [dispatch, store, playerRef])
}
