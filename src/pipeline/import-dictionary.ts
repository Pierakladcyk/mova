/**
 * Імпарт слоўніка wordlist.txt → data/build/dictionary/groups.json + справаздача.
 * Запуск: npm run import:dict
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';
import { parseWordlist, buildFormIndex } from '../core/dictionary/wordlist.ts';

/** Хеш проверенного файла лежит рядом с ним; без него проверка пропускается. */
const HASH_FILE = `${P.wordlist}.sha256`;
const EXPECTED_SHA256 = existsSync(HASH_FILE) ? readFileSync(HASH_FILE, 'utf8').trim() : null;

const buf = readFileSync(P.wordlist);
const sha = createHash('sha256').update(buf).digest('hex');
if (EXPECTED_SHA256 && sha !== EXPECTED_SHA256) {
  console.error(`ВНИМАНИЕ: хеш wordlist.txt изменился (${sha}). Файл нужно проверить заново.`);
  process.exitCode = 1;
}
const text = buf.toString('utf8');
const totalLines = text.split(/\r?\n/).filter((l, i, a) => !(i === a.length - 1 && l === '')).length;
const { groups, issues, apostrophesNormalized } = parseWordlist(text);
const index = buildFormIndex(groups);

const outDir = ensureDir(resolve(P.build, 'dictionary'));
writeFileSync(resolve(outDir, 'groups.json'), JSON.stringify(groups.map((g) => [g.line, ...g.forms])));

const formsTotal = groups.reduce((s, g) => s + g.forms.length, 0);
const proper = groups.filter((g) => /^\p{Lu}/u.test(g.base)).length;
const single = groups.filter((g) => g.forms.length === 1).length;
const multiLine = [...index.values()].filter((v) => v.length > 1).length;
const byKind = new Map<string, number>();
for (const is of issues) byKind.set(is.kind, (byKind.get(is.kind) ?? 0) + 1);

const report = [
  '# Отчёт импорта словаря',
  '',
  `Файл: \`sources/dictionary/wordlist.txt\`, SHA-256 \`${sha}\` ${!EXPECTED_SHA256 ? '(сверить не с чем)' : sha === EXPECTED_SHA256 ? '(совпадает с проверенным)' : '(**НЕ совпадает!**)'}.`,
  `Дата: ${new Date().toISOString().slice(0, 10)}.`,
  '',
  '| Показатель | Значение |',
  '|---|---|',
  `| Строк в файле | ${totalLines} |`,
  `| Импортировано записей (групп) | ${groups.length} |`,
  `| Не импортировано | ${totalLines - groups.length} |`,
  `| Форм всего | ${formsTotal} |`,
  `| Уникальных форм (без учёта регистра) | ${index.size} |`,
  `| Форм, которые есть в 2+ записях | ${multiLine} |`,
  `| Записей с заглавной буквы | ${proper} |`,
  `| Записей из одной формы | ${single} |`,
  `| Апострофов, приведённых к ’ (U+2019) | ${apostrophesNormalized} |`,
  '',
  '## Проблемы разбора',
  '',
  issues.length === 0 ? 'Нет: все строки разобраны полностью.' : '| Тип | Количество |\n|---|---|\n' + [...byKind].map(([k, v]) => `| ${k} | ${v} |`).join('\n'),
  '',
  ...issues.slice(0, 200).map((is) => `- строка ${is.line}: ${is.kind} — ${is.detail}`),
  '',
];
writeFileSync(resolve(ensureDir(P.reports), 'import-dictionary.md'), report.join('\n'));
console.log(`Импорт: ${groups.length}/${totalLines} записей, ${formsTotal} форм, ${index.size} уникальных; проблем: ${issues.length}.`);
