import { describe, expect, it } from 'vitest';
import type { Box } from '../domain/recognition';
import { compareTags } from './compareTags';

function box(partial: Partial<Box>): Box {
  return { id: 'b', classId: 0, cx: 0.5, cy: 0.5, w: 0.2, h: 0.2, confidence: 1, source: 'file', ...partial };
}

describe('compareTags (spec §4.7)', () => {
  it('is "empty" when either set has no boxes, including both empty or both null', () => {
    expect(compareTags([], [box({})])).toBe('empty');
    expect(compareTags([box({})], [])).toBe('empty');
    expect(compareTags(null, null)).toBe('empty');
  });

  it('is "count" when the box counts differ', () => {
    expect(compareTags([box({}), box({})], [box({})])).toBe('count');
  });

  it('is "class" when the sorted class lists differ', () => {
    const file = [box({ classId: 0 }), box({ classId: 1 })];
    const ai = [box({ classId: 0 }), box({ classId: 2 })];
    expect(compareTags(file, ai)).toBe('class');
  });

  it('is "geometry" when coordinates differ by more than the 0.1 rounding tolerance', () => {
    const file = [box({ cx: 0.5 })];
    const ai = [box({ cx: 0.65 })];
    expect(compareTags(file, ai)).toBe('geometry');
  });

  it('is null (match) when geometry only differs within the 0.1 rounding tolerance', () => {
    const file = [box({ cx: 0.52 })];
    const ai = [box({ cx: 0.54 })];
    expect(compareTags(file, ai)).toBeNull();
  });

  it('matches out-of-order sets by sorting before pairing', () => {
    const file = [box({ classId: 1, cx: 0.8 }), box({ classId: 0, cx: 0.2 })];
    const ai = [box({ classId: 0, cx: 0.2 }), box({ classId: 1, cx: 0.8 })];
    expect(compareTags(file, ai)).toBeNull();
  });

  it('never throws on an empty remaining list (fixes spec §7 bug 7)', () => {
    expect(() => compareTags([], [])).not.toThrow();
    expect(compareTags([], [])).toBe('empty');
  });
});
