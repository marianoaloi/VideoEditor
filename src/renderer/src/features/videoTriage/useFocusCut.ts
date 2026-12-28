/**
 * "Cut by focus classes" (key L): asks main to sample the current video with a `.maloi` model and
 * loads the resulting groups as the draft ranges. "Quick select by focus" (key K): a faster
 * single-range search of the same model (forward from 0 for the start, backward from the end for
 * the end), added as one range. Applies the result only if the same item is still current;
 * switching item (or unmounting) cancels the running analysis.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, call, onEvent } from '../../app/api'
import { useAppDispatch } from '../../app/hooks'
import { notify, notifyApiError } from '../../app/notifications/notify'
import { updateSettings } from '../settings/settingsSlice'
import { rangeAdded, rangesReplaced } from './videoTriageSlice'

export interface FocusCutItem {
  id: string
  path: string
}

export interface FocusProgressState {
  doneSec: number
  totalSec: number
}

export interface FocusCut {
  running: boolean
  progress: FocusProgressState | null
  /** `L`: runs the analysis (opens the model dialog first when none is remembered). */
  start(): Promise<void>
  /** `K`: runs the quick single-range search (opens the model dialog first when none is remembered). */
  quickFind(): Promise<void>
  cancel(): void
  /** "Choose model (.maloi)…"; resolves with the path or `null` when cancelled. */
  chooseModel(): Promise<string | null>
}

interface Args {
  item: FocusCutItem | null
  durationMs: number
  maloiPath: string | null
}

let counter = 0
const nextRequestId = (): string => `focus-${Date.now().toString(36)}-${(counter += 1)}`

export function useFocusCut({ item, durationMs, maloiPath }: Args): FocusCut {
  const dispatch = useAppDispatch()
  const [progress, setProgress] = useState<FocusProgressState | null>(null)
  const [running, setRunning] = useState(false)
  const runningRef = useRef(false)
  const activeId = useRef<string | null>(null)
  const currentItemId = useRef<string | null>(item?.id ?? null)
  currentItemId.current = item?.id ?? null

  const cancel = useCallback((): void => {
    const requestId = activeId.current
    if (requestId !== null) void call('focus:cancel', { requestId }).catch(() => undefined)
  }, [])

  const itemId = item?.id ?? null
  useEffect(() => cancel, [itemId, cancel])

  const chooseModel = useCallback(async (): Promise<string | null> => {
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
      dispatch(notifyApiError(error, 'Choosing the model'))
      return null
    }
  }, [dispatch])

  const run = useCallback(
    async (target: FocusCutItem, model: string): Promise<void> => {
      const requestId = nextRequestId()
      activeId.current = requestId
      runningRef.current = true
      setRunning(true)
      setProgress({ doneSec: 0, totalSec: Math.ceil(durationMs / 1000) })
      const off = onEvent('focus:progress', (p) => {
        if (p.requestId === requestId) setProgress({ doneSec: p.doneSec, totalSec: p.totalSec })
      })
      try {
        const result = await call('focus:analyse', {
          requestId,
          videoPath: target.path,
          maloiPath: model,
          durationMs
        })
        if (currentItemId.current !== target.id || result.outcome === 'cancelled') return
        if (result.outcome === 'noFocusClasses') {
          dispatch(notify('warning', 'The .maloi file has no "focus" classes'))
        } else if (result.ranges.length === 0) {
          dispatch(notify('info', 'No focus classes found in this video'))
        } else {
          dispatch(rangesReplaced(result.ranges))
          dispatch(notify('success', `${result.ranges.length} focus groups found`))
        }
      } catch (error: unknown) {
        if (error instanceof ApiError && error.code === 'CANCELLED') return
        dispatch(notifyApiError(error, 'Cut by focus classes'))
      } finally {
        off()
        activeId.current = null
        runningRef.current = false
        setRunning(false)
        setProgress(null)
      }
    },
    [dispatch, durationMs]
  )

  const start = useCallback(async (): Promise<void> => {
    if (runningRef.current || item === null) return
    if (durationMs <= 0) {
      dispatch(notify('warning', 'The video duration is not known yet'))
      return
    }
    runningRef.current = true // also blocks a second L (or K) while the dialog is open
    const model = maloiPath ?? (await chooseModel())
    runningRef.current = false
    if (model === null || currentItemId.current !== item.id) return
    await run(item, model)
  }, [item, durationMs, maloiPath, chooseModel, run, dispatch])

  const runQuickFind = useCallback(
    async (target: FocusCutItem, model: string): Promise<void> => {
      const requestId = nextRequestId()
      activeId.current = requestId
      runningRef.current = true
      setRunning(true)
      setProgress({ doneSec: 0, totalSec: Math.ceil(durationMs / 1000) })
      const off = onEvent('focus:progress', (p) => {
        if (p.requestId === requestId) setProgress({ doneSec: p.doneSec, totalSec: p.totalSec })
      })
      try {
        const result = await call('focus:quickFind', {
          requestId,
          videoPath: target.path,
          maloiPath: model,
          durationMs
        })
        if (currentItemId.current !== target.id || result.outcome === 'cancelled') return
        if (result.outcome === 'noFocusClasses') {
          dispatch(notify('warning', 'The .maloi file has no "focus" classes'))
        } else if (result.range === null) {
          dispatch(notify('info', 'No focus class found in this video'))
        } else {
          dispatch(rangeAdded(result.range))
          dispatch(notify('success', 'Focus range selected'))
        }
      } catch (error: unknown) {
        if (error instanceof ApiError && error.code === 'CANCELLED') return
        dispatch(notifyApiError(error, 'Quick select by focus'))
      } finally {
        off()
        activeId.current = null
        runningRef.current = false
        setRunning(false)
        setProgress(null)
      }
    },
    [dispatch, durationMs]
  )

  const quickFind = useCallback(async (): Promise<void> => {
    if (runningRef.current || item === null) return
    if (durationMs <= 0) {
      dispatch(notify('warning', 'The video duration is not known yet'))
      return
    }
    runningRef.current = true // also blocks a second K (or L) while the dialog is open
    const model = maloiPath ?? (await chooseModel())
    runningRef.current = false
    if (model === null || currentItemId.current !== item.id) return
    await runQuickFind(item, model)
  }, [item, durationMs, maloiPath, chooseModel, runQuickFind, dispatch])

  return { running, progress, start, quickFind, cancel, chooseModel }
}
