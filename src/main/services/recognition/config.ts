/**
 * Class-config discovery and parsing (spec §3.3, rules 1-3; rule 4's file dialog is the
 * renderer's job via `app:openFilesDialog`, retried here with `explicitPath` set).
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ClassConfigSchema, type ClassConfig } from '@shared/domain/recognition'
import { appError } from '../../ipc/errors'
import { pathExists } from '../fileops/fsutil'

export const CONFIG_FILE_NAME = 'config.config'

async function readConfigFile(file: string): Promise<ClassConfig | null> {
  if (!pathExists(file)) return null
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    throw appError('VALIDATION', `config.config is not valid JSON: ${file}`, {
      path: file,
      cause: String(error)
    })
  }
  const parsed = ClassConfigSchema.safeParse(raw)
  if (!parsed.success) {
    throw appError('VALIDATION', `config.config does not match the expected shape: ${file}`, {
      path: file,
      issues: parsed.error.issues
    })
  }
  return parsed.data
}

/** Discovery order (spec §3.3): `explicitPath` override, `<dir>/config.config`, its parent. */
export async function discoverClassConfig(
  dir: string,
  explicitPath?: string
): Promise<ClassConfig> {
  if (explicitPath !== undefined) {
    const config = await readConfigFile(explicitPath)
    if (config !== null) return config
    throw appError('NOT_FOUND', `Config not found: ${explicitPath}`, { path: explicitPath })
  }
  const inDir = await readConfigFile(path.join(dir, CONFIG_FILE_NAME))
  if (inDir !== null) return inDir
  const inParent = await readConfigFile(path.join(path.dirname(dir), CONFIG_FILE_NAME))
  if (inParent !== null) return inParent
  throw appError('NOT_CONFIGURED', 'No config.config found next to or above this folder', { dir })
}
