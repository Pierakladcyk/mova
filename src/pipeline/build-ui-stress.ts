/**
 * Ударения для беларусских строк интерфейса: ударение хранится отдельно от строк
 * (src/app/i18n/be.stress.json: слово → номер ударной гласной).
 * Источник: ударения словаря из грамматической базы (однозначные); неоднозначные и неизвестные —
 * из data/curated/ui-stress-overrides.json (заполняются вручную, помечены «не из источника»).
 * Ключи грамматической базы — в классическом написании; переводятся в спрошчанае (core/convert/novy.ts), как и строки интерфейса.
 * Запуск: npm run i18n
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ROOT } from './paths.ts';
import { countVowels } from '../core/text/normalize.ts';
import { nw } from './novy-lists.ts';
import { uiWords, allBeStrings } from './ui-strings.ts';

const overridesPath = resolve(P.curated, 'ui-stress-overrides.json');
const overrides: Record<string, number> = existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, 'utf8')).words ?? {} : {};

const words = new Set<string>();
for (const v of allBeStrings()) for (const w of uiWords(v)) words.add(w);

const gdb = new Map<string, string[]>();
for (const l of readFileSync(resolve(P.build, 'stress/forms-gdb.tsv'), 'utf8').split('\n').slice(1)) {
  if (!l) continue;
  const [f, st] = l.split('\t');
  if (!f || !st) continue;
  const k = nw(f);
  const prev = gdb.get(k);
  gdb.set(k, prev ? [...new Set([...prev, ...st.split('|')])] : st.split('|'));
}

const out: Record<string, number> = {};
const problems: string[] = [];
for (const w of [...words].sort()) {
  if (countVowels(w) < 2) continue; // односложные слова знаком не помечаем
  if (w in overrides) {
    out[w] = overrides[w]!;
    continue;
  }
  const st = gdb.get(w);
  if (st && st.length === 1 && !st[0]!.includes(',')) out[w] = Number(st[0]);
  else problems.push(`${w}: ${st ? 'варианты ' + st.join(' / ') : 'нет в данных'}`);
}
writeFileSync(resolve(ROOT, 'src/app/i18n/be.stress.json'), JSON.stringify(out, null, 0));
console.log(`Ударения интерфейса: ${Object.keys(out).length} слов; без ударения: ${problems.length}`);
if (problems.length) {
  console.log(problems.join('\n'));
  process.exitCode = 1;
}
