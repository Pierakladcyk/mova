/**
 * Прогон линтера по всем формам словаря: буквы, символы и места, которые надо сверить
 * с § 11 и § 99 учебника (в словаре они законны как источник, но попадают в список для проверки).
 * Запуск: npm run lint:data
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';
import { lintText, softnessSites, geminationSites } from '../core/lint/tarask.ts';

type GroupRow = [number, ...string[]];
const groups: GroupRow[] = JSON.parse(readFileSync(resolve(P.build, 'dictionary/groups.json'), 'utf8'));
const counts = new Map<string, number>();
const samples = new Map<string, string[]>();
const add = (k: string, ex: string, max = 40) => {
  counts.set(k, (counts.get(k) ?? 0) + 1);
  const a = samples.get(k) ?? [];
  if (a.length < max) a.push(ex);
  samples.set(k, a);
};
let forms = 0;
for (const g of groups) {
  const line = g[0];
  for (let i = 1; i < g.length; i++) {
    const w = g[i] as string;
    forms++;
    for (const is of lintText(w, { spelling: 'classic' })) { // сам словарь — в классическом написании
      if (is.code === 'softness_missing' || is.code === 'gemination_missing') continue;
      add(is.code, `${w} (стр. ${line})`);
    }
    const lower = w.toLowerCase();
    const proper = /^\p{Lu}/u.test(w);
    if (softnessSites(lower).length) add(proper ? 'review_softness_proper' : 'review_softness', `${w} (стр. ${line})`);
    if (geminationSites(lower).length) {
      const prefixDz = /^(?:н?ад|пад|над|прад|пэрад)дз/.test(lower) || /(?:ад|пад|над)дз/.test(lower);
      add(prefixDz ? 'review_gemination_prefix_dz' : proper ? 'review_gemination_proper' : 'review_gemination', `${w} (стр. ${line})`);
    }
  }
}
const titles: Record<string, string> = {
  forbidden_letter: 'Запрещённые буквы и, щ, ъ, ї, є',
  latin_in_cyrillic: 'Латинские буквы внутри кириллических слов',
  apostrophe_kind: 'Неканонический апостроф (после импорта должно быть 0)',
  not_nfc: 'Строки не в NFC',
  stress_in_text: 'Знак ударения внутри формы',
  review_softness: 'з/с/ц/дз перед мягким согласным без ь — сверить с § 99 (нарицательные)',
  review_softness_proper: 'то же — в собственных именах',
  review_gemination: 'удвоение без ь перед мягкой гласной — сверить с § 11 (нарицательные)',
  review_gemination_proper: 'то же — в собственных именах',
  review_gemination_prefix_dz: 'приставка ад-/пад-/над- + дз (законно, для сведения)',
};
const out = [
  '# Линтер по словарю',
  '',
  `Проверено форм: ${forms}. Ошибки (буквы, символы) должны быть 0; места «сверить» — список для проверки, словарь в них не исправляется.`,
  '',
  '| Проверка | Срабатываний |',
  '|---|---|',
  ...Object.keys(titles).map((k) => `| ${titles[k]} | ${counts.get(k) ?? 0} |`),
  '',
  ...Object.keys(titles)
    .filter((k) => (counts.get(k) ?? 0) > 0)
    .flatMap((k) => [`## ${titles[k]}`, '', (samples.get(k) ?? []).join(', '), '']),
];
writeFileSync(resolve(ensureDir(P.reports), 'lint-dictionary.md'), out.join('\n'));
const errors = ['forbidden_letter', 'latin_in_cyrillic', 'apostrophe_kind', 'not_nfc', 'stress_in_text'].reduce((s, k) => s + (counts.get(k) ?? 0), 0);
console.log(`Линтер словаря: форм ${forms}, ошибок ${errors}, мест для сверки ${(counts.get('review_softness') ?? 0) + (counts.get('review_gemination') ?? 0)}.`);
if (errors > 0) process.exitCode = 1;
