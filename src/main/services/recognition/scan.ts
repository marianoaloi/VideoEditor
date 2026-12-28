/**
 * Image-folder scan for Recognition (spec §4.1): reuses the session scanner's walk with
 * Recognition's own skip list (its own `tmp`/`ignore` output folders, plus the legacy
 * `images`/`labels`) and size floor.
 */
import type { SessionItem } from '@shared/domain/session'
import { JOURNAL_DIR_NAME, scanFolder } from '../session/scan'

/** Accepted images go to `<root>/tmp/<split>/{images,labels}`. */
export const RECOGNITION_OUTPUT_DIR = 'tmp'
export const RECOGNITION_IMAGES_DIR = 'images'
export const RECOGNITION_LABELS_DIR = 'labels'
export const RECOGNITION_IGNORE_DIR = 'ignore'

const MIN_FILE_SIZE_BYTES = 1024 // spec §4.1: files under 1 KB are skipped

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export interface RecognitionScanOptions {
  readonly root: string
  readonly recursive: boolean
  readonly newId: () => string
}

/** Images/GIFs of `root`, sorted by full path (spec §4.1), excluding tiny files and output dirs. */
export async function scanRecognitionFolder(
  options: RecognitionScanOptions
): Promise<SessionItem[]> {
  const result = await scanFolder({
    root: options.root,
    recursive: options.recursive,
    kind: 'image',
    sort: 'name',
    skipAtRoot: [
      RECOGNITION_OUTPUT_DIR,
      RECOGNITION_IMAGES_DIR,
      RECOGNITION_LABELS_DIR,
      RECOGNITION_IGNORE_DIR,
      JOURNAL_DIR_NAME
    ],
    skipEverywhere: [],
    skipDirs: [],
    newId: options.newId
  })
  return result.items
    .filter((item) => item.sizeBytes >= MIN_FILE_SIZE_BYTES)
    .sort((a, b) => collator.compare(a.path, b.path))
}
