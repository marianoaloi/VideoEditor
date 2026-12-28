/**
 * YOLO label sidecar `.txt` files (spec §3.4): one `classId cx cy w h` line per box, a lone
 * newline for "reviewed, no objects". Owner (new feature): ui-recognition.
 */
import type { Box } from '../domain/recognition';

const LINE_PATTERN = /^(\d+)\s+([0-9.eE+-]+)\s+([0-9.eE+-]+)\s+([0-9.eE+-]+)\s+([0-9.eE+-]+)$/;

/**
 * Parses a label file's text. Lines whose `classId` is `>= classCount` are skipped (spec §3.4).
 * Any malformed line fails the whole file, returning `null` ("a parse error means no tags").
 */
export function parseYoloLabels(text: string, classCount: number): Box[] | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const boxes: Box[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = LINE_PATTERN.exec(lines[i].trim());
    if (match === null) return null;
    const [, classIdStr, cxStr, cyStr, wStr, hStr] = match;
    const classId = Number(classIdStr);
    const cx = Number(cxStr);
    const cy = Number(cyStr);
    const w = Number(wStr);
    const h = Number(hStr);
    if ([cx, cy, w, h].some((n) => !Number.isFinite(n))) return null;
    if (classId >= classCount) continue;
    boxes.push({ id: `file-${i}`, classId, cx, cy, w, h, confidence: 1, source: 'file' });
  }
  return boxes;
}

/** Serialises boxes back to the sidecar format; an empty list becomes a lone newline. */
export function serializeYoloLabels(boxes: readonly Box[]): string {
  if (boxes.length === 0) return '\n';
  const lines = boxes.map(
    (box) =>
      `${box.classId} ${box.cx.toFixed(6)} ${box.cy.toFixed(6)} ${box.w.toFixed(6)} ${box.h.toFixed(6)}`
  );
  return `${lines.join('\n')}\n`;
}
