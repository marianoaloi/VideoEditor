/**
 * Recognition's navigation keys (spec §5): Next/Prev/Ignore only; the rest of the table
 * (class keys, rerun AI, rotate, crop, zoom, ...) is wired in later phases.
 */
import { useKeymap } from '../../app/keymap/useKeymap'
import type { KeyBinding } from '../../app/keymap/types'

export interface RecognitionKeyActions {
  next(): void
  prev(): void
  ignore(): void
}

export function buildRecognitionBindings(actions: RecognitionKeyActions): KeyBinding[] {
  const bind = (id: string, keys: string[], description: string, run: () => void): KeyBinding => ({
    id: `recognition.${id}`,
    keys,
    description,
    allowRepeat: true,
    run
  })
  return [
    bind(
      'next',
      ['ArrowRight', 'Space', 'F'],
      'Accept the current image and go to the next one',
      actions.next
    ),
    bind('prev', ['ArrowLeft', 'ArrowDown', 'A'], 'Undo the previous decision', actions.prev),
    bind('ignore', ['ArrowUp', 'I', 'Z'], 'Ignore the current image', actions.ignore)
  ]
}

export function useRecognitionKeys(actions: RecognitionKeyActions): void {
  useKeymap('recognition', buildRecognitionBindings(actions))
}
