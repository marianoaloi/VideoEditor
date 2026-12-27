/** Recognition's open/accept/ignore/restore/tagging/auto-review thunks (spec §4.1, §4.3, §4.4, §4.7). */
import type {
  AcceptRecognitionImageResult,
  Box,
  PaintStroke,
  RecognitionItem,
  RecognitionSplit
} from '@shared/domain/recognition'
import { cloneBoxes } from '@shared/core/boxMath'
import { compareTags } from '@shared/core/compareTags'
import { call, toSerializedError } from '../../app/api'
import { notify } from '../../app/notifications/notify'
import { createAppAsyncThunk } from '../../app/thunk'
import { activeItem, activeItemIndex, currentItem } from './logic'
import {
  activePanelSet,
  autoReviewStarted,
  autoReviewStopped,
  configLoaded,
  folderOpenFailed,
  folderOpened,
  folderOpening,
  itemReplaced,
  manualBoxesSet,
  positionSet,
  tagsReplaced,
  selectRecognition
} from './recognitionSlice'

/** Loads `config.config`, if one can be found without prompting (spec §3.3). */
export const loadRecognitionConfig = createAppAsyncThunk(
  'recognition/loadConfig',
  async (dir: string, { dispatch }) => {
    try {
      const config = await call('recognition:loadConfig', { dir })
      dispatch(configLoaded({ classes: config.classes, onnxModel: config.onnxModel ?? null }))
    } catch {
      // No config.config next to or above this folder: classes stay empty until one is picked
      // through a file dialog (spec §3.3 rule 4), which a later phase wires up.
    }
  }
)

/** Load Config… (spec §3.3 rule 4): the user picked a `config.config` through a file dialog. */
export const loadRecognitionConfigFromFile = createAppAsyncThunk(
  'recognition/loadConfigFromFile',
  async (explicitPath: string, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    if (state.root === null) return
    try {
      const config = await call('recognition:loadConfig', { dir: state.root, explicitPath })
      dispatch(configLoaded({ classes: config.classes, onnxModel: config.onnxModel ?? null }))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not load the config file', {
          detail: toSerializedError(error).message
        })
      )
    }
  }
)

/** An animated GIF becomes N image items; the source is renamed to `.oldmotion` (spec §4.8). */
async function expandGifs(
  sessionId: string,
  items: readonly RecognitionItem[]
): Promise<RecognitionItem[]> {
  const out: RecognitionItem[] = []
  for (const item of items) {
    if (item.kind !== 'gif') {
      out.push(item)
      continue
    }
    try {
      const result = await call('recognition:expandGif', { sessionId, path: item.path })
      out.push(
        ...result.frames.map((framePath, i): RecognitionItem => ({
          id: `${item.id}-${i}`,
          path: framePath,
          status: 'pending',
          deleted: false,
          kind: 'image',
          manualBoxes: null,
          aiBoxes: null,
          version: 0
        }))
      )
    } catch {
      out.push(item) // not really animated (a single-frame .gif): keep it as-is
    }
  }
  return out
}

export const openRecognitionFolder = createAppAsyncThunk(
  'recognition/openFolder',
  async (arg: { dir: string; recursive: boolean }, { dispatch, rejectWithValue }) => {
    dispatch(folderOpening({ recursive: arg.recursive }))
    try {
      const session = await call('recognition:openFolder', arg)
      const items = await expandGifs(session.sessionId, session.items)
      // Before the items show: that loads their labels, and boxes of unknown classes are dropped.
      await dispatch(loadRecognitionConfig(session.root))
      dispatch(folderOpened({ ...session, items }))
      return
    } catch (error: unknown) {
      const serialized = toSerializedError(error)
      dispatch(folderOpenFailed(serialized))
      return rejectWithValue(serialized)
    }
  }
)

