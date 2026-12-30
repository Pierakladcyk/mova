/**
 * Перенос ударений и грамматических помет из грамматической базы (официальное правописание, CC BY-SA 4.0)
 * на формы словаря тарашкевицы. Форма словаря получает ударение, только если конвертер дал
 * кандидат, который ЕСТЬ в словаре (wordlist.txt).
 * Запуск: npm run import:gdb
 */
import { createReadStream, readFileSync, writeFileSync, readdirSync, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';
import { baseCandidates, loanCandidates, type Candidate } from '../core/convert/official-to-tarask.ts';
import { canon } from '../core/text/normalize.ts';

type GroupRow = [number, ...string[]];
const groups: GroupRow[] = JSON.parse(readFileSync(resolve(P.build, 'dictionary/groups.json'), 'utf8'));
const tarask = new Map<string, number[]>();
/** Формы, которые в словаре пишутся со строчной / с заглавной буквы (ключ — нижний регистр). */
const lowerSeen = new Set<string>();
const upperSeen = new Set<string>();
for (const g of groups) {
  const line = g[0];
  for (let i = 1; i < g.length; i++) {
    const orig = g[i] as string;
    const k = orig.toLowerCase();
    if (orig === k) lowerSeen.add(k);
    else upperSeen.add(k);
    const a = tarask.get(k);
    if (a) {
      if (!a.includes(line)) a.push(line);
    } else tarask.set(k, [line]);
  }
}

interface Hit {
  s: string; // номера ударных гласных через «,»
  p: number; // pdgId
  t: string; // тег формы
  r: 'b' | 'l'; // b — основные правила, l — правила заимствований
}
const hits = new Map<string, Hit[]>();
/** forms — сколько разных форм у слова в грамматической базе: по этому числу видно, нашлось слово в словаре или одна форма совпала случайно. */
const pdgInfo = new Map<number, { lemma: string; tag: string; file: string; forms: number }>();
const stats = { files: 0, paradigms: 0, forms: 0, skippedMultiword: 0, skippedOldOnly: 0, matchedBase: 0, matchedLoan: 0, unmatched: 0 };
const unmatchedSample: string[] = [];

/** Текущая парадигма — собственное имя (тег NP…): тогда ищем только формы с заглавной буквы. */
let curProper = false;

function addHit(c: Candidate, p: number, t: string, r: 'b' | 'l'): boolean {
  const key = canon(c.text);
  if (!tarask.has(key)) return false;
  if (curProper ? !upperSeen.has(key) : !lowerSeen.has(key)) return false;
  const h: Hit = { s: c.stress.join(','), p, t, r };
  const arr = hits.get(key);
  if (arr) {
    if (arr.length < 40 && !arr.some((x) => x.p === p && x.t === t && x.s === h.s)) arr.push(h);
  } else hits.set(key, [h]);
  return true;
}

const files = readdirSync(P.gdbDir).filter((f) => f.endsWith('.xml')).sort();
const RX_P = /<Paradigm pdgId="(\d+)" lemma="([^"]*)"([^>]*)>/;
const RX_V = /<Variant id="([^"]*)"/;
const RX_TAG = / tag="([^"]*)"/;
const RX_PRAV = /pravapis="([^"]*)"/;
const RX_F = /<Form tag="([^"]*)"([^>]*)>([^<]*)<\/Form>/;
/** «Дзяўчаты» и «дзяўчыны», «дзяўчаткі» и «дзяўчынкі»: в словаре тарашкевицы у обоих слов полное множественное число. */
const FULL_PLURAL = new Set([1017959, 1017960]);

for (const file of files) {
  stats.files++;
  const rl = createInterface({ input: createReadStream(resolve(P.gdbDir, file), { encoding: 'utf8' }), crlfDelay: Infinity });
  let pdg = 0;
  let oldOnly = false;
  /** Форма слова при числах 2, 3, 4: галовы, но дзьве галавы (§ 27). */
  let counted = '';
  let own = new Set<string>();
  const flush = () => {
    const info = pdgInfo.get(pdg);
    if (info) info.forms = own.size;
    own = new Set();
  };
  for await (const line of rl) {
    let m = RX_F.exec(line);
    if (m) {
      stats.forms++;
      if (oldOnly) {
        stats.skippedOldOnly++;
        continue;
      }
      let tag = m[1]!;
      // «дзьве галавы́, тры сялы́» — форма только при числах: в таблице у неё своя строка, это не ещё одно «гало́вы».
      // «Пяць кілават», «пяць чалавек» — тоже формы при числах, но это обычный Родны множного
      const form = m[3]!.trim();
      if (m[2]!.includes('type="numeral"') && !FULL_PLURAL.has(pdg)) {
        if (tag === 'NP') counted = form;
        if (counted === form) tag = 'QP';
      }
      if (form === '' || form.includes(' ')) {
        stats.skippedMultiword++;
        continue;
      }
      own.add(form.split('+').join(''));
      let ok = false;
      for (const c of baseCandidates(form)) if (addHit(c, pdg, tag, 'b')) ok = true;
      if (ok) {
        stats.matchedBase++;
        continue;
      }
      for (const c of loanCandidates(form)) if (addHit(c, pdg, tag, 'l')) ok = true;
      if (ok) stats.matchedLoan++;
      else {
        stats.unmatched++;
        if (unmatchedSample.length < 300 && stats.unmatched % 997 === 0) unmatchedSample.push(form);
      }
      continue;
    }
    m = RX_P.exec(line);
    if (m) {
      flush();
      pdg = Number(m[1]);
      counted = '';
      const tag = RX_TAG.exec(m[3]!)?.[1] ?? '';
      curProper = tag.startsWith('NP');
      stats.paradigms++;
      pdgInfo.set(pdg, { lemma: m[2]!, tag, file: file.replace('.xml', ''), forms: 0 });
      continue;
    }
    if (line.includes('<Paradigm ')) throw new Error(`${file}: не разобрано начало слова: ${line.trim()}`);
    if (RX_V.test(line)) {
      // написание только 1957 года, без 2008-го, не берём: оно устарело (такая же помета у отдельных форм — описки: «змыла»)
      const pr = RX_PRAV.exec(line)?.[1] ?? '';
      oldOnly = pr !== '' && !pr.includes('2008');
      // у 36 глаголов помета стоит не у слова, а у каждого его варианта: «ламацца» — ломіцца и ламаецца
      const info = pdgInfo.get(pdg)!;
      if (!info.tag) info.tag = RX_TAG.exec(line)?.[1] ?? '';
    }
  }
  flush();
  console.log(`${file}: формы ${stats.forms}, сопоставлено ${stats.matchedBase + stats.matchedLoan}`);
}

