/**
 * Последняя проверка беларусского языка: всё, что видит ученик, — уроки, задания, объяснения, тексты, словарь,
 * строки интерфейса. Проверяются готовые данные приложения (public/data, src/app/i18n), а не исходники,
 * поэтому ошибка сборки тоже не останется незамеченной.
 *   — буквы и, щ, ъ, латинские двойники, чужой апостроф, знак ударения внутри текста;
 *   — каждое беларусское слово есть в словаре (в спрошчаным напісанні) или среди терминов учебника;
 *   — «у/ў», «не/ня», «без/бяз»;
 *   — у каждого многосложного слова есть ударение, и оно такое же, как в словаре;
 *   — если в словаре у слова несколько ударений (за́мак — замок, замо́к), выбранное проверено человеком по смыслу,
 *     а если в наших текстах встречаются оба (ма́е — «имеет», мае́ — «мои»), проверено каждое место: слово и его соседи;
 *   — для «напиши по-беларусски» просмотрены все слова словаря с тем же переводом (второй верный ответ — не ошибка);
 *   — в русском тексте нет беларусских букв вне беларусских вставок;
 *   — в коде экранов нет надписей мимо файлов локализации.
 * Запуск: npm run lint. Отчёт — data/reports/lint-app.md; при ошибках код завершения 1.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Bt, SectionData } from '../core/course/types.ts';
import { DictEngine, type InfoMap } from '../core/dictionary/engine.ts';
import { checkNeNya } from '../core/lint/ne-nya.ts';
import { lintText, type Lexicon } from '../core/lint/tarask.ts';
import { isVowel } from '../core/text/normalize.ts';
import { knownForms, knownStress } from './known-forms.ts';
import { novyLists } from './novy-lists.ts';
import { P, ROOT, ensureDir } from './paths.ts';
import { bareRu, readSynonyms } from './same-meaning.ts';
import { allBeStrings } from './ui-strings.ts';

interface Problem {
  where: string;
  what: string;
}
const problems: Problem[] = [];
const counts: Record<string, number> = {};
const count = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);
const bad = (where: string, what: string) => void problems.push({ where, what });
const read = <T>(path: string): T => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8')) as T;

// ---------- словарь ----------
const known = knownForms();
const stresses = knownStress();
/** Ударение из учебника, которого нет в словаре: «з тае́ пары» (§ 59); в словаре только «та́е» — тает. */
const TEXTBOOK_STRESS: Record<string, number> = { тае: 2 };
/**
 * Слова, у которых словарь знает несколько ударений: какие из них проверены по смыслу во всех наших текстах.
 * Программа не отличит «пара́ спаць» (пора) от «па́ра» (пара), поэтому новое сочетание — ошибка, пока его не посмотрят.
 */
const { words: homographs, contexts } = read<{ words: Record<string, number[]>; contexts: Record<string, Record<string, string[]>> }>('data/curated/homographs.json');
const newHomographs = new Map<string, string>();
/** Места, где стоит слово с двумя ударениями: «мае» → 1 → «ён мае сабаку». */
const newContexts: Record<string, Record<string, string[]>> = {};
const seenContexts = new Set<string>();
/** Сверка ударения со словарём. around — слово вместе с соседями: по ним видно, то ли это слово. */
function checkStress(w: string, ours: number, where: string, around?: string): void {
  const word = w.toLowerCase();
  const known = stresses.get(word);
  if (!known || TEXTBOOK_STRESS[word] === ours) return;
  if (!known.has(ours)) bad(where, `ударение «${w}» на ${ours}-й гласной, а в словаре на ${[...known].join(' или ')}-й`);
  else if (known.size > 1 && !word.includes('ё')) {
    count('Слова с несколькими возможными ударениями');
    if (!homographs[word]?.includes(ours) && !newHomographs.has(`${word} ${ours}`)) {
      newHomographs.set(`${word} ${ours}`, where);
      bad(where, `у слова «${word}» в словаре несколько ударений (${[...known].join(', ')}), выбрано ${ours}: проверьте по смыслу и допишите в data/curated/homographs.json`);
    }
    // в наших текстах встречаются оба ударения: слово само по себе ничего не говорит, смотрим на соседей
    if (around && (homographs[word]?.length ?? 0) > 1) {
      count('Места, где ударение выбрано по соседним словам');
      seenContexts.add(`${word} ${ours} ${around}`);
      if (!contexts[word]?.[ours]?.includes(around)) {
        const list = ((newContexts[word] ??= {})[ours] ??= []);
        if (!list.includes(around)) {
          list.push(around);
          bad(where, `«${around}»: ударение в «${word}» на ${ours}-й гласной, а бывает и другое. Проверьте по смыслу и допишите в data/curated/homographs.json, раздел contexts`);
        }
      }
    }
  }
}
/** Слово с соседями: «і мае адзін». */
function aroundOf(words: string[], i: number): string {
  return words.slice(Math.max(0, i - 1), i + 2).join(' ').toLowerCase();
}
const lexicon: Lexicon = { has: (w) => known.has(w) };
const LINT = { lexicon, requireKnown: true, novy: novyLists() } as const;

