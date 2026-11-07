/**
 * A configured class key colliding with one of Recognition's own built-in keys (spec §7 bug 12:
 * the original app lets this happen silently). The caller surfaces the result as a warning.
 */
import type { ClassEntry } from '@shared/domain/recognition'

export function detectKeyCollisions(
  classes: readonly ClassEntry[],
  builtinKeys: readonly string[]
): ClassEntry[] {
  const builtins = new Set(builtinKeys.map((key) => key.toUpperCase()))
  return classes.filter((entry) => entry.key !== undefined && builtins.has(entry.key.toUpperCase()))
}
