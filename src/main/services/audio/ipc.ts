/** Sound Cutter IPC: `audio:spectrogram`, `audio:process` (cut/concat with progress), `audio:cancel`. */
import path from 'node:path'
import { ProcessingMode } from '@shared/domain/job'
import type { MainContext } from '../../ipc/context'
import { AppError } from '../../ipc/errors'
import { handle } from '../../ipc/handle'
import { resolveGuardedPath } from '../../ipc/pathGuard'
import { requireTool } from '../ffmpeg/locate'
import { probeMedia } from '../ffmpeg/probe'
import { runAudioJob } from './audioRunner'
import { generateSpectrogram } from './spectrogram'

export function registerAudioIpc(ctx: MainContext): { dispose(): void } {
  const cacheDir = path.join(ctx.paths.temp, 'spectrograms')
  ctx.allowlist.addRoot(cacheDir)
  const running = new Map<string, AbortController>()

  handle('audio:spectrogram', async (req) => {
    const audioPath = await resolveGuardedPath(ctx, req.path)
    const ffmpeg = requireTool('ffmpeg', ctx.settings.get().ffmpeg)
    const ffprobe = requireTool('ffprobe', ctx.settings.get().ffmpeg)
    const info = await probeMedia(audioPath, { ffprobePath: ffprobe.path })
    const { imagePath } = await generateSpectrogram({
      ffmpegPath: ffmpeg.path,
      inputPath: audioPath,
      cacheDir
    })
    return { imagePath, durationMs: info.durationMs }
  })

  handle('audio:process', async (req) => {
    running.get(req.requestId)?.abort()
    const controller = new AbortController()
    running.set(req.requestId, controller)
    try {
      const audioPath = await resolveGuardedPath(ctx, req.path)
      const ffmpeg = requireTool('ffmpeg', ctx.settings.get().ffmpeg)
      const result = await runAudioJob({
        ffmpegPath: ffmpeg.path,
        inputPath: audioPath,
        ranges: req.times,
        concat: req.posExecution === ProcessingMode.concat,
        minOutputBytes: ctx.settings.get().thresholds.minOutputBytes,
        signal: controller.signal,
        trashExisting: ctx.trashItem,
        onProgress: (progress) => ctx.sendEvent('audio:progress', { requestId: req.requestId, ...progress })
      })
      if (!result.ok) {
        if (result.cancelled) return { requestId: req.requestId, outcome: 'cancelled' as const, outputs: [] }
        throw new AppError('PROCESS_FAILED', result.error)
      }
      return { requestId: req.requestId, outcome: 'done' as const, outputs: result.outputs }
    } finally {
      if (running.get(req.requestId) === controller) running.delete(req.requestId)
    }
  })

  handle('audio:cancel', (req) => {
    running.get(req.requestId)?.abort()
  })

  return {
    dispose: () => {
      for (const controller of running.values()) controller.abort()
      ctx.allowlist.removeRoot(cacheDir)
    }
  }
}
