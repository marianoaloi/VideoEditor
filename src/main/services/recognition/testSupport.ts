/** Test helpers for the Recognition service (never imported by production code). */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { BrowserWindow } from 'electron'
import { DEFAULT_SETTINGS, type Settings } from '@shared/domain/settings'
import { createMainContext, createSettingsAccess, type MainContext } from '../../ipc/context'
import { dispatch, resetHandlers } from '../../ipc/handle'
import { createMediaAllowlist } from '../../ipc/mediaAllowlist'
import { registerRecognitionIpc } from './ipc'

export interface TestEnv {
  readonly ctx: MainContext
  readonly base: string
  dispose(): void
  call(channel: string, request?: unknown): Promise<unknown>
  ok<T>(channel: string, request?: unknown): Promise<T>
}

export async function makeBase(prefix = 'recognition'): Promise<string> {
  return mkdtemp(path.join(tmpdir(), `${prefix}-`))
}

export async function touch(file: string, content = 'x'): Promise<string> {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
  return file
}

/** Test stand-in for "the user picked this folder in a native dialog" (H2). */
export function approveFolder(ctx: MainContext, dir: string): void {
  ctx.approvals.addRoot(dir)
}

export async function createEnv(settings: Settings = DEFAULT_SETTINGS): Promise<TestEnv> {
  resetHandlers()
  const base = await makeBase()
  const win = {
    isDestroyed: () => false,
    webContents: { isDestroyed: () => false, send: () => {} }
  } as unknown as BrowserWindow
  let counter = 0
  const ctx = createMainContext({
    getWindow: () => win,
    settings: createSettingsAccess(settings),
    allowlist: createMediaAllowlist(),
    paths: { userData: path.join(base, 'userData'), temp: path.join(base, 'temp') },
    trashItem: async () => {},
    newId: () => `id-${++counter}`
  })
  approveFolder(ctx, base)
  const recognition = registerRecognitionIpc(ctx)
  const call = (channel: string, request?: unknown) => dispatch(channel, request)
  const ok = async <T>(channel: string, request?: unknown): Promise<T> => {
    const result = await dispatch(channel, request)
    if (!result.ok) throw new Error(`${channel}: ${result.error.code} ${result.error.message}`)
    return result.data as T
  }
  return { ctx, base, call, ok, dispose: () => recognition.dispose() }
}
