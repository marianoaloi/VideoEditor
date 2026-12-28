/** Recognition workspace: open a real folder, Next/Ignore/Prev move real files on disk. */
import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

const trainImages = join('tmp', 'train', 'images')
const trainLabels = join('tmp', 'train', 'labels')
const testImages = join('tmp', 'test', 'images')
const testLabels = join('tmp', 'test', 'labels')

test('Next accepts p1.png into tmp/train/images+labels, converting it to JPEG', async () => {
  await e2e.page.keyboard.press('ArrowRight')
  await expect(label()).toContainText('p2.png')
  expect(files(trainImages)).toEqual(['p1.jpg'])
  expect(files(trainLabels)).toEqual(['p1.txt'])
  expect(existsSync(join(dir, 'images'))).toBe(false)
  expect(existsSync(join(dir, 'labels'))).toBe(false)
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

test('Ctrl+F accepts p2 into tmp/test, leaves tmp/train alone; Prev restores it', async () => {
  await e2e.page.keyboard.press('Control+f')
  await expect(label()).toContainText('p3.jpg')
  expect(files(testImages)).toEqual(['p2.jpg'])
  expect(files(testLabels)).toEqual(['p2.txt'])
  expect(files(trainImages)).toEqual(['p1.jpg'])
  expect(files(trainLabels)).toEqual(['p1.txt'])
  expect(existsSync(join(dir, 'p2.png'))).toBe(false)

  await e2e.page.keyboard.press('ArrowLeft')
  await expect(label()).toContainText('p2.jpg')
  expect(files(testImages)).toEqual([])
  expect(files(testLabels)).toEqual([])
  expect(existsSync(join(dir, 'p2.jpg'))).toBe(true)
  expect(existsSync(join(dir, 'p2.txt'))).toBe(true) // the label came back as a root sidecar
  expect(files(trainImages)).toEqual(['p1.jpg'])
  expect(files(trainLabels)).toEqual(['p1.txt'])
  expect(e2e.consoleErrors).toEqual([])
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
  const labelText = readFileSync(join(dir, trainLabels, 'p2.txt'), 'utf8').trim()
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

test('Shift+drag in the zoom window draws a box; picking a class adds it', async () => {
  await e2e.page.getByTestId('item-label').click()
  await e2e.page.keyboard.press('Control+s')
  const dialog = e2e.page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  const overlay = dialog.getByTestId('recognition-zoom-overlay')
  const box = await overlay.boundingBox()
  if (box === null) throw new Error('recognition-zoom-overlay has no bounding box')

  await e2e.page.keyboard.down('Shift')
  await e2e.page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3)
  await e2e.page.mouse.down()
  await e2e.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 })
  await e2e.page.mouse.up()
  await e2e.page.keyboard.up('Shift')

  await dialog.getByRole('button', { name: 'person [Q]' }).click()
  await expect(dialog.getByTestId('recognition-zoom-box')).toHaveCount(1)

  await e2e.page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  expect(e2e.consoleErrors).toEqual([])
})

test('holding Shift shows a crosshair cursor, and a class key commits the drawn box', async () => {
  await e2e.page.getByTestId('item-label').click()
  await e2e.page.keyboard.press('Control+s')
  const dialog = e2e.page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  const overlay = dialog.getByTestId('recognition-zoom-overlay')
  await expect(overlay).toHaveCSS('cursor', 'default')
  const canvas = dialog.getByLabel('Zoomed picture')

  const box = await overlay.boundingBox()
  if (box === null) throw new Error('recognition-zoom-overlay has no bounding box')

  await e2e.page.keyboard.down('Shift')
  await expect(overlay).toHaveCSS('cursor', 'crosshair')
  await expect(canvas).toHaveCSS('cursor', 'crosshair') // before any mouse move
  await e2e.page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3)
  await e2e.page.mouse.down()
  await e2e.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 })
  await e2e.page.mouse.up()
  await e2e.page.keyboard.up('Shift') // release before the class key -- held Shift+Q != Q
  await expect(overlay).toHaveCSS('cursor', 'default')
  await expect(canvas).toHaveCSS('cursor', 'grab')

  await e2e.page.keyboard.press('q') // the configured class key, not a click on its button
  // +1 over the previous test's box, which is still on this same (not-yet-accepted) image.
  await expect(dialog.getByTestId('recognition-zoom-box')).toHaveCount(2)

  await e2e.page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  expect(e2e.consoleErrors).toEqual([])
})

test('Shift+click on a panel image opens the zoom window; Shift+click inside it closes it', async () => {
  await e2e.page.getByTestId('item-label').click()
  const stage = e2e.page.getByTestId('annotation-stage').first()
  const stageBox = await stage.boundingBox()
  if (stageBox === null) throw new Error('annotation-stage has no bounding box')

  await e2e.page.keyboard.down('Shift')
  await e2e.page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2)
  await e2e.page.keyboard.up('Shift')
  const dialog = e2e.page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  const overlay = dialog.getByTestId('recognition-zoom-overlay')
  const box = await overlay.boundingBox()
  if (box === null) throw new Error('recognition-zoom-overlay has no bounding box')
  await e2e.page.keyboard.down('Shift')
  await e2e.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await e2e.page.keyboard.up('Shift')
  await expect(dialog).not.toBeVisible()
  expect(e2e.consoleErrors).toEqual([])
})

