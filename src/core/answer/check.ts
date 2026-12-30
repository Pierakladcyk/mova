/**
 * Проверка ответа ученика.
 * Не учитываются: регистр, лишние пробелы, вид апострофа, знаки ударения (кроме заданий на ударение).
 * Учитываются как орфография: е/ё, і/ы, у/ў, ь, апостроф — ошибка в них есть ошибка.
 * Опечатку (одна случайная буква) отличаем от орфографической ошибки с правилом учебника.
 */
import { searchKey, APOSTROPHE } from '../text/normalize.ts';

export type Verdict = 'correct' | 'typo' | 'wrong';

export interface CheckResult {
  verdict: Verdict;
  /** Правильный ответ, ближайший к ответу ученика. */
  expected: string;
  /** ID правила учебника, если ошибка — нарушение конкретного правила. */
  rule?: string;
  /** Подсказки о буквах, которых нет в беларусском алфавите. */
  letterHints: Array<'и' | 'щ' | 'ъ'>;
}

export interface CheckOptions {
  /** Задание на ударение: тогда знак ударения сравнивается. */
  stressTask?: boolean;
  /** В тренажёре слов явную опечатку можно засчитать с пометкой (в орфографии — нет). */
  allowTypo?: boolean;
}

export function letterHints(input: string): CheckResult['letterHints'] {
  const out: CheckResult['letterHints'] = [];
  const low = input.toLowerCase();
  if (low.includes('и')) out.push('и');
  if (low.includes('щ')) out.push('щ');
  if (low.includes('ъ')) out.push('ъ');
  return out;
}

function key(s: string, stressTask: boolean): string {
  if (stressTask) return s.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ').replace(/['ʼ‘`]/g, APOSTROPHE);
  return searchKey(s);
}

/** Расстояние Дамерау–Левенштейна (оптимальное выравнивание строк). */
export function editDistance(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[A.length]![B.length]!;
}

/** Разделительный знак внутри слова: ь или апостроф перед йотированной. */
const SEPARATOR = /[ь’](?=[яеёюі])/;

/** Какое правило нарушено: сравниваем ответ с правильным после «прощения» одной орфографической черты. */
export function ruleOfError(user: string, expected: string): string | undefined {
  const u = user;
  const e = expected;
  if (u === e) return undefined;
  // буквы не из беларусской азбуки (§ 7): и → і/ы, щ → шч, ъ → апостроф
  if (/[ищъ]/.test(u)) return 'GRAPH-01';
  const same = (f: (s: string) => string) => f(u) === f(e);
  // разделительные ь и апостроф перед я, е, ё, ю, і (§ 7): «зьявіцца», но «аб’явіць»
  if (same((s) => s.replace(/[ь’](?=[яеёюі])/g, ''))) return SEPARATOR.exec(e)?.[0] === 'ь' || (!SEPARATOR.test(e) && SEPARATOR.exec(u)?.[0] === 'ь') ? 'GRAPH-05' : 'GRAPH-06';
  if (same((s) => s.replace(/ь/g, ''))) return /[зсцн]ь?[зсцнлбвмпф]/.test(e) ? 'ORTH-19' : 'GRAPH-04';
  if (same((s) => s.replace(/ў/g, 'у'))) return 'ORTH-27';
  if (same((s) => s.replace(/ё/g, 'е'))) return 'GRAPH-02';
  if (same((s) => s.replace(new RegExp(APOSTROPHE, 'g'), ''))) return 'GRAPH-06';
  if (same((s) => s.replace(/(?<=[жчшр])ы/g, 'і'))) return 'GRAPH-09';
  if (same((s) => s.replace(/[оа]/g, 'а'))) return 'ORTH-02';
  if (same((s) => s.replace(/[эа]/g, 'а'))) return 'ORTH-03';
  if (same((s) => s.replace(/[ея]/g, 'е'))) return 'ORTH-04';
  return undefined;
}

export function checkAnswer(input: string, accepted: string[], opts: CheckOptions = {}): CheckResult {
  const stressTask = !!opts.stressTask;
  const letters = letterHints(input);
  const u = key(input, stressTask);
  const keys = accepted.map((a) => key(a, stressTask));
  const exact = keys.indexOf(u);
  if (exact >= 0) return { verdict: 'correct', expected: accepted[exact]!, letterHints: letters };
  // ближайший правильный ответ
  let best = 0;
  let bestD = Infinity;
  keys.forEach((k, i) => {
    const dd = editDistance(u, k);
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  });
  const expected = accepted[best]!;
  const rule = ruleOfError(u, keys[best]!);
  if (!rule && bestD === 1 && opts.allowTypo && keys[best]!.length >= 4) return { verdict: 'typo', expected, letterHints: letters };
  return { verdict: 'wrong', expected, letterHints: letters, ...(rule ? { rule } : {}) };
}

/**
 * Набрано ли другое настоящее слово. «Ка́са» вместо «ка́ша» отличается одной буквой, но это не опечатка,
 * а другое слово; «кні́гу» вместо «кні́га» — форма того же слова, то есть опечатка. typed — начальные формы набранного.
 */
export const isAnotherWord = (typed: string[], target: string): boolean => typed.length > 0 && !typed.includes(target);