export const acceptCurrent = createAppAsyncThunk(
  'recognition/acceptCurrent',
  async (split: RecognitionSplit, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const item = currentItem(state.items, state.position)
    if (state.sessionId === null || item === null) return
    try {
      const result: AcceptRecognitionImageResult = await call('recognition:accept', {
        sessionId: state.sessionId,
        path: item.path,
        boxes: item.manualBoxes ?? [],
        deleted: item.deleted,
        split
      })
      const updated: RecognitionItem = { ...item, path: result.imagePath, status: result.kind }
      dispatch(itemReplaced({ index: state.position, item: updated }))
      dispatch(positionSet(state.position + 1))
      dispatch(activePanelSet(0))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not accept the image', { detail: toSerializedError(error).message })
      )
    }
  }
)

export const ignoreCurrent = createAppAsyncThunk(
  'recognition/ignoreCurrent',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const item = currentItem(state.items, state.position)
    if (state.sessionId === null || item === null) return
    try {
      const result = await call('recognition:ignore', {
        sessionId: state.sessionId,
        path: item.path
      })
      dispatch(
        itemReplaced({
          index: state.position,
          item: { ...item, path: result.imagePath, status: 'ignored' }
        })
      )
      dispatch(positionSet(state.position + 1))
      dispatch(activePanelSet(0))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not ignore the image', { detail: toSerializedError(error).message })
      )
    }
  }
)

/** Prev: un-accept/un-ignore the item just before `position` (spec §4.4; also turns off auto-review). */
export const restorePrevious = createAppAsyncThunk(
  'recognition/restorePrevious',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    if (state.autoReview) dispatch(autoReviewStopped(null))
    if (state.sessionId === null || state.position === 0) return
    const targetIndex = state.position - 1
    const item = state.items[targetIndex]
    if (item === undefined) return
    try {
      const result = await call('recognition:restore', {
        sessionId: state.sessionId,
        path: item.path
      })
      dispatch(
        itemReplaced({
          index: targetIndex,
          item: { ...item, path: result.imagePath, status: 'pending' }
        })
      )
      dispatch(positionSet(targetIndex))
      dispatch(activePanelSet(0))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not undo the last decision', {
          detail: toSerializedError(error).message
        })
      )
    }
  }
)

/** Re-run AI (spec §4.3 key `1`): clears both tag sets, predicts, copies AI boxes into manual. */
export const rerunAi = createAppAsyncThunk(
  'recognition/rerunAi',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const index = activeItemIndex(state.position, state.activePanel)
    const item = activeItem(state.items, state.position, state.activePanel)
    if (state.sessionId === null || item === null) return
    if (state.onnxModel === null) {
      dispatch(notify('warning', 'No AI model is configured for this folder'))
      return
    }
    try {
      const result = await call('recognition:predict', {
        sessionId: state.sessionId,
        taskId: crypto.randomUUID(),
        modelPath: state.onnxModel,
        paths: [item.path]
      })
      const predicted = result.boxesByPath[item.path] ?? []
      dispatch(tagsReplaced({ index, manualBoxes: cloneBoxes(predicted), aiBoxes: predicted }))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not run the AI model', { detail: toSerializedError(error).message })
      )
    }
  }
)

/** Reload from file (spec §4.3 key `2`): re-reads the label sidecar over the manual boxes. */
export const reloadFromFile = createAppAsyncThunk(
  'recognition/reloadFromFile',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const index = activeItemIndex(state.position, state.activePanel)
    const item = activeItem(state.items, state.position, state.activePanel)
    if (state.sessionId === null || item === null) return
    try {
      const boxes = await call('recognition:readLabels', {
        sessionId: state.sessionId,
        path: item.path,
        classCount: state.classes.length
      })
      dispatch(manualBoxesSet({ index, boxes: boxes ?? [] }))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not reload the label file', {
          detail: toSerializedError(error).message
        })
      )
    }
  }
)

