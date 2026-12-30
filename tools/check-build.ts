/**
 * Проверка готового приложения (папка dist): чужих адресов и путей с компьютера внутри нет, а запрет на связь
 * с чужими сайтами стоит раньше первой программы. Запускается сама после `npm run build`; если что-то не так,
 * сборка считается неудачной и сайт не обновляется.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
/** Что приложение само не открывает: имена форматов, ссылки в сообщениях библиотек, страница проекта, лицензии. */
const KNOWN = [
  'http://www.w3.org/',
  'https://react.dev/errors/',
  'https://bit.ly/wb-precache',
  'https://github.com/',
  'https://creativecommons.org/licenses/',
  'http://scripts.sil.org/OFL',
];
const ADDRESS = /\b(?:https?|wss?):\/\/[^\s"'`<>\\)]+/g;
const LOCAL_PATH = /\b[A-Za-z]:[\\/]+(?:Users|Documents|Windows)\b|\/(?:home|Users)\/[\w.-]+\/|file:\/\/\//;

const files = readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
const problems: string[] = [];
let read = 0;
for (const f of files) {
  if (/\.map$/.test(f)) problems.push(`${f}: карта исходного кода`);
  if (!/\.(?:js|css|html|svg|json|txt|webmanifest)$/.test(f)) continue;
  read++;
  const text = readFileSync(f, 'utf8');
  for (const [address] of text.matchAll(ADDRESS)) if (!KNOWN.some((k) => address.startsWith(k))) problems.push(`${f}: чужой адрес ${address.slice(0, 100)}`);
  const path = LOCAL_PATH.exec(text);
  if (path) problems.push(`${f}: путь с компьютера ${path[0]}`);
}
const page = readFileSync(join(DIST, 'index.html'), 'utf8');
const ban = page.indexOf('Content-Security-Policy');
if (ban < 0 || ban > page.indexOf('<script')) problems.push('index.html: нет запрета на связь с чужими сайтами или он стоит после программы');

if (problems.length) {
  console.error(`Готовое приложение не прошло проверку:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`Готовое приложение проверено: файлов ${files.length}, из них с текстом ${read}. Чужих адресов и путей с компьютера нет.`);
