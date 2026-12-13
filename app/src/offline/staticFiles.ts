import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * The file inside `folder` that a request path names, or undefined when there is none: the path does not exist, is not a
 * file, is not valid, or leads outside the folder (by `..`, by a folder whose name merely starts the same, or by a link).
 */
export function fileInside(folder: string, requested: string): string | undefined {
  try {
    const file = resolve(folder, '.' + decodeURIComponent(requested));
    if (!existsSync(file) || !statSync(file).isFile()) return undefined;
    const real = realpathSync(file);
    return real.startsWith(realpathSync(folder) + sep) ? real : undefined;
  } catch {
    return undefined;
  }
}

/** True when the request names a real file whose link leads outside the folder. Such a request must be answered "not found", not passed on to the next server. */
export function leavesFolder(folder: string, requested: string): boolean {
  try {
    const file = resolve(folder, '.' + decodeURIComponent(requested));
    return existsSync(file) && statSync(file).isFile() && fileInside(folder, requested) === undefined;
  } catch {
    return false;
  }
}

/** Compressed copies of files, kept only while the file is unchanged, so a rebuild is served fresh. */
export function gzipCache() {
  const packed = new Map<string, { stamp: string; body: Buffer }>();
  return (file: string): Buffer => {
    const { mtimeMs, size } = statSync(file),
      stamp = `${mtimeMs}:${size}`,
      kept = packed.get(file);
    if (kept?.stamp === stamp) return kept.body;
    const body = gzipSync(readFileSync(file));
    packed.set(file, { stamp, body });
    return body;
  };
}
