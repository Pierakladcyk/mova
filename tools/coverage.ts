/** Матрица покрытия: какими видами заданий тренируется каждое правило. Запуск: npx tsx tools/coverage.ts */
import { readFileSync } from 'node:fs';
import type { PracticeData, SectionData } from '../src/core/course/types.ts';
import { materialOf, ruleKinds, ruleMakers } from '../src/core/course/compose.ts';
import { rng } from '../src/core/course/generate.ts';

const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')) as T;
const sections = Array.from({ length: 22 }, (_, i) => read<SectionData>(`course/s${String(i + 1).padStart(2, '0')}.json`));
const practice = read<PracticeData>('practice.json');
const m = materialOf(sections, practice);
const rules = Object.keys(practice.rules);
const all = [...new Set([...rules, ...sections.flatMap((s) => s.lessons.flatMap((l) => l.rules))])];
const count = new Map<number, string[]>();
let bad = 0;
for (const rule of all) {
  const kinds = ruleKinds(rule, m);
  // каждая функция должна на деле дать задание
  for (const [k, makers] of ruleMakers(rule, m)) if (!makers.some((f) => [1, 2, 3].some((s) => f(rng(s), 'x')))) (bad++, console.log('пусто', rule, k));
  count.set(kinds.length, [...(count.get(kinds.length) ?? []), rule]);
  if (process.argv.includes('--all') || kinds.length < 3) console.log(rule.padEnd(9), kinds.length, kinds.join(' '));
}
console.log([...count.entries()].sort((a, b) => a[0] - b[0]).map(([n, r]) => `${n} видов: ${r.length}`).join('; '), '· пустых', bad, '· правил', all.length);