/**
 * Auto-loads an item's label sidecar the first time it's shown (spec §4.6's `fillMedia` cache
 * order: cache -> sidecar file -> ... -> empty). `manualBoxes === null` means "never loaded yet"
 * -- not "loaded, zero boxes" (that's `[]`) -- so this only runs once per item, and never
 * overwrites a hand-drawn or already-loaded empty result.
 */
export const ensureBoxesLoaded = createAppAsyncThunk(
  'recognition/ensureBoxesLoaded',
  async (index: number, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const item = state.items[index]
    if (state.sessionId === null || item === undefined || item.manualBoxes !== null) return
    try {
      const boxes = await call('recognition:readLabels', {
        sessionId: state.sessionId,
        path: item.path,
        classCount: state.classes.length
      })
      dispatch(manualBoxesSet({ index, boxes: boxes ?? [] }))
    } catch {
      // Background load: stay silent (no toast per image while browsing); `2` still works by hand.
    }
  }
)

/** Copy the active image's boxes to the previous one (spec §4.3 Ctrl+Shift+D), deep-copied. */
export const copyBoxesToPrev = createAppAsyncThunk(
  'recognition/copyBoxesToPrev',
  (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const fromIndex = activeItemIndex(state.position, state.activePanel)
    const from = state.items[fromIndex]
    if (from === undefined || state.items[fromIndex - 1] === undefined) return
    dispatch(manualBoxesSet({ index: fromIndex - 1, boxes: cloneBoxes(from.manualBoxes ?? []) }))
  }
)

/** Clear all boxes of the active image (spec §4.3 key `4`). */
export const clearActiveBoxes = createAppAsyncThunk(
  'recognition/clearActiveBoxes',
  (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    dispatch(
      manualBoxesSet({ index: activeItemIndex(state.position, state.activePanel), boxes: [] })
    )
  }
)

/** Copy the AI boxes to manual, then accept and advance (spec §4.3 Ctrl+Shift+F). Acts on
 * `position`, like Next, not the active panel: it is a navigation action with a tagging side effect. */
export const copyAiToManualThenNext = createAppAsyncThunk(
  'recognition/copyAiToManualThenNext',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const item = currentItem(state.items, state.position)
    if (item === null) return
    dispatch(
      itemReplaced({
        index: state.position,
        item: { ...item, manualBoxes: cloneBoxes(item.aiBoxes ?? []) }
      })
    )
    await dispatch(acceptCurrent('train'))
  }
)

/** Rotate 90 degrees (spec §4.3/§4.8 key `End`); the response's boxes are already rotated. */
export const rotateActive = createAppAsyncThunk(
  'recognition/rotateActive',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const index = activeItemIndex(state.position, state.activePanel)
    const item = activeItem(state.items, state.position, state.activePanel)
    if (state.sessionId === null || item === null) return
    try {
      const result = await call('recognition:rotate90', {
        sessionId: state.sessionId,
        path: item.path,
        boxes: item.manualBoxes ?? []
      })
      dispatch(
        itemReplaced({
          index,
          item: { ...item, manualBoxes: result.boxes, aiBoxes: null, version: result.version }
        })
      )
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not rotate the image', { detail: toSerializedError(error).message })
      )
    }
  }
)

async function predictOne(
  sessionId: string,
  modelPath: string | null,
  path: string
): Promise<Box[]> {
  if (modelPath === null) return []
  const result = await call('recognition:predict', {
    sessionId,
    taskId: crypto.randomUUID(),
    modelPath,
    paths: [path]
  })
  return result.boxesByPath[path] ?? []
}

/**
 * Auto-review (spec §4.7): walks forward from `position`, auto-accepting images whose file
 * labels already agree with a fresh AI prediction, and stopping at the first one that doesn't.
 * Checked at the top of every iteration, so toggling it off (the UI, or Prev) breaks the loop.
 */
