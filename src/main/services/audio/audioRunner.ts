/**
 * Runs a Sound Cutter job (built by `buildAudioSteps`): every step writes a `.part<ext>` file;
 * only a fully successful run promotes the deliverable(s) to their final names (never replacing
 * an existing file, same rule as the video runner). Simpler than `ffmpeg/runner.ts` on purpose:
 * one deterministic attempt, no encoder ladder, no GPU fallback.
 */
import path from 'node:path'
import { buildAudioSteps, type AudioFfmpegStep } from '@shared/core/audioArgs'
import type { Range } from '@shared/domain/job'
import { promotePart } from '../ffmpeg/runnerOutputs'
import { overallProgress, stepFraction } from '../ffmpeg/runnerProgress'
import { createProcessExecutor, judgeStep, removeQuietly } from '../ffmpeg/runnerSteps'

export interface AudioRunnerProgress {
  readonly progress: number
  readonly stepIndex: number
  readonly stepCount: number
}

export interface AudioJobRequest {
  readonly ffmpegPath: string
  readonly inputPath: string
  readonly ranges: readonly Range[]
  readonly concat: boolean
  readonly minOutputBytes: number
  readonly signal?: AbortSignal
  readonly onProgress?: (progress: AudioRunnerProgress) => void
  /** Sends an already existing output to the trash before the new one takes its name. */
  readonly trashExisting?: (filePath: string) => Promise<void>
}

export type AudioJobResult =
  | { readonly ok: true; readonly outputs: string[] }
  | { readonly ok: false; readonly cancelled: boolean; readonly error: string }

/** `song.0.mp3` -> `song.0.part.mp3` (preserves the extension, unlike the video runner's `.mp4` rule). */
function partPath(finalPath: string): string {
  const ext = path.extname(finalPath)
  return ext === '' ? `${finalPath}.part` : `${finalPath.slice(0, -ext.length)}.part${ext}`
}

function toPartSteps(steps: readonly AudioFfmpegStep[]): AudioFfmpegStep[] {
  const names = new Map(steps.map((s) => [s.output, partPath(s.output)] as const))
  return steps.map((s) => ({
    ...s,
    argv: s.argv.map((token) => names.get(token) ?? token),
    output: partPath(s.output)
  }))
}

function cancelled(created: readonly string[]): Promise<AudioJobResult> {
  return Promise.all(created.map(removeQuietly)).then(() => ({
    ok: false,
    cancelled: true,
    error: 'Cancelled'
  }))
}

export async function runAudioJob(request: AudioJobRequest): Promise<AudioJobResult> {
  let steps: AudioFfmpegStep[]
  try {
    steps = buildAudioSteps({ inputPath: request.inputPath, ranges: request.ranges, concat: request.concat })
  } catch (error) {
    return { ok: false, cancelled: false, error: error instanceof Error ? error.message : String(error) }
  }
  const executor = createProcessExecutor(request.ffmpegPath)
  const parts = toPartSteps(steps)
  const created: string[] = []
  // A function call, not a bare expression: narrowing an inline `signal?.aborted === true` check
  // would otherwise "stick" past the `await` below and make the second check always false.
  const isAborted = (): boolean => request.signal?.aborted === true

  for (const [index, step] of parts.entries()) {
    if (isAborted()) return cancelled(created)
    await removeQuietly(step.output)
    created.push(step.output)
    const original = steps[index]
    const exit = await executor({
      argv: step.argv,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
      onProgress: (sample) => {
        const fraction = stepFraction(sample.outTimeMs, original?.expectedMs ?? null) ?? 0
        const done = fraction >= 1 ? index + 1 : index
        request.onProgress?.({
          progress: overallProgress(done, parts.length, fraction >= 1 ? 0 : fraction),
          stepIndex: index,
          stepCount: parts.length
        })
      },
      onStderrLine: () => undefined
    })
    if (exit.status === 'cancelled' || isAborted()) {
      return cancelled(created)
    }
    const verdict = await judgeStep(exit, step.output, request.minOutputBytes)
    if (!verdict.ok) {
      await Promise.all(created.map(removeQuietly))
      return { ok: false, cancelled: false, error: verdict.reason }
    }
  }

  const concatIndex = steps.findIndex((s) => s.kind === 'concat')
  const deliverableIndexes = concatIndex >= 0 ? [concatIndex] : steps.map((_, i) => i)
  const promoteOptions = {
    log: () => undefined,
    ...(request.trashExisting === undefined ? {} : { trashExisting: request.trashExisting })
  }
  const outputs: string[] = []
  for (const index of deliverableIndexes) {
    const part = parts[index]
    const final = steps[index]
    if (part === undefined || final === undefined) continue
    outputs.push(await promotePart(part.output, final.output, promoteOptions))
  }
  if (concatIndex >= 0) {
    const temp = parts.filter((_, index) => index !== concatIndex)
    await Promise.all(temp.map((p) => removeQuietly(p.output)))
  }
  return { ok: true, outputs }
}
