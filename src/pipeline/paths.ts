import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, '..', '..');
export const P = {
  wordlist: resolve(ROOT, 'sources/dictionary/wordlist.txt'),
  gdbDir: resolve(ROOT, 'sources/gdb/RELEASE-202601'),
  build: resolve(ROOT, 'data/build'),
  curated: resolve(ROOT, 'data/curated'),
  reports: resolve(ROOT, 'data/reports'),
  docs: resolve(ROOT, 'docs'),
};

export function ensureDir(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}
