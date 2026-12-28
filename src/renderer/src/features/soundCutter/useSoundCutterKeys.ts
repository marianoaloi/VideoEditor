import { SEEK_KEYS, seekDeltaMs } from '@shared/core/seekStep'
import { ProcessingMode } from '@shared/domain/job'
import { useKeymap } from '../../app/keymap/useKeymap'
import type { KeyBinding } from '../../app/keymap/types'
import type { SoundCutterActions } from './useSoundCutterActions'

interface SoundCutterKeyHandlers {
  actions: SoundCutterActions
  requestClose: () => void
  /** The scope is live while this is true (a file is open and no dialog is open). */
  enabled: boolean
}

/** The same 20 seek shortcuts as Video Triage: nominal seconds x the triggering event's modifier factor. */
function seekBindings(actions: SoundCutterActions): KeyBinding[] {
  return SEEK_KEYS.map((key) => ({
    id: `soundCutter.${key.id.replace('videoTriage.', '')}`,
    keys: key.keys,
    description: key.description,
    allowRepeat: true,
    run: (event) => actions.seekBy(seekDeltaMs(key.nominalSec, event, key.direction))
  }))
}

/** The `soundCutter` keymap scope: Video Triage's seek conventions, plus mark/volume/process. */
export function useSoundCutterKeys({ actions, requestClose, enabled }: SoundCutterKeyHandlers): void {
  const bindings: KeyBinding[] = [
    ...seekBindings(actions),
    { id: 'soundCutter.play', keys: ['S'], description: 'Play / pause', run: actions.togglePlay },
    { id: 'soundCutter.mark', keys: ['X'], description: 'Mark range start / end', run: actions.mark },
    {
      id: 'soundCutter.volumeDown',
      keys: ['ArrowLeft'],
      description: 'Volume down',
      allowRepeat: true,
      run: () => actions.volumeBy(-1)
    },
    {
      id: 'soundCutter.volumeUp',
      keys: ['ArrowRight'],
      description: 'Volume up',
      allowRepeat: true,
      run: () => actions.volumeBy(1)
    },
    { id: 'soundCutter.volumeTen', keys: ['End'], description: 'Volume 10%', run: actions.volumeEndKey },
    {
      id: 'soundCutter.cut',
      keys: ['C'],
      description: 'Process as cut',
      run: () => actions.process(ProcessingMode.cut)
    },
    {
      id: 'soundCutter.concat',
      keys: ['V'],
      description: 'Process as concat',
      run: () => actions.process(ProcessingMode.concat)
    },
    { id: 'soundCutter.open', keys: ['Ctrl+O'], description: 'Open an audio file', run: () => void actions.openDialog() },
    { id: 'soundCutter.close', keys: ['Escape'], description: 'Close the Sound Cutter', run: requestClose }
  ]
  useKeymap('soundCutter', bindings, { enabled })
}
