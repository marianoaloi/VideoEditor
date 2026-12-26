/**
 * Recognition's key table (spec §5), plus one dynamic binding per configured class.
 *
 * Not ported: `Ctrl+Shift+A`/`Ctrl+Shift+Q` ("accept and close"/"...and clone"). Those close the
 * legacy app's single-image embedded window; this port has no such window to close (every
 * workspace is a persistent tab), so there is nothing for them to do here.
 *
 * Also not ported (spec §4.1/§4.10, the embedding/CLI contract): `-f`/`-c`/`-r`/`--log` CLI args,
 * the embedded single-image/list-input startup modes, and `finishedFFSignal`/`byChoiceSignal`.
 * All three exist so `myvideos`/`choicevideos` could launch or embed the standalone Recognition
 * script as a separate Qt process/widget. This port has no sibling apps to launch it, no other
 * process to embed it into, and no workspace (video triage, cutter, ...) supports a CLI-opened
 * file either -- adding one only for Recognition would be new, speculative, unused surface area,
 * not a port of existing behaviour. `Esc`-closes-the-window is the same embedded-mode-only case
 * as `Ctrl+Shift+A`/`Q` above.
 */
import type { ClassEntry } from '@shared/domain/recognition'
import { useKeymap } from '../../app/keymap/useKeymap'
import type { KeyBinding } from '../../app/keymap/types'

export interface RecognitionKeyActions {
  next(): void
  nextTest(): void
  nextValidation(): void
  prev(): void
  ignore(): void
  rerunAi(): void
  reloadFromFile(): void
  toggleHideTags(): void
  clearBoxes(): void
  rotate(): void
  copyToNext(): void
  copyToPrev(): void
  copyAiToManualThenNext(): void
  openZoom(): void
  openCrop(): void
  onClassKey(classId: number): void
}

/** The fixed (non-class) chords, for `keyCollisions.ts` to check configured class keys against. */
export const BUILTIN_RECOGNITION_KEYS: readonly string[] = [
  'ArrowRight',
  'Space',
  'F',
  'ArrowLeft',
  'ArrowDown',
  'A',
  'ArrowUp',
  'I',
  'Z',
  '1',
  '2',
  '3',
  '4',
  'End',
  'Ctrl+D',
  'Ctrl+Shift+D',
  'Ctrl+F',
  'Shift+F',
  'Ctrl+Shift+F',
  'Ctrl+S',
  'Ctrl+Shift+S',
  'Shift+S'
]

export function buildRecognitionBindings(
  actions: RecognitionKeyActions,
  classes: readonly ClassEntry[]
): KeyBinding[] {
  const bind = (id: string, keys: string[], description: string, run: () => void): KeyBinding => ({
    id: `recognition.${id}`,
    keys,
    description,
    allowRepeat: true,
    run
  })
  const fixed: KeyBinding[] = [
    bind(
      'next',
      ['ArrowRight', 'Space', 'F'],
      'Accept the current image into the train split and go to the next one',
      actions.next
    ),
    bind(
      'nextTest',
      ['Ctrl+F'],
      'Accept the current image into the test split and go to the next one',
      actions.nextTest
    ),
    bind(
      'nextValidation',
      ['Shift+F'],
      'Accept the current image into the validation split and go to the next one',
      actions.nextValidation
    ),
    bind('prev', ['ArrowLeft', 'ArrowDown', 'A'], 'Undo the previous decision', actions.prev),
    bind('ignore', ['ArrowUp', 'I', 'Z'], 'Ignore the current image', actions.ignore),
    bind('rerunAi', ['1'], 'Re-run the AI on the active image', actions.rerunAi),
    bind('reloadFromFile', ['2'], 'Reload the tags from the label file', actions.reloadFromFile),
    bind('hideTags', ['3'], 'Hide / show the boxes', actions.toggleHideTags),
    bind('clearBoxes', ['4'], 'Clear all boxes of the active image', actions.clearBoxes),
    bind('rotate', ['End'], 'Rotate the active image 90 degrees', actions.rotate),
    bind('copyNext', ['Ctrl+D'], 'Copy the boxes to the next image', actions.copyToNext),
    bind('copyPrev', ['Ctrl+Shift+D'], 'Copy the boxes to the previous image', actions.copyToPrev),
    bind(
      'copyAiThenNext',
      ['Ctrl+Shift+F'],
      'Copy the AI boxes to manual, then accept and go to the next image',
      actions.copyAiToManualThenNext
    ),
    bind('zoom', ['Ctrl+S', 'Ctrl+Shift+S'], 'Open the zoom window', actions.openZoom),
    bind('crop', ['Shift+S'], 'Crop the active image', actions.openCrop)
  ]
  const classBindings: KeyBinding[] = classes
    .filter((entry): entry is ClassEntry & { key: string } => entry.key !== undefined)
    .map((entry) => ({
      id: `recognition.class.${entry.id}`,
      keys: [entry.key],
      description: `${entry.class}: add with the pending box, or remove the class`,
      run: () => actions.onClassKey(entry.id)
    }))
  return [...fixed, ...classBindings]
}

export function useRecognitionKeys(
  actions: RecognitionKeyActions,
  classes: readonly ClassEntry[]
): void {
  useKeymap('recognition', buildRecognitionBindings(actions, classes))
}
