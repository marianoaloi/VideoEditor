/** Batched inference with progress + cancel (spec §4.5), mirrors `media/tasks.ts`'s shape. */
import type { Box } from '@shared/domain/recognition'
import { AppError, toIpcError } from '../../../ipc/errors'
import type { InferenceEngine } from './engine'
import { predictImage } from './predict'

const BATCH_CONCURRENCY = 2
const PROGRESS_INTERVAL_MS = 100

export interface PredictProgress {
  readonly taskId: string
  readonly done: number
  readonly total: number
  readonly path: string
  readonly error?: ReturnType<typeof toIpcError>
}

export interface PredictBatchResult {
  readonly taskId: string
  readonly boxesByPath: Record<string, Box[]>
  readonly done: number
  readonly failed: number
  readonly cancelled: boolean
}

export interface RecognitionInferenceTasks {
  predict(
    taskId: string,
    paths: readonly string[],
    engine: InferenceEngine
  ): Promise<PredictBatchResult>
  cancel(taskId: string): void
}

export interface RecognitionInferenceTasksDeps {
  readonly emit: (progress: PredictProgress) => void
  /** Defaults to the real `predictImage`; tests inject a stub to avoid a real ONNX model. */
  readonly predictImage?: (engine: InferenceEngine, path: string) => Promise<Box[]>
  readonly now?: () => number
}

export function createRecognitionInferenceTasks(
  deps: RecognitionInferenceTasksDeps
): RecognitionInferenceTasks {
  const emit = deps.emit
  const runPredict = deps.predictImage ?? predictImage
  const now = deps.now ?? Date.now
  const running = new Map<string, AbortController>()

  const predict: RecognitionInferenceTasks['predict'] = async (taskId, paths, engine) => {
    if (running.has(taskId)) throw new AppError('CONFLICT', `Task ${taskId} is already running`)
    const controller = new AbortController()
    running.set(taskId, controller)
    const boxesByPath: Record<string, Box[]> = {}
    const state = { done: 0, failed: 0, processed: 0, lastEmit: 0, next: 0 }
    const report = (path: string, error?: unknown): void => {
      state.processed += 1
      const last = state.processed === paths.length
      if (!last && error === undefined && now() - state.lastEmit < PROGRESS_INTERVAL_MS) return
      state.lastEmit = now()
      emit({
        taskId,
        done: state.processed,
        total: paths.length,
        path,
        ...(error === undefined ? {} : { error: toIpcError(error) })
      })
    }
    const worker = async (): Promise<void> => {
      for (let i = state.next++; i < paths.length; i = state.next++) {
        if (controller.signal.aborted) return
        const path = paths[i] as string
        try {
          boxesByPath[path] = await runPredict(engine, path)
          state.done += 1
          report(path)
        } catch (error: unknown) {
          if (controller.signal.aborted) return
          state.failed += 1
          report(path, error)
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: BATCH_CONCURRENCY }, worker))
      return {
        taskId,
        boxesByPath,
        done: state.done,
        failed: state.failed,
        cancelled: controller.signal.aborted
      }
    } finally {
      running.delete(taskId)
    }
  }

  return { predict, cancel: (taskId) => running.get(taskId)?.abort() }
}
