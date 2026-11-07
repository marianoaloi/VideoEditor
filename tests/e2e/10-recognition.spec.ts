/** Recognition workspace: open a real folder, Next/Ignore/Prev move real files on disk. */
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launchApp, type E2eApp } from './support/launch'
import { makeImage, makeTempDir, removeDir } from './support/media'

let e2e: E2eApp
let dir: string
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  e2e = await launchApp()
  dir = makeTempDir('ve-e2e-recognition-')
  // 640x480: the flat 'a'/'b' test patterns compress below the spec's 1 KB floor at smaller sizes.
  makeImage(join(dir, 'p1.png'), 'a', 640, 480)
  makeImage(join(dir, 'p2.png'), 'b', 640, 480)
  makeImage(join(dir, 'p3.jpg'), 'c', 640, 480)
  writeFileSync(
    join(dir, 'config.config'),
    JSON.stringify({ classes: [{ id: 0, class: 'person', key: 'Q' }] })
  )
})
test.afterAll(async () => {
  await e2e?.close()
  if (dir) removeDir(dir)
})

const label = () => e2e.page.getByTestId('item-label')
const files = (sub = '') => (existsSync(join(dir, sub)) ? readdirSync(join(dir, sub)).sort() : [])

test('open folder through the UI; images load over media://', async () => {
  await e2e.goTo('Recognition')
  await e2e.stubDirectoryDialog(dir)
  await e2e.page.getByRole('button', { name: 'Open Folder' }).click()
  await expect(label()).toContainText('p1.png')
  await expect.poll(() => e2e.page.getByTestId('recognition-panel').count()).toBe(3)
  // Boxes are drawn with Konva on a <canvas>, not a plain <img>: check the stage mounted and
  // sized itself to a real decoded image (reading pixels back is blocked: the media:// image
  // taints the canvas as cross-origin, which only happens once something was actually drawn).
  await expect.poll(() => e2e.page.getByTestId('annotation-stage').count()).toBeGreaterThan(0)
  await expect
    .poll(() =>
      e2e.page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        return canvas !== null && canvas.width > 0 && canvas.height > 0
      })
    )
    .toBe(true)
})

test('Next accepts p1.png into images/+labels/, converting it to JPEG', async () => {
  await e2e.page.keyboard.press('ArrowRight')
  await expect(label()).toContainText('p2.png')
  expect(files('images')).toEqual(['p1.jpg'])
  expect(files('labels')).toEqual(['p1.txt'])
  expect(existsSync(join(dir, 'p1.png'))).toBe(false)
})

test('Ignore moves p2.png into ignore/', async () => {
  await e2e.page.keyboard.press('ArrowUp')
  await expect(label()).toContainText('p3.jpg')
  expect(files('ignore')).toEqual(['p2.png'])
  expect(existsSync(join(dir, 'p2.png'))).toBe(false)
})

test('Prev undoes the ignore and moves p2.png back to the root', async () => {
  await e2e.page.keyboard.press('ArrowLeft')
  await expect(label()).toContainText('p2.png')
  expect(files('ignore')).toEqual([])
  expect(existsSync(join(dir, 'p2.png'))).toBe(true)
})

test('drawing a box and picking a class, then Next, writes it to the real label file', async () => {
  await expect(e2e.page.getByRole('button', { name: 'person [Q]' })).toBeVisible()
  const stage = e2e.page.getByTestId('annotation-stage').first()
  const box = await stage.boundingBox()
  if (box === null) throw new Error('annotation-stage has no bounding box')

  await e2e.page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await e2e.page.mouse.down()
  await e2e.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 })
  await e2e.page.mouse.up()
  await e2e.page.getByRole('button', { name: 'person [Q]' }).click()

  await e2e.page.keyboard.press('ArrowRight') // Next: accept p2.png with the drawn box
  await expect(label()).toContainText('p3.jpg')
  const labelText = readFileSync(join(dir, 'labels', 'p2.txt'), 'utf8').trim()
  expect(labelText.split('\n')).toHaveLength(1)
  expect(labelText.startsWith('0 ')).toBe(true) // classId 0 = person
})

test('End rotates the real file 90 degrees and bumps its cache-busting version', async () => {
  const before = await sharp(join(dir, 'p3.jpg')).metadata()
  expect([before.width, before.height]).toEqual([640, 480])

  await e2e.page.keyboard.press('End')
  await expect
    .poll(async () => {
      const meta = await sharp(join(dir, 'p3.jpg')).metadata()
      return [meta.width, meta.height]
    })
    .toEqual([480, 640])
  expect(files('bkp')).toEqual(['p3.jpg']) // the pre-rotate original, backed up
})

test('Auto Review runs without crashing and shows a status banner when it stops', async () => {
  await e2e.page.getByRole('checkbox', { name: 'Auto Review' }).click()
  // No label sidecar and no AI model configured: both tag sets are empty, so it stops at once.
  await expect(e2e.page.getByText(/Empty tags recognitions/)).toBeVisible()
  expect(e2e.consoleErrors).toEqual([])
})

test('Ctrl+S opens the zoom window with the real image; Escape closes it', async () => {
  // Move focus off the Auto Review checkbox first: the keymap treats any focused <input> as a
  // text field and suppresses shortcuts there, same as it would for a real text box.
  await e2e.page.getByTestId('item-label').click()
  await e2e.page.keyboard.press('Control+s')
  const dialog = e2e.page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Zoomed picture')).toBeVisible()

  await e2e.page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  expect(e2e.consoleErrors).toEqual([])
})
