/**
 * Линтер тарашкевицы: проверяет беларусский текст данных и интерфейса.
 * Слово из словаря считается верным по написанию (статус source); эвристики срабатывают только на слова,
 * которых в словаре нет.
 *
 * Написание: по умолчанию — СПРОЩАНАЕ (spelling: 'novy'): тарашкевицкие
 * слова и формы, но ассимилятивная мягкость не обозначается (снег, жыццё);
 * разделительный ь остаётся (зьява, зьезд). Словарь для этого режима —
 * формы wordlist.txt, переведённые конвертером core/convert/novy.ts. Классическое написание (сьнег, жыцьцё) —
 * ошибка «classic_spelling» с подсказкой. Режим 'classic' — для проверки самого словаря (lint-dictionary).
 */
import { APOSTROPHE, COMBINING_ACUTE, canon } from '../text/normalize.ts';
import { baseCandidates, loanCandidates } from '../convert/official-to-tarask.ts';
import { novyWord, EMPTY_LISTS, type NovyLists } from '../convert/novy.ts';

export type LintCode =
  | 'u_after_vowel' // «у» в начале слова после гласной (§ 101)
  | 'w_after_consonant' // «ў» в начале слова после согласной (§ 101)
| 'forbidden_letter' // и, щ, ъ, ї, є
  | 'latin_in_cyrillic' // латинская буква-двойник внутри кириллического слова
  | 'apostrophe_kind' // не канонический апостроф
  | 'not_nfc'
  | 'stress_in_text' // знак ударения внутри строки данных
  | 'softness_missing' // классика: з/с/ц/дз перед мягким без ь (§ 99)
  | 'gemination_missing' // классика: нн/лл/сс/зз/цц/ддз перед мягкой гласной без ь (§ 11)
  | 'apostrophe_after_zs' // з’, с’ перед я/е/ё/ю вместо разделительного ь (§ 7): з’ява → зьява
  | 'classic_spelling' // спрощанае: ь ассимилятивной мягкости (сьнег → снег, жыцьцё → жыццё)
  | 'u_after_vowel' // «у» в начале слова после гласной (§ 101)
  | 'yo_missing' // словарь знает только вариант с ё
  | 'unknown_word' // слова нет в словаре
  | 'narkam_word'; // слова нет в словаре, но есть его форма в тарашкевице

export interface LintIssue {
  code: LintCode;
  word: string;
  index: number;
  severity: 'error' | 'warning';
  suggestion?: string;
}

export interface Lexicon {
  has(lowerForm: string): boolean;
}

export interface LintOptions {
  /** Словарь для белого списка и подсказок. Без него проверяются только буквы и символы. */
  lexicon?: Lexicon;
  /** Проверять, что каждое слово есть в словаре (для учебных предложений — да). */
  requireKnown?: boolean;
  /** Разрешить знак ударения в тексте (строки для показа). */
  allowStress?: boolean;
  /** Написание: спрощанае (по умолчанию) или классическое (только для проверки самого словаря). */
  spelling?: 'novy' | 'classic';
  /** Списки исключений спрощанага напісання (data/curated/novy) — без них редкие исключения не учитываются. */
  novy?: NovyLists;
}

const FORBIDDEN = /[ищъїєИЩЪЇЄ]/;
const LATIN = /[A-Za-z]/;
const CYR = /[Ѐ-ӿ]/;
const WORD = /[\p{L}́’'-]+/gu;
const SOFT = 'еёюяіь';
const SOFTENABLE = 'бвзлмнпсфц';

function softAt(w: string, i: number): boolean {
  const c = w[i];
  const n = w[i + 1];
  if (!c || !n) return false;
  if (SOFT.includes(n)) return true;
  // цепочка только через з, с, ц: «сьцьвярдзіць», но «сплю»
  if ('зсц'.includes(c) && SOFTENABLE.includes(n)) return softAt(w, i + 1);
  return false;
}

/** Места, где по § 99 нужен ь после з, с, ц, дз. */
export function softnessSites(lower: string): number[] {
  const res: number[] = [];
  for (let i = 0; i < lower.length - 1; i++) {
    const c = lower[i]!;
    if (!'зсц'.includes(c)) continue;
    const n = lower[i + 1]!;
    if (n === 'ь') continue;
    if (n === 'д' && lower[i + 2] === 'з') {
      if (softAt(lower, i + 2)) res.push(i);
      continue;
    }
    if (SOFTENABLE.includes(n) && softAt(lower, i + 1)) res.push(i);
  }
  return res;
}

export function geminationSites(lower: string): number[] {
  const res: number[] = [];
  const rx = /(нн|лл|сс|зз|цц|ддз)(?=[еёюяі])/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(lower))) res.push(m.index);
  return res;
}

