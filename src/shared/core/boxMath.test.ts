import { describe, expect, it } from 'vitest';
import type { Box } from '../domain/recognition';
import { clipToCrop, cloneBoxes, iou, rotateQuarterTurn } from './boxMath';

function box(partial: Partial<Box>): Box {
  return { id: 'b', classId: 0, cx: 0.5, cy: 0.5, w: 0.4, h: 0.4, confidence: 1, source: 'user', ...partial };
}

describe('iou', () => {
  it('is 1 for identical boxes and 0 for disjoint boxes', () => {
    const a = box({});
    expect(iou(a, box({}))).toBeCloseTo(1);
    expect(iou(a, box({ cx: 0.1, cy: 0.1, w: 0.1, h: 0.1 }))).toBe(0);
  });

  it('matches the hand-computed ratio for a partial overlap', () => {
    const a = box({ cx: 0.5, cy: 0.5, w: 0.4, h: 0.4 });
    const b = box({ cx: 0.6, cy: 0.5, w: 0.4, h: 0.4 });
    expect(iou(a, b)).toBeCloseTo(0.6);
  });
});

describe('clipToCrop', () => {
  const imageSize = { width: 100, height: 100 };

  it('rescales a box fully inside the crop', () => {
    const result = clipToCrop(box({ cx: 0.5, cy: 0.5, w: 0.4, h: 0.4 }), imageSize, {
      x: 20,
      y: 20,
      w: 60,
      h: 60
    });
    expect(result?.cx).toBeCloseTo(0.5);
    expect(result?.cy).toBeCloseTo(0.5);
    expect(result?.w).toBeCloseTo(0.6667, 3);
    expect(result?.h).toBeCloseTo(0.6667, 3);
  });

  it('clips a box that only partially overlaps the crop', () => {
    const result = clipToCrop(box({ cx: 0.5, cy: 0.5, w: 0.4, h: 0.4 }), imageSize, {
      x: 50,
      y: 50,
      w: 40,
      h: 40
    });
    expect(result?.cx).toBeCloseTo(0.25);
    expect(result?.cy).toBeCloseTo(0.25);
    expect(result?.w).toBeCloseTo(0.5);
    expect(result?.h).toBeCloseTo(0.5);
  });

  it('is null when the box does not overlap the crop at all', () => {
    const result = clipToCrop(box({ cx: 0.5, cy: 0.5, w: 0.4, h: 0.4 }), imageSize, {
      x: 0,
      y: 0,
      w: 10,
      h: 10
    });
    expect(result).toBeNull();
  });
});

describe('rotateQuarterTurn', () => {
  const original = box({ cx: 0.2, cy: 0.3, w: 0.1, h: 0.2 });

  it('rotates ccw, swapping w/h', () => {
    expect(rotateQuarterTurn(original, 'ccw')).toMatchObject({ cx: 0.3, cy: 0.8, w: 0.2, h: 0.1 });
  });

  it('rotates cw, swapping w/h', () => {
    expect(rotateQuarterTurn(original, 'cw')).toMatchObject({ cx: 0.7, cy: 0.2, w: 0.2, h: 0.1 });
  });

  it('returns to the original box after four quarter turns', () => {
    let current = original;
    for (let i = 0; i < 4; i += 1) current = rotateQuarterTurn(current, 'ccw');
    expect(current.cx).toBeCloseTo(original.cx);
    expect(current.cy).toBeCloseTo(original.cy);
    expect(current.w).toBeCloseTo(original.w);
    expect(current.h).toBeCloseTo(original.h);
  });
});

describe('cloneBoxes', () => {
  it('produces independent box objects, not shared references', () => {
    const boxes = [box({ id: 'a' }), box({ id: 'b' })];
    const cloned = cloneBoxes(boxes);
    cloned[0].classId = 7;
    expect(boxes[0].classId).toBe(0);
    expect(cloned).not.toBe(boxes);
    expect(cloned[0]).not.toBe(boxes[0]);
  });
});
