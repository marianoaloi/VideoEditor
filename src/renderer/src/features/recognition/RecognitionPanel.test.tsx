import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Box, RecognitionItem } from '@shared/domain/recognition'
import type { PendingBoxModel } from '../../components/RecognitionCanvas/boxSelection'
import RecognitionPanel from './RecognitionPanel'

// AnnotationStage is Konva-based (needs a real canvas); stub it like RecognitionScreen.test.tsx
// does for the whole panel, keeping just enough to assert what RecognitionPanel renders around it.
vi.mock('../../components/RecognitionCanvas/AnnotationStage', () => ({
  default: () => <div data-testid="annotation-stage-stub" />
}))

// jsdom never resolves an <img> load (see RecognitionScreen.test.tsx); fake a loaded image so the
// panel reaches the branch that renders AnnotationStage and the count bar.
vi.mock('../../components/CropDialog/hooks', () => ({
  useElementSize: () => ({ ref: () => {}, size: { width: 100, height: 100 } }),
  useLoadedImage: () => ({
    image: { naturalWidth: 200, naturalHeight: 100 } as unknown as HTMLImageElement,
    error: false
  })
}))

const pending: PendingBoxModel = { rect: null }

function box(id: string, classId: number): Box {
  return { id, classId, cx: 0.5, cy: 0.5, w: 0.1, h: 0.1, confidence: 1, source: 'user' }
}

function item(manualBoxes: Box[] | null): RecognitionItem {
  return {
    id: 'a',
    path: '/in/a.png',
    status: 'pending',
    deleted: false,
    kind: 'image',
    manualBoxes,
    aiBoxes: null,
    version: 0
  }
}

const classNameById = { 0: 'person', 1: 'car' }

describe('RecognitionPanel class count bar', () => {
  it('shows no count bar when the image has no boxes', () => {
    render(
      <RecognitionPanel
        item={item([])}
        index={0}
        active={false}
        pending={pending}
        hideTags={false}
        classNameById={classNameById}
        onActivate={() => {}}
        onPress={() => {}}
        onMove={() => {}}
        onRelease={() => {}}
        onBoxClick={() => {}}
        onShiftPress={() => {}}
      />
    )
    expect(screen.queryByTestId('recognition-class-count-bar')).toBeNull()
  })

  it('counts boxes per class, alphabetically by class name', () => {
    render(
      <RecognitionPanel
        item={item([box('1', 1), box('2', 0), box('3', 0)])}
        index={0}
        active={false}
        pending={pending}
        hideTags={false}
        classNameById={classNameById}
        onActivate={() => {}}
        onPress={() => {}}
        onMove={() => {}}
        onRelease={() => {}}
        onBoxClick={() => {}}
        onShiftPress={() => {}}
      />
    )
    const bar = screen.getByTestId('recognition-class-count-bar')
    const items = within(bar).getAllByTestId('recognition-class-count-item')
    expect(items.map((el) => el.textContent)).toEqual(['car: 1', 'person: 2'])
  })

  it('still counts boxes when hideTags is on, since the labels on canvas are a separate toggle', () => {
    render(
      <RecognitionPanel
        item={item([box('1', 0)])}
        index={0}
        active={false}
        pending={pending}
        hideTags={true}
        classNameById={classNameById}
        onActivate={() => {}}
        onPress={() => {}}
        onMove={() => {}}
        onRelease={() => {}}
        onBoxClick={() => {}}
        onShiftPress={() => {}}
      />
    )
    expect(screen.getByTestId('recognition-class-count-bar')).toHaveTextContent('person: 1')
  })
})