const NOT_OURS = /[ищъїєИЩЪЇЄ]/;
const MIXED = /\p{Script=Latin}\p{Script=Cyrillic}|\p{Script=Cyrillic}\p{Script=Latin}/u;
/** Беларусское слово в русском тексте; отдельные буквы («буква ў») — не ошибка. */
const BE_ONLY = /\p{Script=Cyrillic}[іўґ]|[іўґ]\p{Script=Cyrillic}|\p{Script=Cyrillic}’\p{Script=Cyrillic}/iu;
const WORD = /[\p{Script=Cyrillic}’]+(?:-[\p{Script=Cyrillic}’]+)*/gu;

/** Скрыть части строки точками, не сдвигая остальное: пробел выглядел бы как соседство слов («а у» → «а ў»). */
function blank(t: string, pairs: number[] | undefined): string {
  let out = t;
  for (let i = 0; i + 1 < (pairs?.length ?? 0); i += 2) out = out.slice(0, pairs![i]) + '·'.repeat(pairs![i + 1]! - pairs![i]!) + out.slice(pairs![i + 1]);
  return out;
}
/** Оставить только указанные части, остальное скрыть точками. */
function only(t: string, pairs: number[]): string {
  let out = '·'.repeat(t.length);
  for (let i = 0; i + 1 < pairs.length; i += 2) out = out.slice(0, pairs[i]) + t.slice(pairs[i], pairs[i + 1]) + out.slice(pairs[i + 1]);
  return out;
}

/** Беларусский текст: буквы, словарь, у/ў, не/ня. */
function lintBe(text: string, where: string, stressOf?: (index: number, word: string) => number): void {
  for (const is of lintText(text, LINT)) {
    // слово, разбитое дефисами на склады или части: проверяется слитно
    if (is.word.includes('-') && (known.has(is.word.toLowerCase().split('-').join('')) || is.word.split('-').every((w) => known.has(w.toLowerCase())))) continue;
    bad(where, `${is.code} «${is.word}»${is.suggestion ? ` → ${is.suggestion}` : ''}`);
  }
  if (!stressOf) return;
  let from = 0;
  const at = (w: string) => {
    const i = text.indexOf(w, from);
    return stressOf(i, w);
  };
  for (const i of checkNeNya(text, (w) => ((from = 0), at(w)))) bad(where, `«${i.found} ${i.next}» → ${i.expected}`);
}

/** Строка с ударениями из данных курса. */
function checkBt(v: Bt, lang: 'be' | 'ru', where: string): void {
  const hidden = [...(v.f ?? []), ...(v.x ?? [])];
  if (lang === 'ru') {
    count('Русские строки с разметкой');
    if (BE_ONLY.test(blank(blank(v.t, v.b), hidden))) bad(where, `в русском тексте беларусские буквы без разметки: «${v.t.slice(0, 80)}»`);
    if (!v.b?.length) return;
  } else count('Беларусские строки уроков, заданий, объяснений и текстов');
  const text = blank(lang === 'ru' ? only(v.t, v.b!) : v.t, hidden);
  const stressAt = (start: number, w: string): number => {
    let n = 0;
    for (let i = 0; i < w.length; i++) {
      if (isVowel(w[i]!)) n++;
      if (v.s.includes(start + i)) return n;
    }
    return 0;
  };
  lintBe(text, where, stressAt);
  const all = [...text.matchAll(WORD)];
  const plain = all.map((m) => m[0]);
  for (const [i, m] of all.entries()) {
    count('Беларусские слова в них');
    const w = m[0];
    const vowels = [...w].filter(isVowel).length;
    if (vowels < 2) continue;
    // «ё» всегда под ударением; служебные слова без своего ударения (§ 94) собираются отдельно
    const ours = stressAt(m.index, w) || [...w].filter(isVowel).findIndex((c) => /ё/i.test(c)) + 1;
    if (ours) {
      if (!w.includes('-')) checkStress(w, ours, where, aroundOf(plain, i));
      continue;
    }
    unstressed.set(w.toLowerCase(), (unstressed.get(w.toLowerCase()) ?? 0) + 1);
  }
}
const unstressed = new Map<string, number>();
/** Служебные слова, которые по § 94 читаются слитно со следующим и своего ударения не имеют. */
const CLITICS = new Set(['перад', 'цераз', 'дзеля', 'але']);

