/**
 * Лицензии сторонних частей, которые попадают в собранное приложение: public/licenses.txt.
 * Тексты берутся из node_modules, поэтому после обновления пакетов файл нужно пересоздать.
 * Запуск: npm run licenses
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPORT_URL } from '../src/app/config.ts';
import { ROOT } from '../src/pipeline/paths.ts';

/** Что и зачем лежит в сборке. Проверяет tests/licenses.test.ts. */
export const BUNDLED: Array<{ name: string; what: string }> = [
  { name: 'react', what: 'экраны і кнопкі' },
  { name: 'react-dom', what: 'экраны і кнопкі' },
  { name: 'scheduler', what: 'частка react-dom' },
  { name: 'idb', what: 'захаванне прагрэсу ў браўзэры' },
  { name: 'workbox-core', what: 'праца без інтэрнэту' },
  { name: 'workbox-precaching', what: 'праца без інтэрнэту' },
  { name: 'workbox-routing', what: 'праца без інтэрнэту' },
  { name: 'workbox-strategies', what: 'праца без інтэрнэту' },
  { name: '@fontsource-variable/noto-sans', what: 'шрыфт Noto Sans' },
];

const HEAD = `«Мова» — чужыя часткі і іх ліцэнзіі
==================================

Сама «Мова» — код, малюнкі, урокі, слоўнік: ліцэнзія CC BY-SA 4.0,
https://creativecommons.org/licenses/by-sa/4.0/
Капіяваць і змяняць можна, калі назваць крыніцу, напісаць, што зменена, і пакінуць тую ж ліцэнзію.
Крыніца: «Мова», ${REPORT_URL}

Крыніцы звестак
---------------
GrammarDB — граматычная база беларускай мовы, выпуск RELEASE-202601
  https://github.com/Belarus/GrammarDB
  Ліцэнзія: Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).
  Што ўзята: націскі, граматычныя пазнакі і формы слоў.
  Што зменена: словы супастаўленыя са спісам слоў тарашкевіцы і пераведзеныя ў спрошчанае
  напісанне (бяз знака мяккасці перад мяккімі зычнымі), звесткі ўпакаваныя для дадатку.

Б. Тарашкевіч. Беларуская граматыка для школ. Вільня, 1918.
  Кніга выдадзеная ў 1918 годзе, аўтар загінуў у 1938 годзе: у большасці краінаў гэта грамадзкі набытак.
  У ёй ёсць два ўрыўкі з вершаў Якуба Коласа (1882–1956): у Беларусі яны грамадзкі набытак
  з 2007 году, у краінах з тэрмінам 70 гадоў — з 1 студзеня 2027 году.

Праграмы і шрыфт
----------------
`;

export function licensesText(): string {
  /** Одинаковый текст лицензии печатается один раз для всех своих пакетов. */
  const texts = new Map<string, string[]>();
  const list: string[] = [];
  for (const { name, what } of BUNDLED) {
    const dir = resolve(ROOT, 'node_modules', name);
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { version: string; license: string };
    const text = readFileSync(resolve(dir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
    list.push(`${name} ${pkg.version} — ${what}; ліцэнзія ${pkg.license}`);
    texts.set(text, [...(texts.get(text) ?? []), name]);
  }
  const bodies = [...texts].map(([text, names]) => `${names.join(', ')}\n${'-'.repeat(names.join(', ').length)}\n${text}`);
  // метка кодировки в начале: браузер откроет файл в UTF-8 даже там, где сервер её не указал
  return `\uFEFF${HEAD}${list.join('\n')}\n\n\n${bodies.join('\n\n\n')}\n`;
}

if (process.argv[1]?.endsWith('licenses.ts')) {
  const out = resolve(ROOT, 'public/licenses.txt');
  writeFileSync(out, licensesText());
  console.log(`Лицензии: ${BUNDLED.length} пакетов → public/licenses.txt`);
}
