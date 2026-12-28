import { describe, expect, it } from 'vitest'
import type { ClassEntry } from '@shared/domain/recognition'
import { detectKeyCollisions } from './keyCollisions'

const builtins = ['A', 'F', 'End', '1', '2']

describe('detectKeyCollisions (spec §7 bug 12)', () => {
  it('flags a class key that matches a built-in, case-insensitively', () => {
    const classes: ClassEntry[] = [
      { id: 0, class: 'person', key: 'a' },
      { id: 1, class: 'car', key: 'Q' }
    ]
    expect(detectKeyCollisions(classes, builtins)).toEqual([classes[0]])
  })

  it('is empty when no class has a key, or none collides', () => {
    expect(detectKeyCollisions([{ id: 0, class: 'person' }], builtins)).toEqual([])
    expect(detectKeyCollisions([{ id: 0, class: 'person', key: 'Q' }], builtins)).toEqual([])
  })
})
