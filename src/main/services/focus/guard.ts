/** Path rules of the focus channels: what main accepts as a video, a `.maloi` and an `.onnx`. */
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { appError } from '../../ipc/errors'
import type { MainContext } from '../../ipc/context'
import { assertSafePathSyntax, resolveGuardedPath } from '../../ipc/pathGuard'

const sameFile = (a: string, b: string): boolean => {
  const [x, y] = [path.resolve(a), path.resolve(b)]
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y
}

function requireExtension(file: string, extension: string): void {
  if (path.extname(file).toLowerCase() !== extension) {
    throw appError('VALIDATION', `Expected a ${extension} file`, { path: file })
  }
}

/** The real path must not be a UNC / device path either (a symlink may lead there). */
async function assertRealPathSafe(file: string): Promise<void> {
  assertSafePathSyntax(await realpath(file))
}

/**
 * A `.maloi` is accepted when the user approved it natively in this run (dialog) or when it is
 * exactly the one remembered in settings (approvals only persist folders, so a remembered file
 * must be validated against settings, which only main loads from `settings.json`).
 */
export async function guardMaloiPath(ctx: MainContext, maloiPath: string): Promise<string> {
  assertSafePathSyntax(maloiPath)
  requireExtension(maloiPath, '.maloi')
  const remembered = ctx.settings.get().videoTriage.maloiPath
  if (remembered === null || !sameFile(remembered, maloiPath)) {
    await resolveGuardedPath(ctx, maloiPath)
  }
  await assertRealPathSafe(maloiPath).catch((error: unknown) => {
    if (Reflect.get(error as object, 'code') === 'ENOENT') {
      throw appError('NOT_FOUND', `The .maloi file does not exist: ${maloiPath}`, {
        path: maloiPath
      })
    }
    throw error
  })
  return maloiPath
}

/** The `.onnx` named inside a `.maloi` has no folder approval: only syntax and extension are checked. */
export async function guardOnnxPath(onnxPath: string): Promise<void> {
  assertSafePathSyntax(onnxPath)
  requireExtension(onnxPath, '.onnx')
  await assertRealPathSafe(onnxPath).catch((error: unknown) => {
    if (Reflect.get(error as object, 'code') === 'ENOENT') {
      throw appError(
        'NOT_FOUND',
        `The model file named in the .maloi does not exist: ${onnxPath}`,
        {
          path: onnxPath
        }
      )
    }
    throw error
  })
}
