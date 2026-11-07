/** Recognition's open/accept/ignore/restore thunks (spec §4.1, §4.4). */
import type { AcceptRecognitionImageResult, RecognitionItem } from '@shared/domain/recognition'
import { call, toSerializedError } from '../../app/api'
import { notify } from '../../app/notifications/notify'
import { createAppAsyncThunk } from '../../app/thunk'
import { currentItem } from './logic'
import {
  activePanelSet,
  folderOpenFailed,
  folderOpened,
  folderOpening,
  itemReplaced,
  positionSet,
  selectRecognition
} from './recognitionSlice'

export const openRecognitionFolder = createAppAsyncThunk(
  'recognition/openFolder',
  async (arg: { dir: string; recursive: boolean }, { dispatch, rejectWithValue }) => {
    dispatch(folderOpening({ recursive: arg.recursive }))
    try {
      const session = await call('recognition:openFolder', arg)
      dispatch(folderOpened(session))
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
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
    const item = currentItem(state.items, state.position)
    if (state.sessionId === null || item === null) return
    try {
      const result: AcceptRecognitionImageResult = await call('recognition:accept', {
        sessionId: state.sessionId,
        path: item.path,
        boxes: item.manualBoxes ?? [],
        deleted: item.deleted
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

/** Prev: un-accept/un-ignore the item just before `position` (spec §4.4). */
export const restorePrevious = createAppAsyncThunk(
  'recognition/restorePrevious',
  async (_: void, { getState, dispatch }) => {
    const state = selectRecognition(getState())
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