export const runAutoReview = createAppAsyncThunk(
  'recognition/runAutoReview',
  async (_: void, { getState, dispatch }) => {
    dispatch(autoReviewStarted())
    for (;;) {
      const state = selectRecognition(getState())
      if (!state.autoReview) return
      const item = currentItem(state.items, state.position)
      if (state.sessionId === null || item === null) {
        dispatch(autoReviewStopped(null))
        return
      }
      let fileBoxes: Box[] | null
      let aiBoxes: Box[]
      try {
        fileBoxes = await call('recognition:readLabels', {
          sessionId: state.sessionId,
          path: item.path,
          classCount: state.classes.length
        })
        aiBoxes = await predictOne(state.sessionId, state.onnxModel, item.path)
      } catch (error: unknown) {
        dispatch(
          notify('error', 'Auto-review stopped: could not load tags', {
            detail: toSerializedError(error).message
          })
        )
        dispatch(autoReviewStopped(null))
        return
      }
      const diff = compareTags(fileBoxes, aiBoxes)
      dispatch(
        itemReplaced({
          index: state.position,
          item: { ...item, manualBoxes: fileBoxes ?? [], aiBoxes }
        })
      )
      if (diff !== null) {
        dispatch(
          autoReviewStopped({
            kind: diff,
            fileCount: fileBoxes?.length ?? 0,
            aiCount: aiBoxes.length,
            position: state.position
          })
        )
        return
      }
      await dispatch(acceptCurrent('train'))
    }
  }
)

export const stopAutoReview = createAppAsyncThunk(
  'recognition/stopAutoReview',
  (_: void, { dispatch }) => {
    dispatch(autoReviewStopped(null))
  }
)

/** Crop (spec §4.8 `Shift+S`); boxes come back from main already clipped to the new frame. */
export const cropActive = createAppAsyncThunk(
  'recognition/cropActive',
  async (crop: { x: number; y: number; w: number; h: number }, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const index = activeItemIndex(state.position, state.activePanel)
    const item = activeItem(state.items, state.position, state.activePanel)
    if (state.sessionId === null || item === null) return
    try {
      const result = await call('recognition:crop', {
        sessionId: state.sessionId,
        path: item.path,
        crop,
        boxes: item.manualBoxes ?? []
      })
      dispatch(
        itemReplaced({
          index,
          item: { ...item, manualBoxes: result.boxes, aiBoxes: null, version: result.version }
        })
      )
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not crop the image', { detail: toSerializedError(error).message })
      )
    }
  }
)

/**
 * Zoom window "paint white" tool: bakes the drawn strokes into the file (e.g. painting over a
 * toy/animated look-alike so training ignores it). Bumps `version` only -- boxes are untouched,
 * painting never changes their geometry.
 */
export const paintActive = createAppAsyncThunk(
  'recognition/paintActive',
  async (strokes: readonly PaintStroke[], { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const index = activeItemIndex(state.position, state.activePanel)
    const item = activeItem(state.items, state.position, state.activePanel)
    if (state.sessionId === null || item === null || strokes.length === 0) return
    try {
      const result = await call('recognition:paint', {
        sessionId: state.sessionId,
        path: item.path,
        strokes
      })
      dispatch(itemReplaced({ index, item: { ...item, version: result.version } }))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not paint the image', { detail: toSerializedError(error).message })
      )
    }
  }
)

/** File menu "Clean Name" (spec §4.8): renames `-` to `_` across the folder, then rescans. */
export const cleanRecognitionNames = createAppAsyncThunk(
  'recognition/cleanNames',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    if (state.sessionId === null || state.root === null) return
    try {
      await call('recognition:cleanNames', { sessionId: state.sessionId })
      await dispatch(openRecognitionFolder({ dir: state.root, recursive: state.recursive }))
    } catch (error: unknown) {
      dispatch(
        notify('error', 'Could not clean the file names', {
          detail: toSerializedError(error).message
        })
      )
    }
  }
)
