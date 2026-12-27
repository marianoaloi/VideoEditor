/** Recognition state (spec §4.1-§4.3, §4.7): the opened folder, its items, position and boxes. */
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Box, ClassEntry, RecognitionItem, TagDiffKind } from '@shared/domain/recognition'
import type { SerializedError } from '../../app/api'
import type { RootState } from '../../app/store'

export type RecognitionStatus = 'idle' | 'opening' | 'ready' | 'error'

/** Why auto-review stopped (spec §4.7's table), and at which position. */
export interface AutoReviewStop {
  kind: Exclude<TagDiffKind, null>
  fileCount: number
  aiCount: number
  position: number
}

export interface RecognitionState {
  sessionId: string | null
  root: string | null
  recursive: boolean
  items: RecognitionItem[]
  /** The index accept/ignore/restore act on; see `logic.ts`'s header comment. */
  position: number
  /** Which visible panel is focused for per-image tagging. */
  activePanel: number
  status: RecognitionStatus
  error: SerializedError | null
  classes: ClassEntry[]
  onnxModel: string | null
  /** "Hide tags" (spec §4.3 key `3`): view-only, never written to disk. */
  hideTags: boolean
  /** "Auto save with file and recognize" (spec §4.7). */
  autoReview: boolean
  autoReviewStop: AutoReviewStop | null
}

const initialState: RecognitionState = {
  sessionId: null,
  root: null,
  recursive: false,
  items: [],
  position: 0,
  activePanel: 0,
  status: 'idle',
  error: null,
  classes: [],
  onnxModel: null,
  hideTags: false,
  autoReview: false,
  autoReviewStop: null
}

function manualBoxesOf(item: RecognitionItem): Box[] {
  return item.manualBoxes ?? []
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
    },
    configLoaded(
      state,
      action: PayloadAction<{ classes: ClassEntry[]; onnxModel: string | null }>
    ) {
      state.classes = action.payload.classes
      state.onnxModel = action.payload.onnxModel
    },
    hideTagsToggled(state) {
      state.hideTags = !state.hideTags
    },
    /** "Recursive" checkbox: takes effect on the next Open Folder / drop (spec §4.1). */
    recursiveToggled(state) {
      state.recursive = !state.recursive
    },
    autoReviewStarted(state) {
      state.autoReview = true
      state.autoReviewStop = null
    },
    /** `null` stop = turned off externally (Prev, spec §4.4) or ran out of images, no banner. */
    autoReviewStopped(state, action: PayloadAction<AutoReviewStop | null>) {
      state.autoReview = false
      state.autoReviewStop = action.payload
    },
    /** Reload from file / clear / copy-to-prev all land here (spec §4.3 keys `2`, `4`, Ctrl+Shift+D). */
    manualBoxesSet(state, action: PayloadAction<{ index: number; boxes: Box[] }>) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      item.manualBoxes = action.payload.boxes
    },
    /** Re-run AI (spec §4.3 key `1`): clears both sets, then fills both from a fresh prediction. */
    tagsReplaced(
      state,
      action: PayloadAction<{ index: number; manualBoxes: Box[]; aiBoxes: Box[] }>
    ) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      item.manualBoxes = action.payload.manualBoxes
      item.aiBoxes = action.payload.aiBoxes
    },
    /** "Add box with class" (spec §4.3): appends a user-drawn box to one item's manual tags. */
    boxAdded(state, action: PayloadAction<{ index: number; box: Box }>) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      item.manualBoxes = [...manualBoxesOf(item), action.payload.box]
    },
    /** "Delete one box" (spec §4.3). */
    boxRemoved(state, action: PayloadAction<{ index: number; boxId: string }>) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      item.manualBoxes = manualBoxesOf(item).filter((box) => box.id !== action.payload.boxId)
    },
    /** A class button with no pending rect removes every box of that class (spec §4.3). */
    classRemoved(state, action: PayloadAction<{ index: number; classId: number }>) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      item.manualBoxes = manualBoxesOf(item).filter((box) => box.classId !== action.payload.classId)
    },
    /** "Re-class box group" (spec §4.3), scoped to the single box the dialog was opened for. */
    boxesReclassed(
      state,
      action: PayloadAction<{ index: number; boxIds: readonly string[]; classId: number }>
    ) {
      const item = state.items[action.payload.index]
      if (item === undefined) return
      const ids = new Set(action.payload.boxIds)
      item.manualBoxes = manualBoxesOf(item).map((box) =>
        ids.has(box.id) ? { ...box, classId: action.payload.classId } : box
      )
    }
  }
})

export const {
  folderOpening,
  folderOpened,
  folderOpenFailed,
  activePanelSet,
  itemReplaced,
  positionSet,
  configLoaded,
  hideTagsToggled,
  recursiveToggled,
  autoReviewStarted,
  autoReviewStopped,
  manualBoxesSet,
  tagsReplaced,
  boxAdded,
  boxRemoved,
  classRemoved,
  boxesReclassed
} = recognitionSlice.actions

export const selectRecognition = (state: RootState): RecognitionState => state.recognition

export default recognitionSlice.reducer
