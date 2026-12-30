/** Файл лицензий: в нём есть все пакеты приложения, и он совпадает с установленными версиями. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUNDLED, licensesText } from '../tools/licenses.ts';

/** Git на Windows может поменять концы строк (CRLF), на содержание это не влияет. */
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('лицензии', () => {
  it('каждый пакет из dependencies назван', () => {
    const deps = Object.keys((JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies);
    expect(deps.filter((d) => !BUNDLED.some((b) => b.name === d))).toEqual([]);
  });
  it.skipIf(!existsSync(new URL('../node_modules', import.meta.url)))('public/licenses.txt пересоздан после обновления пакетов (npm run licenses)', () => {
    expect(read('public/licenses.txt')).toBe(licensesText());
  });
});