/**
 * Кандидат в тарашкевице для слова в наркамаўцы (план → плян), если он есть в словаре.
 * `novy` — словарь в спрощаным напісанні: кандидат (классический) сначала переводится в него.
 */
export function suggestTarask(word: string, lexicon: Lexicon, novy?: NovyLists): string | undefined {
  const lower = word.toLowerCase();
  // словы-запазычанні: план → плян, клас → кляса (мяккае л)
  for (const c of [...baseCandidates(lower), ...loanCandidates(lower)]) {
    const t = novy ? novyWord(c.text, novy) : c.text;
    if (t !== lower && lexicon.has(canon(t))) return t;
  }
  return undefined;
}

export function lintText(text: string, opts: LintOptions = {}): LintIssue[] {
  const issues: LintIssue[] = [];
  if (text !== text.normalize('NFC')) issues.push({ code: 'not_nfc', word: '', index: 0, severity: 'error' });
  const lex = opts.lexicon;
  const classic = opts.spelling === 'classic';
  const novy = opts.novy ?? EMPTY_LISTS;
  let prevEndsVowel = false;
  let prevEndsConsonant = false;
  let lastEnd = 0;
  for (const m of text.matchAll(WORD)) {
    const raw = m[0];
    const index = m.index ?? 0;
    const between = text.slice(lastEnd, index);
    lastEnd = index + raw.length;
    if (!CYR.test(raw)) {
      prevEndsVowel = false;
      prevEndsConsonant = false;
      continue;
    }
    const add = (code: LintCode, severity: 'error' | 'warning', suggestion?: string) =>
      issues.push({ code, word: raw, index, severity, ...(suggestion ? { suggestion } : {}) });
    if (FORBIDDEN.test(raw)) add('forbidden_letter', 'error');
    if (LATIN.test(raw)) add('latin_in_cyrillic', 'error');
    if (/['ʼ‘]/.test(raw)) add('apostrophe_kind', 'error', raw.replace(/['ʼ‘]/g, APOSTROPHE));
    if (!opts.allowStress && raw.includes(COMBINING_ACUTE)) add('stress_in_text', 'error');
    const word = canon(raw).split(COMBINING_ACUTE).join('');
    const lower = word.toLowerCase();
    const knownOne = (w: string) => !!lex && (lex.has(w) || (w.startsWith('ў') && lex.has('у' + w.slice(1))));
    // слово через дефис (па-беларуску, з-за) проверяем по частям, если целиком его в словаре нет
    const known = knownOne(lower) || (lower.includes('-') && lower.split('-').every((p) => p !== '' && knownOne(p)));
    if (/[зс]’[яеёю]/.test(lower)) add('apostrophe_after_zs', 'error', lower.replace(/([зс])’([яеёю])/g, '$1ь$2'));
    if (!known) {
      if (classic) {
        if (softnessSites(lower).length > 0) add('softness_missing', lex ? 'error' : 'warning');
        if (geminationSites(lower).length > 0) add('gemination_missing', lex ? 'error' : 'warning');
      } else {
        const fixed = novyWord(lower, novy);
        if (fixed !== lower) add('classic_spelling', 'error', fixed);
      }
      if (lex) {
        const sug = suggestTarask(lower, lex, classic ? undefined : novy);
        if (sug) add('narkam_word', 'error', sug);
        else if (lower.includes('е')) {
          const yo = [...lower.matchAll(/е/g)].map((x) => lower.slice(0, x.index) + 'ё' + lower.slice((x.index ?? 0) + 1)).find((v) => lex.has(v));
          if (yo) add('yo_missing', 'error', yo);
          else if (opts.requireKnown) add('unknown_word', 'error');
        } else if (opts.requireKnown) add('unknown_word', 'error');
      }
    }
    // § 101: «у» в начале слова после слова на гласную, без знака препинания между ними
    if (prevEndsVowel && /^\s+$/.test(between) && /^у/i.test(lower)) add('u_after_vowel', 'warning', 'ў' + word.slice(1));
    if (prevEndsConsonant && /^\s+$/.test(between) && /^ў/i.test(lower)) add('w_after_consonant', 'warning', 'у' + word.slice(1));
    prevEndsVowel = /[аеёіоуыэюя]$/i.test(word);
    prevEndsConsonant = /[бвгґджзйклмнпрстўфхцчшь’]$/i.test(word);
  }
  return issues;
}