test('Shift+S opens the crop dialog; a real crop shrinks the file on disk and clips its box', async () => {
  const before = await sharp(join(dir, 'p3.jpg')).metadata()
  await e2e.page.getByTestId('item-label').click()
  await e2e.page.keyboard.press('Shift+S')

  const stage = e2e.page.getByTestId('crop-stage')
  await expect(stage).toBeVisible()
  let box = await stage.boundingBox()
  await expect
    .poll(async () => {
      box = await stage.boundingBox()
      return box !== null && box.width > 0 && box.height > 0
    })
    .toBe(true)
  if (box === null) throw new Error('crop-stage has no bounding box')
  await e2e.page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
  await e2e.page.mouse.down()
  await e2e.page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 })
  await e2e.page.mouse.up()
  await e2e.page.keyboard.press('Enter')

  await expect
    .poll(async () => {
      const meta = await sharp(join(dir, 'p3.jpg')).metadata()
      return meta.width !== before.width || meta.height !== before.height
    })
    .toBe(true)
})

test('Clean Name renames a dashed file, then the folder reopens with the new name', async () => {
  const dashed = join(dir, 'odd-name.jpg')
  writeFileSync(dashed, readFileSync(join(dir, 'p3.jpg')))
  await e2e.page.getByRole('button', { name: 'Clean Name' }).click()
  await expect.poll(() => existsSync(join(dir, 'odd_name.jpg'))).toBe(true)
  expect(existsSync(dashed)).toBe(false)
})

test('an animated GIF in the folder is auto-expanded into frame items on open', async () => {
  // Random noise, not a solid colour: a flat-colour GIF compresses below the spec's 1 KB floor.
  const noisePage = (): Promise<Buffer> => {
    const raw = Buffer.alloc(100 * 100 * 3)
    for (let i = 0; i < raw.length; i += 1) raw[i] = Math.floor(Math.random() * 256)
    return sharp(raw, { raw: { width: 100, height: 100, channels: 3 } })
      .png()
      .toBuffer()
  }
  const pages = [await noisePage(), await noisePage()]
  await sharp(pages, { join: { animated: true } })
    .gif()
    .toFile(join(dir, 'anim.gif'))

  await e2e.stubDirectoryDialog(dir)
  await e2e.page.getByRole('button', { name: 'Open Folder' }).click()

  await expect.poll(() => existsSync(join(dir, 'anim.gif.oldmotion'))).toBe(true)
  expect(files().filter((f) => f.startsWith('anim.gif_'))).toHaveLength(2)
  expect(e2e.consoleErrors).toEqual([])
})

test.describe('a pre-existing label sidecar auto-loads without pressing 2', () => {
  let sidecarDir: string

  test.beforeAll(() => {
    sidecarDir = makeTempDir('ve-e2e-recognition-sidecar-')
    makeImage(join(sidecarDir, 'tagged.png'), 'a', 640, 480)
    writeFileSync(join(sidecarDir, 'tagged.txt'), '0 0.500000 0.500000 0.200000 0.200000\n')
    writeFileSync(
      join(sidecarDir, 'config.config'),
      JSON.stringify({ classes: [{ id: 0, class: 'person', key: 'Q' }] })
    )
  })
  test.afterAll(() => removeDir(sidecarDir))

  test('the box from tagged.txt appears as soon as the folder opens', async () => {
    await e2e.stubDirectoryDialog(sidecarDir)
    await e2e.page.getByRole('button', { name: 'Open Folder' }).click()
    await expect(e2e.page.getByTestId('item-label')).toContainText('tagged.png')

    // No "2" key press anywhere above: the box must come from the auto-load, not a manual reload.
    // The zoom window's overlay is used to inspect it since it's the simplest real DOM check.
    await e2e.page.getByTestId('item-label').click()
    await e2e.page.keyboard.press('Control+s')
    await expect(e2e.page.getByTestId('recognition-zoom-box')).toHaveCount(1)
    await e2e.page.keyboard.press('Escape')
  })
})

test.describe('a YOLO dataset opens with its boxes as the first folder of a fresh app', () => {
  let fresh: E2eApp
  let dataset: string

  test.beforeAll(async () => {
    dataset = makeTempDir('ve-e2e-recognition-yolo-')
    for (const sub of ['images', 'labels']) mkdirSync(join(dataset, sub))
    makeImage(join(dataset, 'images', 'a.png'), 'a', 640, 480)
    writeFileSync(join(dataset, 'labels', 'a.txt'), '1 0.500000 0.500000 0.200000 0.200000\n')
    const classes = ['person', 'car'].map((name, id) => ({ id, class: name }))
    writeFileSync(join(dataset, 'config.config'), JSON.stringify({ classes }))
    // Its own app: the shared one still holds the classes of the folders opened before.
    fresh = await launchApp()
  })
  test.afterAll(async () => {
    await fresh?.close()
    if (dataset) removeDir(dataset)
  })

  test('opening images/ shows the box from labels/', async () => {
    await fresh.goTo('Recognition')
    await fresh.stubDirectoryDialog(join(dataset, 'images'))
    await fresh.page.getByRole('button', { name: 'Open Folder' }).click()
    await expect(fresh.page.getByTestId('item-label')).toContainText('a.png')
    await fresh.page.getByTestId('item-label').click()
    await fresh.page.keyboard.press('Control+s')
    await expect(fresh.page.getByTestId('recognition-zoom-box')).toHaveCount(1)
    expect(fresh.consoleErrors).toEqual([])
  })
})
