import { describe, expect, it } from 'vitest';
import type { Box } from '../domain/recognition';
import { parseYoloLabels, serializeYoloLabels } from './yoloFormat';

describe('parseYoloLabels', () => {
  it('parses one box per line', () => {
    const boxes = parseYoloLabels('0 0.500000 0.500000 0.200000 0.300000\n1 0.100000 0.200000 0.050000 0.050000\n', 2);
    expect(boxes).toEqual([
      { id: 'file-0', classId: 0, cx: 0.5, cy: 0.5, w: 0.2, h: 0.3, confidence: 1, source: 'file' },
      { id: 'file-1', classId: 1, cx: 0.1, cy: 0.2, w: 0.05, h: 0.05, confidence: 1, source: 'file' }
    ]);
  });

  it('treats a lone newline (or empty text) as zero boxes, not an error', () => {
    expect(parseYoloLabels('\n', 2)).toEqual([]);
    expect(parseYoloLabels('', 2)).toEqual([]);
  });

  it('skips lines whose classId is at or above the class count', () => {
    const boxes = parseYoloLabels('5 0.5 0.5 0.2 0.2\n0 0.1 0.1 0.1 0.1\n', 2);
    expect(boxes).toEqual([{ id: 'file-1', classId: 0, cx: 0.1, cy: 0.1, w: 0.1, h: 0.1, confidence: 1, source: 'file' }]);
  });

  it('returns null for a malformed file (parse error means no tags)', () => {
    expect(parseYoloLabels('not a label line\n', 2)).toBeNull();
    expect(parseYoloLabels('0 0.5 0.5\n', 2)).toBeNull();
  });
});

describe('serializeYoloLabels', () => {
  it('writes a lone newline for zero boxes', () => {
    expect(serializeYoloLabels([])).toBe('\n');
  });

  it('writes one line per box in classId cx cy w h order', () => {
    const boxes: Box[] = [
      { id: 'a', classId: 1, cx: 0.5, cy: 0.25, w: 0.1, h: 0.2, confidence: 1, source: 'user' }
    ];
    expect(serializeYoloLabels(boxes)).toBe('1 0.500000 0.250000 0.100000 0.200000\n');
  });

  it('round-trips through parseYoloLabels', () => {
    const boxes: Box[] = [
      { id: 'a', classId: 0, cx: 0.5, cy: 0.5, w: 0.2, h: 0.3, confidence: 1, source: 'user' },
      { id: 'b', classId: 1, cx: 0.1, cy: 0.9, w: 0.05, h: 0.05, confidence: 1, source: 'user' }
    ];
    const parsed = parseYoloLabels(serializeYoloLabels(boxes), 2);
    expect(parsed?.map((b) => [b.classId, b.cx, b.cy, b.w, b.h])).toEqual(
      boxes.map((b) => [b.classId, b.cx, b.cy, b.w, b.h])
    );
  });
});