/** Строки интерфейса: одиночные буквы и окончания в пояснениях («-ы», «к, г, х») — не слова. */
const uiText = (s: string) => s.replace(/\{[^}]*\}/g, ' ').replace(/«[^»]{1,3}»/g, ' ').replace(/(^|[\s,(])-[а-яёіўґ]{1,3}(?![\p{L}])/gu, '$1').replace(/(^|[\s,(])(?![ізуўа]\s\p{L})[а-яёіўґ](?=[\s,.)]|$)/giu, '$1');
const uiStress = read<Record<string, number>>('src/app/i18n/be.stress.json');
const uiStressOf = (_: number, w: string) => uiStress[w.toLowerCase()] ?? 0;

// ---------- уроки, задания, объяснения, тексты ----------
/** Ключи, под которыми лежат отдельные беларусские слова: каждое должно быть в словаре. */
const BE_WORDS = new Set(['also', 'antonyms', 'accepted', 'syn', 'alt', 'right', 'правильный вариант']);
/** Заведомо неверные варианты, звучание, номера заданий, формы 1918 года — не проверяются как слова. */
const SKIP = new Set(['id', 'options', 'wrong', 'say', 'spell', 'old', 'extra', 'gaps', 'forms', 'splits', 'parses', 'names', 'rule']);

function walk(v: unknown, path: string[], where: string): void {
  if (typeof v === 'string') {
    if (!/\p{Script=Cyrillic}/u.test(v)) return;
    const key = path.at(-1) ?? '';
    if (path.includes('ru')) {
      count('Русские переводы');
      if (BE_ONLY.test(v)) bad(where, `в русском переводе беларусские буквы: «${v.slice(0, 80)}»`);
      if (MIXED.test(v)) bad(where, `латинская буква в русском слове: «${v.slice(0, 80)}»`);
    } else if (key === 'be') lintBe(uiText(v), where, uiStressOf);
    else if (BE_WORDS.has(key) && !path.includes('gaps') && !path.includes('splits')) {
      count('Отдельные слова и формы');
      lintBe(v, where);
    } else if (!SKIP.has(key) && !path.includes('gaps') && !path.includes('splits') && key !== 'words') bad(where, `строка без проверки (ключ ${key}): «${v.slice(0, 60)}»`);
    return;
  }
  if (Array.isArray(v)) return v.forEach((x) => walk(x, path, where));
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  if (typeof o.t === 'string' && Array.isArray(o.s)) {
    const lang = [...path].reverse().find((p) => p === 'be' || p === 'ru') === 'ru' ? 'ru' : 'be';
    return checkBt(o as unknown as Bt, lang, where);
  }
  const here = typeof o.id === 'string' ? `${where} ${o.id}` : where;
  // варианты ответа: словом быть обязан только правильный
  if (Array.isArray(o.options) && typeof o.answer === 'number' && typeof o.options[o.answer] === 'string') walk(o.options[o.answer], [...path, 'правильный вариант'], here);
  for (const [k, x] of Object.entries(o)) walk(x, [...path, k], /^[A-Z]+-\d+/.test(k) ? `${here} ${k}` : here);
}
const lessons = readdirSync(resolve(ROOT, 'public/data/course')).filter((f) => f.endsWith('.json'));
for (const f of ['practice.json', 'explain.json', 'texts.json', ...lessons.map((x) => `course/${x}`)]) walk(read(`public/data/${f}`), [], f);

for (const [w, n] of unstressed) if (!CLITICS.has(w)) bad('ударения', `«${w}» без ударения (${n})`);

// ---------- учебник 1918 года: старое написание, проверяются только буквы ----------
for (const [n, text] of Object.entries(read<Record<string, string>>('public/data/original.json'))) {
  count('Параграфы учебника 1918 года');
  for (const w of String(text).match(/[\p{L}’-]+/gu) ?? []) if (NOT_OURS.test(w) || MIXED.test(w)) bad(`original.json § ${n}`, `буква не из беларусской азбуки: «${w}»`);
}

// ---------- словарь приложения ----------
{
  const raw = readFileSync(resolve(ROOT, 'public/data/dict/words.json'), 'utf8');
  for (const [w] of raw.matchAll(/[\p{Script=Cyrillic}’]+/gu)) {
    count('Слова и основы словаря');
    if (NOT_OURS.test(w)) bad('dict/words.json', `буква не из беларусской азбуки: «${w}»`);
  }
}

// ---------- «напиши по-беларусски»: второй верный ответ ----------
{
  const engine = new DictEngine(read('public/data/dict/words.json'), read('public/data/dict/patterns.json'), read<{ words: InfoMap }>('public/data/dict/info.json').words);
  const not = readSynonyms().not;
  const byRu = new Map<string, Array<{ lemma: string; ru: string }>>();
  for (const h of engine.words())
    for (const ru of h.info?.ru ?? []) {
      const k = bareRu(ru);
      byRu.set(k, [...(byRu.get(k) ?? []), { lemma: h.lemma, ru }]);
    }
  for (const f of lessons.filter((x) => /^s\d/.test(x)))
    for (const w of read<SectionData>(`public/data/course/${f}`).words) {
      if (w.be.t.includes(' ')) continue;
      count('Слова курса, у которых просмотрены синонимы');
      const ok = new Set([w.be.t, ...w.alt, ...(w.syn ?? []), ...(not[w.id] ?? [])].map((x) => x.toLowerCase()));
      const ask = w.ru[0]!;
      // «замок (крепость)» — уточнение уже отличает слово от остальных; «печь» без уточнения — нет
      const same = (byRu.get(bareRu(ask)) ?? []).filter((x) => !ok.has(x.lemma.toLowerCase()) && (ask.includes('(') ? x.ru === ask : true));
      for (const l of new Set(same.map((x) => x.lemma))) bad(`${f} ${w.id}`, `«${ask}» — это и «${l}»: впишите его в data/curated/course-synonyms.json (also — засчитывать, not — нет)`);
    }
}

// ---------- интерфейс ----------
for (const [w, s] of Object.entries(uiStress)) if (s) checkStress(w, s, 'интерфейс');
for (const s of allBeStrings()) {
  count('Беларусские строки интерфейса');
  lintBe(uiText(s), `интерфейс «${s.slice(0, 40)}»`, uiStressOf);
  // ударение в интерфейсе — одно на слово, поэтому и здесь смотрим на соседей
  const plain = uiText(s).match(WORD) ?? [];
  for (const [i, w] of plain.entries()) if (uiStressOf(0, w)) checkStress(w, uiStressOf(0, w), `интерфейс «${s.slice(0, 40)}»`, aroundOf(plain, i));
}
for (const [w, by] of Object.entries(contexts)) for (const [n, list] of Object.entries(by)) for (const a of list) if (!seenContexts.has(`${w} ${n} ${a}`)) bad('homographs.json', `«${a}» (${n}-я гласная) в текстах больше нет: удалите строку`);
if (process.argv.includes('--contexts')) console.log(JSON.stringify(newContexts, null, 1));
for (const [k, s] of Object.entries(read<Record<string, string>>('src/app/i18n/ru.json'))) {
  count('Русские строки интерфейса');
  if (BE_ONLY.test(s.replace(/«[^»]*»|-\p{Script=Cyrillic}+/gu, ' '))) bad(`ru.json ${k}`, `беларусские буквы в русской строке: «${s.slice(0, 80)}»`);
}

// ---------- надписи в коде мимо локализации ----------
const hard: string[] = [];
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(resolve(dir, f.name)) : /\.tsx?$/.test(f.name) ? [resolve(dir, f.name)] : []));
for (const f of files(resolve(ROOT, 'src/app'))) {
  count('Файлы экранов');
  const code = readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  code.split('\n').forEach((line, i) => {
    // регулярные выражения и отдельные буквы — не надписи
    const text = line.replace(/\/(?:\\.|\[[^\]]*\]|[^/\n\\])+\/[a-z]*/g, ' ').match(/\p{Script=Cyrillic}{3,}/gu)?.filter((w) => ![...w].every(isVowel));
    if (text?.length) hard.push(`${relative(ROOT, f).split('\\').join('/')}:${i + 1} — ${text.join(' ')}`);
  });
}

for (const h of hard) bad('надпись в коде', h);

// ---------- итог ----------
const lines = [
  '# Проверка беларусского языка в готовом приложении',
  '',
  'Создаёт `npm run lint`. Проверяется то, что видит ученик: уроки, задания, объяснения, тексты, словарь и интерфейс.',
  '',
  '| Что проверено | Сколько |',
  '|---|---|',
  ...Object.entries(counts).map(([k, n]) => `| ${k} | ${n} |`),
  '',
  `Ошибок: ${problems.length}.`,
  '',
  ...problems.map((p) => `- ${p.where}: ${p.what}`),
];
writeFileSync(resolve(ensureDir(P.reports), 'lint-app.md'), lines.join('\n') + '\n');
for (const [k, n] of Object.entries(counts)) console.log(`${k}: ${n}`);
console.log(`Ошибок: ${problems.length}`);
for (const p of problems.slice(0, 40)) console.log(`  ${p.where}: ${p.what}`);
if (problems.length) process.exitCode = 1;
