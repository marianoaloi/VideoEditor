/** Recognition workspace: open a real folder, Next/Ignore/Prev move real files on disk. */
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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
  await expect
    .poll(() =>
      e2e.page.evaluate(
        () => [...document.images].filter((i) => i.complete && i.naturalWidth > 0).length
      )
    )
    .toBeGreaterThan(0)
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
