/**
 * Что считается правильным при проверке языка: слова и их ударения.
 * Слова — из разобранного списка слов (data/build), а если его нет (проект скачан без исходников
 * словаря) — из словаря приложения: в нём те же формы. Ударения — всегда из словаря приложения.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { entryOf, parsePattern, unpackRows, type DictForm, type PackedPatterns, type PackedWords } from '../core/dictionary/pack.ts';
import { nw } from './novy-lists.ts';
import { P, ROOT } from './paths.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** Все формы словаря приложения. */
function* appForms(): Generator<DictForm> {
  const dict = resolve(ROOT, 'public/data/dict');
  const words = read<PackedWords>(resolve(dict, 'words.json'));
  const patterns = read<PackedPatterns>(resolve(dict, 'patterns.json')).pats.split('\n').map(parsePattern);
  for (const row of unpackRows(words)) yield* entryOf(row, patterns[row.pat]!, words.ptags).forms;
}

/** Формы словаря (в спрошчаным напісанні) и термины учебника. */
export function knownForms(): Set<string> {
  const known = new Set<string>();
  const groups = resolve(P.build, 'dictionary/groups.json');
  if (existsSync(groups)) {
    for (const g of read<Array<[number, ...string[]]>>(groups)) for (let i = 1; i < g.length; i++) known.add(nw((g[i] as string).toLowerCase()));
  } else {
    for (const f of appForms()) {
      const w = f.f.toLowerCase();
      known.add(w);
      // «ў» в начале хранится как «у»: после гласной слово пишется с «ў»
      if (w.startsWith('у')) known.add(`ў${w.slice(1)}`);
    }
  }
  for (const t of read<{ terms: Array<{ term: string }> }>(resolve(P.curated, 'textbook-terms.json')).terms) known.add(t.term.toLowerCase());
  return known;
}

/** Форма → номера ударных гласных, которые знает словарь (у омографов их несколько). */
export function knownStress(): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  const add = (w: string, s: number) => {
    if (s < 1) return;
    const set = out.get(w);
    if (set) set.add(s);
    else out.set(w, new Set([s]));
  };
  for (const f of appForms()) {
    const w = f.f.toLowerCase();
    add(w, f.s);
    // «ў» — не гласная: у «ўстае» ударная гласная на одну раньше, чем у «устае»
    if (w.startsWith('у')) add(`ў${w.slice(1)}`, f.s - 1);
  }
  return out;
}
