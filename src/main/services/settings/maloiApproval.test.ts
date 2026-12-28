import { rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@shared/domain/settings'
import { createEnv, type TestEnv } from '../fileops/testSupport'

let env: TestEnv
afterEach(async () => {
  await rm(env.base, { recursive: true, force: true })
})

const patch = (maloiPath: string | null) => ({ patch: { videoTriage: { maloiPath } } })

describe('settings:update and videoTriage.maloiPath', () => {
  it('refuses a new path that was never approved natively', async () => {
    env = await createEnv(undefined, { approveBase: false })
    const result = await env.call('settings:update', patch(path.join(env.base, 'x.maloi')))
    expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(env.ctx.settings.get().videoTriage.maloiPath).toBeNull()
  })

  it('accepts a path approved in the dialog, the same value again, and null', async () => {
    env = await createEnv(undefined, { approveBase: false })
    const file = path.join(env.base, 'x.maloi')
    env.ctx.approvals.addFile(file)
    const set = await env.ok<Settings>('settings:update', patch(file))
    expect(set.videoTriage.maloiPath).toBe(file)
    env.ctx.approvals = { ...env.ctx.approvals, isAllowed: () => false }
    expect((await env.ok<Settings>('settings:update', patch(file))).videoTriage.maloiPath).toBe(
      file
    )
    expect(
      (await env.ok<Settings>('settings:update', patch(null))).videoTriage.maloiPath
    ).toBeNull()
  })

  it('unrelated updates are not affected', async () => {
    env = await createEnv()
    const next = await env.ok<Settings>('settings:update', { patch: { player: { volume: 0.3 } } })
    expect(next.videoTriage).toEqual(DEFAULT_SETTINGS.videoTriage)
  })
})
