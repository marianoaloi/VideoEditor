/**
 * Sound Cutter state: one audio file at a time, its spectrogram, the marked ranges (cut/concat,
 * same `Range`/`ProcessingMode` as the video Cutter) and a direct ffmpeg run (no job queue, no
 * sidecar JSON: `audio:process` runs immediately and reports progress by `requestId`).
 */
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { AudioProcessProgress, AudioProcessResult } from '@shared/domain/audio'
import { ProcessingMode, type Range } from '@shared/domain/job'
import type { EditorState } from '@shared/core/rangeEditor'
import { toMediaUrl } from '@shared/ipc/mediaUrl'
import { call, toSerializedError, type SerializedError } from '../../app/api'
import { createAppAsyncThunk } from '../../app/thunk'

export interface SoundDraft {
  low: number
  high: number
  ranges: Range[]
  pendingStartMs: number | null
  posExecution: ProcessingMode
}

export interface SpectrogramState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  imageUrl: string | null
  error: SerializedError | null
}

export interface SoundProcessState {
  open: boolean
  requestId: string | null
  status: 'idle' | 'running' | 'done' | 'error' | 'cancelled'
  progress: number
  outputs: string[]
  error: SerializedError | null
}

export interface SoundCutterState {
  audioPath: string | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: SerializedError | null
  draft: SoundDraft
  selectedIndex: number | null
  spectrogram: SpectrogramState
  process: SoundProcessState
}

function freshDraft(): SoundDraft {
  return { low: 0, high: 0, ranges: [], pendingStartMs: null, posExecution: ProcessingMode.cut }
}

function freshSpectrogram(): SpectrogramState {
  return { status: 'idle', imageUrl: null, error: null }
}

function freshProcess(): SoundProcessState {
  return { open: false, requestId: null, status: 'idle', progress: 0, outputs: [], error: null }
}

const initialState: SoundCutterState = {
  audioPath: null,
  status: 'idle',
  error: null,
  draft: freshDraft(),
  selectedIndex: null,
  spectrogram: freshSpectrogram(),
  process: freshProcess()
}

/** Renders (or reuses the cache of) the spectrogram for the current file. */
export const loadSpectrogram = createAppAsyncThunk(
  'soundCutter/loadSpectrogram',
  async (path: string, { rejectWithValue }) => {
    try {
      return await call('audio:spectrogram', { path })
    } catch (error: unknown) {
      return rejectWithValue(toSerializedError(error))
    }
  }
)

/** Opens a file: resets the workspace, then renders its spectrogram. */
export const openSoundFile = createAppAsyncThunk(
  'soundCutter/open',
  async (path: string, { dispatch }) => {
    dispatch(fileOpened(path))
    await dispatch(loadSpectrogram(path))
    return path
  }
)

/** `C` / `V` / the Process dialog's Execute: runs ffmpeg now. */
export const processSound = createAppAsyncThunk(
  'soundCutter/process',
  async (_arg: void, { dispatch, getState, rejectWithValue }) => {
    const { audioPath, draft } = getState().soundCutter
    if (audioPath === null) return rejectWithValue({ code: 'CONFLICT', message: 'No file is open' })
    if (draft.ranges.length === 0) {
      return rejectWithValue({ code: 'VALIDATION', message: 'Add at least one range (X)' })
    }
    const requestId = crypto.randomUUID()
    dispatch(processStarted(requestId))
    try {
      return await call('audio:process', {
        requestId,
        path: audioPath,
        times: draft.ranges,
        posExecution: draft.posExecution
      })
    } catch (error: unknown) {
      return rejectWithValue(toSerializedError(error))
    }
  }
)

/** Cancels the running process (if any); `audio:process` then resolves with `cancelled`. */
export const cancelSoundProcess = createAppAsyncThunk(
  'soundCutter/cancelProcess',
  async (_arg: void, { getState }) => {
    const requestId = getState().soundCutter.process.requestId
    if (requestId === null) return null
    await call('audio:cancel', { requestId }).catch(() => undefined)
    return requestId
  }
)

const soundCutterSlice = createSlice({
  name: 'soundCutter',
  initialState,
  reducers: {
    fileOpened(state, action: PayloadAction<string>) {
      return { ...initialState, audioPath: action.payload, status: 'loading' as const }
    },
    editorApplied(state, action: PayloadAction<EditorState>) {
      state.draft.ranges = action.payload.ranges.map((range): Range => [range[0], range[1]])
      state.draft.pendingStartMs = action.payload.pendingStartMs
      if (state.selectedIndex !== null && state.selectedIndex >= state.draft.ranges.length) {
        state.selectedIndex = null
      }
    },
    handlesSet(state, action: PayloadAction<{ low: number; high: number }>) {
      state.draft.low = action.payload.low
      state.draft.high = action.payload.high
    },
    modeSet(state, action: PayloadAction<ProcessingMode>) {
      state.draft.posExecution = action.payload
    },
    selectedSet(state, action: PayloadAction<number | null>) {
      state.selectedIndex = action.payload
    },
    processOpened(state) {
      state.process.open = true
    },
    processClosed(state) {
      state.process = freshProcess()
    },
    processStarted(state, action: PayloadAction<string>) {
      state.process = { ...freshProcess(), open: true, requestId: action.payload, status: 'running' }
    },
    audioProgressReceived(state, action: PayloadAction<AudioProcessProgress>) {
      if (state.process.requestId !== action.payload.requestId) return
      state.process.status = 'running'
      state.process.progress = action.payload.progress
    },
    soundCutterClosed() {
      return { ...initialState }
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadSpectrogram.pending, (state) => {
        state.spectrogram = { status: 'loading', imageUrl: null, error: null }
      })
      .addCase(loadSpectrogram.fulfilled, (state, action) => {
        state.status = 'ready'
        state.spectrogram = { status: 'ready', imageUrl: toMediaUrl(action.payload.imagePath), error: null }
      })
      .addCase(loadSpectrogram.rejected, (state, action) => {
        const error = action.payload ?? { code: 'INTERNAL' as const, message: 'Could not render the spectrogram' }
        state.spectrogram = { status: 'error', imageUrl: null, error }
        state.status = 'error'
        state.error = error
      })
      .addCase(processSound.fulfilled, (state, action: PayloadAction<AudioProcessResult>) => {
        if (state.process.requestId !== action.payload.requestId) return
        state.process.status = action.payload.outcome === 'done' ? 'done' : 'cancelled'
        state.process.outputs = action.payload.outputs
        if (action.payload.outcome === 'done') state.process.progress = 1
      })
      .addCase(processSound.rejected, (state, action) => {
        state.process.status = 'error'
        state.process.error = action.payload ?? { code: 'INTERNAL', message: 'Processing failed' }
      })
  }
})

export const {
  fileOpened,
  editorApplied,
  handlesSet,
  modeSet,
  selectedSet,
  processOpened,
  processClosed,
  processStarted,
  audioProgressReceived,
  soundCutterClosed
} = soundCutterSlice.actions

export default soundCutterSlice.reducer