const untagged = [...pdgInfo].filter(([, x]) => !x.tag);
if (untagged.length) throw new Error(`Слова без пометы: ${untagged.slice(0, 10).map(([id, x]) => `${id} ${x.lemma}`).join(', ')}`);

// --- вывод ---
const outDir = ensureDir(resolve(P.build, 'stress'));
const ws = createWriteStream(resolve(outDir, 'forms-gdb.tsv'), { encoding: 'utf8' });
ws.write('form\tstresses\thits(pdg:tag:rule:stress)\n');
let uniqueStress = 0;
let conflict = 0;
const conflictSample: string[] = [];
for (const [form, arr] of hits) {
  const ss = [...new Set(arr.map((h) => h.s))].filter((s) => s !== '');
  if (ss.length === 1) uniqueStress++;
  else if (ss.length > 1) {
    conflict++;
    if (conflictSample.length < 60) conflictSample.push(`${form} (${ss.join(' / ')})`);
  }
  ws.write(`${form}\t${ss.join('|')}\t${arr.map((h) => `${h.p}:${h.t}:${h.r}:${h.s}`).join(';')}\n`);
}
ws.end();
const pw = createWriteStream(resolve(ensureDir(resolve(P.build, 'gdb')), 'paradigms.tsv'), { encoding: 'utf8' });
for (const [id, v] of pdgInfo) pw.write(`${id}\t${v.lemma}\t${v.tag}\t${v.file}\t${v.forms}\n`);
pw.end();

// покрытие групп словаря
let groupsFull = 0;
let groupsPartial = 0;
let groupsNone = 0;
for (const g of groups) {
  let n = 0;
  for (let i = 1; i < g.length; i++) if (hits.has((g[i] as string).toLowerCase())) n++;
  if (n === g.length - 1) groupsFull++;
  else if (n > 0) groupsPartial++;
  else groupsNone++;
}
const total = tarask.size;
const pct = (x: number) => ((100 * x) / total).toFixed(1) + ' %';
const rep = [
  '# Перенос ударений из грамматической базы на словарь тарашкевицы',
  '',
  `Источник: грамматическая база (см. ISTOCHNIKI.md), файлов ${stats.files}, парадигм ${stats.paradigms}, форм ${stats.forms}.`,
  '',
  '| Показатель | Значение |',
  '|---|---|',
  `| Форм грамматической базы, пропущено (аналитические, из нескольких слов) | ${stats.skippedMultiword} |`,
  `| Форм грамматической базы, пропущено (только правописание 1957 г.) | ${stats.skippedOldOnly} |`,
  `| Форм грамматической базы, нашли пару в словаре по основным правилам | ${stats.matchedBase} |`,
  `| … по правилам заимствований (э, ы, ль, вставное а, -іраваць) | ${stats.matchedLoan} |`,
  `| Форм грамматической базы без пары в словаре | ${stats.unmatched} |`,
  `| **Уникальных форм словаря** | ${total} |`,
  `| … получили ударение | ${hits.size} (${pct(hits.size)}) |`,
  `| … с одним вариантом ударения | ${uniqueStress} (${pct(uniqueStress)}) |`,
  `| … с несколькими вариантами (омографы или варианты нормы) | ${conflict} (${pct(conflict)}) |`,
  `| Записей словаря: все формы с ударением / часть / ни одной | ${groupsFull} / ${groupsPartial} / ${groupsNone} |`,
  '',
  '## Примеры форм с несколькими вариантами ударения',
  '',
  conflictSample.join(', '),
  '',
  '## Примеры форм грамматической базы без пары в словаре',
  '',
  unmatchedSample.slice(0, 150).join(', '),
  '',
];
writeFileSync(resolve(ensureDir(P.reports), 'stress-from-gdb.md'), rep.join('\n'));
console.log(`Готово: ударение у ${hits.size} из ${total} форм (${pct(hits.size)}), однозначно у ${uniqueStress}.`);
