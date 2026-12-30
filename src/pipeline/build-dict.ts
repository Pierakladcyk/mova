/**
 * Словарь для приложения: data/build/lexicon/lexemes.jsonl → public/data/dict/{words,patterns,info,ru,examples}.json.
 * Все статьи и формы переводятся в упрощённое написание (nw). Полностью одинаковые статьи
 * (грамматическая база держит, например, качественное и относительное прилагательное с теми же формами) объединяются.
 * Проверка полноты: каждая форма каждой строки словаря должна находиться в готовых файлах.
 * Запуск: npm run dict
 */
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { P, ROOT, ensureDir } from './paths.ts';
import { APOSTROPHE } from '../core/text/normalize.ts';
import { nw, nwOf } from './novy-lists.ts';
import { entryOf, packDict, parsePattern, unpackRows, type DictEntry, type DictForm } from '../core/dictionary/pack.ts';
import { DictEngine, type Hit } from '../core/dictionary/engine.ts';
import { packRu } from '../core/dictionary/ru-text.ts';
import { buildDayWords } from '../core/dictionary/day-word.ts';
import { buildInfo } from './dict-info.ts';
import { readRu, ruLines } from './dict-ru.ts';
import { skeleton } from './pair-stress.ts';
import { applyForms, plainStress, type RawLexeme } from './dict-forms.ts';
import { buildExtra } from './dict-extra.ts';

const WHY: Array<[RegExp, string]> = [
  [/^нет пары в грамматической базе: формы подписаны по образцу/, 'm'],
  [/^нет пары в грамматической базе/, 'u'],
  [/^начальная форма отдельно/, 'b'],
  [/^формы строки/, 'uo'],
  [/^есть формы словаря без тега/, 'x'],
  [/^написание сопоставлено/, 'l'],
  [/^лемма найдена конвертацией/, 'c'],
  [/^начальной формы нет/, 'n'],
];

/**
 * Ударение леммы: из формы, которая ей равна, иначе из записи грамматической базы — но только если это то же слово по слогам:
 * у «армі́раваць» и «армава́ць» номер ударной гласной разный.
 */
function lemmaStress(lemma: string, forms: DictForm[], gdbLemma = ''): number {
  const own = forms.find((x) => x.f === lemma && x.s);
  if (own) return own.s;
  if (skeleton(lemma) !== skeleton(gdbLemma)) return plainStress(lemma);
  let v = 0;
  const all: number[] = [];
  for (const ch of gdbLemma.toLowerCase()) {
    if (ch === '+') all.push(v);
    else if ('аеёіоуыэюя'.includes(ch)) v++;
  }
  return all.length === 1 ? all[0]! : plainStress(lemma);
}

