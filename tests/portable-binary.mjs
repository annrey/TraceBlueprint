import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// Windows cargo output is preview-provenance.exe. The other archives keep
// the unsuffixed name. A package with neither file is missing on every OS.
export function packagedBinary(packageDir) {
  const names = process.platform === 'win32'
    ? ['preview-provenance.exe', 'preview-provenance']
    : ['preview-provenance'];
  for (const name of names) {
    const path = join(packageDir, name);
    if (existsSync(path)) return path;
  }
  assert.fail(`missing packaged binary in ${packageDir}`);
}

// A just-stopped Windows process can keep the executable locked for a moment.
export function removeTree(dir) {
  const attempts = process.platform === 'win32' ? 5 : 1;
  let last;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch (error) {
      last = error;
      if (attempt + 1 < attempts) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
      }
    }
  }
  throw last;
}
