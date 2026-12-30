/**
 * Проверка слов по словарю и ударениям грамматической базы — в спрошчаным напісанні (как при сборке курса):
 *   npx tsx tools/wcheck.ts снег зьесці касьбе
 * Печатает: слово:D<ударные гласные> (D — есть в словаре, «-» — нет; «?» — ударения в грамматической базе нет).
 * Если слово написано по-классически, рядом — как оно пишется у нас.
 */
import { readFileSync } from 'node:fs';
import { parseWordlist, buildFormIndex } from '../src/core/dictionary/wordlist.ts';
import { nw } from '../src/pipeline/novy-lists.ts';
import { P } from '../src/pipeline/paths.ts';
import { resolve } from 'node:path';

const words = process.argv.slice(2).join(' ').split(/[\s,]+/).filter(Boolean);
const groups = parseWordlist(readFileSync(P.wordlist, 'utf8')).groups.map((g) => ({ ...g, base: nw(g.base), forms: [...new Set(g.forms.map(nw))] }));
const idx = buildFormIndex(groups);
const gdb = new Map<string, string>();
for (const line of readFileSync(resolve(P.build, 'stress/forms-gdb.tsv'), 'utf8').split('\n')) {
  const t = line.indexOf('\t');
  if (t < 0) continue;
  const rest = line.slice(t + 1);
  const key = nw(line.slice(0, t));
  const v = rest.slice(0, rest.indexOf('\t'));
  gdb.set(key, gdb.has(key) && gdb.get(key) !== v ? `${gdb.get(key)}|${v}` : v);
}
const out: string[] = [];
for (const w of words) {
  const l = w.toLowerCase().replace(/'/g, '’');
  const n = nw(l);
  out.push(`${w}${n !== l ? `(→${n})` : ''}:${idx.has(n) ? 'D' : '-'}${gdb.get(n) ?? '?'}`);
}
console.log(out.join('  '));
