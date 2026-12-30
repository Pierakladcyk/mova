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
  { name: 'react', what: 'интерфейс' },
  { name: 'react-dom', what: 'интерфейс' },
  { name: 'scheduler', what: 'часть react-dom' },
  { name: 'idb', what: 'хранение прогресса в браузере' },
  { name: 'workbox-core', what: 'работа без интернета' },
  { name: 'workbox-precaching', what: 'работа без интернета' },
  { name: 'workbox-routing', what: 'работа без интернета' },
  { name: 'workbox-strategies', what: 'работа без интернета' },
  { name: '@fontsource-variable/noto-sans', what: 'шрифт Noto Sans' },
];

const HEAD = `«Мова» — чужие части и их лицензии
==================================

Сама «Мова» — код, рисунки, уроки, словарь: лицензия CC BY-SA 4.0,
https://creativecommons.org/licenses/by-sa/4.0/
Копировать и менять можно, если указать источник, написать, что изменено, и оставить ту же лицензию.
Источник: «Мова», ${REPORT_URL}

Источники данных
----------------
GrammarDB — граматычная база беларускай мовы, выпуск RELEASE-202601
  https://github.com/Belarus/GrammarDB
  Лицензия: Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).
  Что взято: ударения, грамматические пометы и формы слов.
  Что изменено: слова сопоставлены со списком слов тарашкевицы и переведены в упрощённое
  написание (без знака мягкости перед мягкими согласными), данные упакованы для приложения.

Б. Тарашкевіч. Беларуская граматыка для школ. Вільня, 1918.
  Книга издана в 1918 году, автор погиб в 1938 году: в большинстве стран это общественное достояние.
  В ней есть два отрывка из стихов Якуба Коласа (1882–1956): в Беларуси они в общественном достоянии
  с 2007 года, в странах со сроком 70 лет — с 1 января 2027 года.

Программы и шрифт
-----------------
`;

export function licensesText(): string {
  /** Одинаковый текст лицензии печатается один раз для всех своих пакетов. */
  const texts = new Map<string, string[]>();
  const list: string[] = [];
  for (const { name, what } of BUNDLED) {
    const dir = resolve(ROOT, 'node_modules', name);
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')) as { version: string; license: string };
    const text = readFileSync(resolve(dir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
    list.push(`${name} ${pkg.version} — ${what}; лицензия ${pkg.license}`);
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
