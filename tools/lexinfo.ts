/**
 * Справка по лексеме из собранного лексикона (грамматическая база + варианты по правилам):
 *   npx tsx tools/lexinfo.ts стол сані малако
 * Печатает часть речи, тег и все формы с тегами (NS — им. ед., NP — им. мн. и т. д.) и ударением.
 * Слова и формы — в спрошчаным напісанні (лексикон хранится в классическом и переводится на лету).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from '../src/pipeline/paths.ts';
import { nw } from '../src/pipeline/novy-lists.ts';

const want = new Set(process.argv.slice(2).map((w) => nw(w.toLowerCase())));
const file = resolve(P.build, 'lexicon/lexemes.jsonl');
for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
  const lemma = /"lemma":"([^"]+)"/.exec(line)?.[1];
  if (!lemma || !want.has(nw(lemma))) continue;
  const x = JSON.parse(line) as { lemma: string; pos: string; ptag: string; gdbLemma?: string; forms: Array<{ f: string; t: string; s: string; src: string }> };
  const forms = x.forms.map((f) => `${f.t}=${nw(f.f)}${f.s ? `(${f.s})` : ''}${f.src === 'rule' ? '*' : ''}`).join(' ');
  console.log(`${nw(x.lemma)} [${x.pos} ${x.ptag}] ${x.gdbLemma ?? ''}\n   ${forms}`);
}
