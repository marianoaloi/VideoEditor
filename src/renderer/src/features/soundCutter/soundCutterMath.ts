/** Pure helpers of the Sound Cutter. Seek keys, the wheel step and volume all come from the Cutter. */
import { isAudioFileName } from '@shared/core/audioExtensions'

export interface AudioDropPlan {
  readonly open: string | null
  readonly ignored: string[]
}

/** The first dropped audio file opens; every other path is reported. */
export function planAudioDrop(paths: readonly string[]): AudioDropPlan {
  const clean = paths.filter((p) => p !== '')
  const first = clean.find((p) => isAudioFileName(p)) ?? null
  return { open: first, ignored: clean.filter((p) => p !== first) }
}
