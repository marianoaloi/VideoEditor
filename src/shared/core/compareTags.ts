/**
 * Auto-review comparison (spec §4.7): decides whether a file's existing labels agree with a
 * fresh AI prediction closely enough to auto-accept it, or where/why they disagree.
 * Owner (new feature): ui-recognition.
 *
 * Fixes spec §7 bug 7: the original throws indexing into an empty list; here an empty set on
 * either side is simply the `'empty'` case, handled before anything is indexed.
 */
import type { Box, TagDiffKind } from '../domain/recognition';

const GEOMETRY_PRECISION = 10; // round to 0.1, per spec §4.7

function round(n: number): number {
  return Math.round(n * GEOMETRY_PRECISION) / GEOMETRY_PRECISION;
}

function byClassThenPosition(a: Box, b: Box): number {
  return a.classId - b.classId || a.cx - b.cx || a.cy - b.cy;
}

/**
 * `null` means the two sets match closely enough to auto-accept. Otherwise the first kind of
 * disagreement found, in the priority order of spec §4.7's table.
 */
export function compareTags(fileBoxes: readonly Box[] | null, aiBoxes: readonly Box[] | null): TagDiffKind {
  const file = fileBoxes ?? [];
  const ai = aiBoxes ?? [];
  if (file.length === 0 || ai.length === 0) return 'empty';
  if (file.length !== ai.length) return 'count';

  const sortedFile = [...file].sort(byClassThenPosition);
  const sortedAi = [...ai].sort(byClassThenPosition);

  if (sortedFile.some((box, i) => box.classId !== sortedAi[i].classId)) return 'class';

  const geometryDiffers = sortedFile.some((box, i) => {
    const other = sortedAi[i];
    return (
      round(box.cx) !== round(other.cx) ||
      round(box.cy) !== round(other.cy) ||
      round(box.w) !== round(other.w) ||
      round(box.h) !== round(other.h)
    );
  });
  if (geometryDiffers) return 'geometry';

  return null;
}