/** В списке одно слово записано с прямым апострофом («п'яна») — апостроф везде один. */
const straight = (w: string) => w.replace(/'/g, APOSTROPHE);
const seen = new Map<string, DictEntry>();
const formsWanted = new Set<string>();
let merged = 0;
const lexemes: RawLexeme[] = [];
/** Необязательный список слов, которые показывать не нужно: по одному в строке. */
const skipFile = resolve(ROOT, 'data/local/skip-words.txt');
const skip = new Set(existsSync(skipFile) ? readFileSync(skipFile, 'utf8').split(/\r?\n/).map((x) => x.trim()) : []);
/** Их строки в исходном списке: в проверке полноты не участвуют. */
const skipped = new Set<number>();
for await (const line of createInterface({ input: createReadStream(resolve(P.build, 'lexicon/lexemes.jsonl')) })) {
  const x = JSON.parse(line) as RawLexeme;
  if (!skip.has(x.lemma)) lexemes.push(x);
  else for (const n of x.lines) skipped.add(n);
}
const total = lexemes.length;
const hand = applyForms(lexemes, nw);
if (hand.errors.length) {
  console.error(`ОШИБКИ в dict-forms.txt:\n  ${hand.errors.join('\n  ')}`);
  process.exitCode = 1;
}
for (const x of lexemes) {
  const forms: DictForm[] = [];
  const have = new Set<string>();
  for (const f of x.forms) {
    const y: DictForm = { f: straight(nwOf(x.lemma, x.pos, f.f)), t: f.t, s: Number(f.s) || 0, src: f.src };
    const k = `${y.f}|${y.t}|${y.s}`;
    if (have.has(k)) continue;
    have.add(k);
    forms.push(y);
  }
  // «ўзгаранне» при «узгаранне» — то же слово после гласной: поиск понимает обе буквы, в таблице форма одна
  const shown = forms.filter((f) => f.f[0] !== 'ў' || !forms.some((y) => y.f === `у${f.f.slice(1)}`));
  let flags = x.status === 'needs_review' ? 'r' : '';
  for (const w of x.why ?? []) {
    const hit = WHY.find(([re]) => re.test(w));
    if (!hit) throw new Error(`Неизвестная причина проверки: ${w}`);
    flags += hit[1];
  }
  const lemma = straight(nwOf(x.lemma, x.pos, x.lemma));
  const entry: DictEntry = { id: x.id, lemma, s: lemmaStress(lemma.toLowerCase(), forms, x.gdbLemma), pos: x.pos, ptag: x.ptag, forms: shown, flags, lines: x.lines };
  const sig = `${lemma}|${x.pos}|${entry.s}|${shown.map((f) => `${f.f}:${f.t}:${f.s}`).sort().join(' ')}`;
  const same = seen.get(sig);
  if (same) {
    merged++;
    same.lines = [...new Set([...same.lines, ...entry.lines])].sort((a, b) => a - b);
    // «пачатку» у одного из двойников есть в официальной норме — пометка «1918» такой форме не нужна
    for (const f of same.forms) if (f.src !== 'gdb' && entry.forms.some((y) => y.f === f.f && y.t === f.t && y.src === 'gdb')) f.src = 'gdb';
    if (!flags) same.flags = '';
    // качественное прилагательное полнее описывает слово, чем относительное
    if (/^A[RP]/.test(same.ptag) && x.ptag.startsWith('AQ')) {
      same.ptag = x.ptag;
      same.id = x.id;
    }
  } else seen.set(sig, entry);
}
const entries = [...seen.values()];
const { words, patterns } = packDict(entries);

// --- проверка: распакованное совпадает с исходным, все формы словаря на месте ---
const rows = unpackRows(words);
const pats = patterns.pats.split('\n').map(parsePattern);
const byId = new Map(entries.map((e) => [e.id, e]));
const covered = new Set<string>();
const key = (e: DictEntry) => JSON.stringify([e.lemma, e.s, e.pos, e.ptag, e.flags, e.lines, e.forms.map((f) => `${f.f.toLowerCase()}:${f.t}:${f.s}:${f.src}`).sort()]);
let bad = 0;
for (const r of rows) {
  const back = entryOf(r, pats[r.pat]!, words.ptags);
  const src = byId.get(r.id);
  if (!src || key(back) !== key(src)) {
    if (bad++ < 5) console.error('Не совпало после упаковки:', r.id, back.lemma, src?.lemma, src && key(back) + '\n' + key(src));
  }
  for (const f of back.forms) covered.add(f.f.toLowerCase());
}
const missing: string[] = [];
for (const g of JSON.parse(readFileSync(resolve(P.build, 'dictionary/groups.json'), 'utf8')) as Array<[number, ...string[]]>) {
  if (skipped.has(g[0])) continue;
  for (const f of g.slice(1) as string[]) {
    const k = straight(nw(f)).toLowerCase();
    formsWanted.add(k);
    if (!covered.has(k) && !covered.has(f.toLowerCase()) && !(k[0] === 'ў' && covered.has(`у${k.slice(1)}`))) missing.push(`${g[0]}:${f}`);
  }
}
if (bad || missing.length || rows.length !== entries.length) {
  console.error(`ОШИБКА: статей не совпало ${bad}, форм словаря не найдено ${missing.length}: ${missing.slice(0, 20).join(', ')}`);
  process.exit(1);
}

const out = ensureDir(resolve(ROOT, 'public/data/dict'));
const info = buildInfo(new DictEngine(words, patterns), entries);
for (const n of info.notes) console.log(`  заметка — ${n}`);
// переводы остальных слов — из большого списка, строка в строку со словарём
const ru = ruLines(rows.map((r) => ({ id: r.id, lemma: entryOf(r, [], words.ptags).lemma })), readRu(), (id) => !!info.file.words[id]);
if (ru.errors.length) {
  console.error(`ОШИБКИ в большом списке переводов (${ru.errors.length}):\n  ${ru.errors.slice(0, 40).join('\n  ')}`);
  process.exitCode = 1;
}
const ruFile = packRu(ru.lines);
const engine = new DictEngine(words, patterns, info.file.words, ruFile.t);
// перенос сохранённых слов: новая статья есть и у неё есть перевод, а старой больше нет
const renames = (JSON.parse(readFileSync(resolve(P.curated, 'renames.json'), 'utf8')) as { cards: Record<string, string> }).cards;
for (const [from, to] of Object.entries(renames)) {
  if (to.startsWith('d:') && engine.hitById(to.slice(2))?.card !== to) info.errors.push(`renames.json: «${from}» → «${to}» — такой карточки нет`);
  if (engine.hitById(from.slice(2))?.card === from && engine.hitById(from.slice(2))?.info) info.errors.push(`renames.json: статья «${from}» снова есть в словаре — уберите перенос`);
}
if (info.errors.length) {
  console.error(`ОШИБКИ в переводах (${info.errors.length}):\n  ${info.errors.join('\n  ')}`);
  process.exitCode = 1;
}
const extra = buildExtra(engine);
for (const n of extra.notes) console.log(`  заметка — ${n}`);
if (extra.errors.length) {
  console.error(`ОШИБКИ в семьях слов, антонимах и примерах (${extra.errors.length}):\n  ${extra.errors.join('\n  ')}`);
  process.exitCode = 1;
}
// «слово дня» на главной: список отобран вручную, ударения и переводы — из словаря
const byLemma = new Map<string, Hit[]>();
for (const id of Object.keys(info.file.words)) {
  const h = engine.hitById(id);
  if (h && !byLemma.get(h.lemma)?.some((x) => x.id === h.id)) byLemma.set(h.lemma, [...(byLemma.get(h.lemma) ?? []), h]);
}
const day = buildDayWords(readFileSync(resolve(P.curated, 'day-words.txt'), 'utf8'), (w) => byLemma.get(w) ?? []);
if (day.errors.length) {
  console.error(`ОШИБКИ в «слове дня» (${day.errors.length}):\n  ${day.errors.join('\n  ')}`);
  process.exitCode = 1;
}
writeFileSync(resolve(ROOT, 'public/data/day-words.json'), JSON.stringify(day.list));
// термины учебника, которых нет в словаре: подсказка по нажатию берёт их отсюда
const terms = (JSON.parse(readFileSync(resolve(P.curated, 'textbook-terms.json'), 'utf8')).terms as Array<{ term: string; ru: string; par: string }>).map((t) => [nw(t.term).toLowerCase(), t.ru, t.par]);
const files: Array<[string, unknown]> = [['words.json', words], ['patterns.json', patterns], ['info.json', { ...info.file, fam: extra.fam, ant: extra.ant, terms }], ['ru.json', ruFile], ['examples.json', extra.examples]];
const sizes = files.map(([name, data]) => {
  const text = JSON.stringify(data);
  writeFileSync(resolve(out, name), text);
  return `${name} ${(Buffer.byteLength(text) / 1048576).toFixed(1)} МБ (сжато ${(gzipSync(text, { level: 9 }).length / 1048576).toFixed(2)})`;
});
const translated = Object.keys(info.file.words).length;
console.log(`Слов дня: ${day.list.length}.`);
console.log(`Ударений дописано по списку и правилам: ${hand.stressed}.`);
console.log(`Перевод есть у ${engine.withRu} из ${engine.total} слов; без надёжного перевода записано ${ru.unknown}.`);
console.log(`Слов уроков и тем: ${translated}; тем: ${info.file.themes.length}. Семей слов: ${extra.fam.length}, пар-антонимов: ${extra.ant.length}, примеров: ${extra.examples.s.length} у ${Object.keys(extra.examples.w).length} слов.`);
console.log(`Словарь: статей ${total}, после объединения одинаковых ${rows.length} (−${merged}), наборов окончаний ${pats.length}. Форм словаря ${formsWanted.size}, найдены все. ${sizes.join('; ')}.`);
