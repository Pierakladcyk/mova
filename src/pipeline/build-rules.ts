/**
 * Реестр правил учебника (data/curated/rules.json) и список его таблиц (tables.json): проверка и отчёт.
 * Объяснения правил лежат в data/curated/course/*.json, текст 1918 года — в textbook-1918-kir-draft.json.
 * Запуск: npm run rules
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';

export interface Rule {
  id: string;
  group: string;
  par: string;
  pagesK: string;
  pagesL: string;
  flags: string[];
  title_ru: string;
  examples_1918: string;
  tables: string[];
  status: 'source';
}
export interface TableRef {
  id: string;
  par: string;
  pagesK: string;
  content: string;
}

const rulesPath = resolve(P.curated, 'rules.json');
const tablesPath = resolve(P.curated, 'tables.json');

const rules: Rule[] = JSON.parse(readFileSync(rulesPath, 'utf8'));
const tables: TableRef[] = JSON.parse(readFileSync(tablesPath, 'utf8'));

// --- проверки ---
const problems: string[] = [];
const ids = new Set<string>();
for (const r of rules) {
  if (ids.has(r.id)) problems.push(`дубль ID ${r.id}`);
  ids.add(r.id);
  if (!/^\d+(\.\d+)?[абв]?((, |–)\d+)?$/.test(r.par)) problems.push(`${r.id}: странный § «${r.par}»`);
  if (!r.pagesK) problems.push(`${r.id}: нет страницы кириллического издания`);
  if (!r.title_ru) problems.push(`${r.id}: нет описания`);
  for (const t of r.tables) if (!tables.some((x) => x.id === t)) problems.push(`${r.id}: ссылка на неизвестную таблицу ${t}`);
}
const tableIds = new Set(tables.map((t) => t.id));
const pars = new Set<number>();
for (const r of rules) {
  const nums = r.par.split(/,|–/).map((p) => parseInt(p, 10));
  if (r.par.includes('–') && nums.length === 2) for (let k = nums[0]!; k <= nums[1]!; k++) pars.add(k);
  else for (const n of nums) pars.add(n);
}
const missingPars: number[] = [];
for (let p = 1; p <= 110; p++) if (!pars.has(p)) missingPars.push(p);
const groups = new Map<string, number>();
for (const r of rules) groups.set(r.group, (groups.get(r.group) ?? 0) + 1);

const report = [
  '# Реестр правил: проверка',
  '',
  `Правил: **${rules.length}**, таблиц-образцов: **${tableIds.size}**.`,
  '',
  '| Группа | Правил |',
  '|---|---|',
  ...[...groups].map(([g, n]) => `| ${g} | ${n} |`),
  '',
  `Параграфы 1–110 без своего правила: ${missingPars.length === 0 ? 'нет — покрыты все' : missingPars.map((p) => '§ ' + p).join(', ')}.`,
  '',
  `Проблемы: ${problems.length === 0 ? 'нет' : '\n\n' + problems.map((p) => '- ' + p).join('\n')}`,
  '',
];
writeFileSync(resolve(ensureDir(P.reports), 'rules-check.md'), report.join('\n'));
console.log(`Реестр: ${rules.length} правил, ${tableIds.size} таблиц, проблем ${problems.length}, непокрытых § ${missingPars.length}.`);
if (problems.length > 0) process.exitCode = 1;
