/** Recognition state (spec §4.1, §4.2): the opened folder, its items, position and active panel. */
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { RecognitionItem } from '@shared/domain/recognition'
import type { SerializedError } from '../../app/api'
import type { RootState } from '../../app/store'

export type RecognitionStatus = 'idle' | 'opening' | 'ready' | 'error'

export interface RecognitionState {
  sessionId: string | null
  root: string | null
  recursive: boolean
  items: RecognitionItem[]
  /** The index accept/ignore/restore act on; see `logic.ts`'s header comment. */
  position: number
  /** Which visible panel is focused for per-image tagging (wired in a later phase). */
  activePanel: number
  status: RecognitionStatus
  error: SerializedError | null
}

const initialState: RecognitionState = {
  sessionId: null,
  root: null,
  recursive: false,
  items: [],
  position: 0,
  activePanel: 0,
  status: 'idle',
  error: null
}

const recognitionSlice = createSlice({
  name: 'recognition',
  initialState,
  reducers: {
    folderOpening(state, action: PayloadAction<{ recursive: boolean }>) {
      state.status = 'opening'
      state.error = null
      state.recursive = action.payload.recursive
    },
    folderOpened(
      state,
      action: PayloadAction<{ sessionId: string; root: string; items: RecognitionItem[] }>
    ) {
      state.sessionId = action.payload.sessionId
      state.root = action.payload.root
      state.items = action.payload.items
      state.position = 0
      state.activePanel = 0
      state.status = 'ready'
    },
    folderOpenFailed(state, action: PayloadAction<SerializedError>) {
      state.status = 'error'
      state.error = action.payload
    },
    activePanelSet(state, action: PayloadAction<number>) {
      state.activePanel = action.payload
    },
    itemReplaced(state, action: PayloadAction<{ index: number; item: RecognitionItem }>) {
      state.items[action.payload.index] = action.payload.item
    },
    positionSet(state, action: PayloadAction<number>) {
      state.position = Math.max(0, Math.min(action.payload, state.items.length))
    }
  }
})

export const {
  folderOpening,
  folderOpened,
  folderOpenFailed,
  activePanelSet,
  itemReplaced,
  positionSet
} = recognitionSlice.actions

export const selectRecognition = (state: RootState): RecognitionState => state.recognition

export default recognitionSlice.reducer
