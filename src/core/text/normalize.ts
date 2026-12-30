/**
 * Нормализация текста для всех данных проекта.
 * Канон: NFC, апостроф U+2019 (’), ударение — только отдельным полем (в строках его нет).
 */

export const APOSTROPHE = String.fromCharCode(0x2019);
/** Все виды апострофа, встречающиеся в источниках и при вводе: ' ʼ ʹ ‘ ` ´ ′ */
const APOSTROPHE_VARIANTS = new RegExp('[' + [0x27, 0x2bc, 0x2b9, 0x2018, 0x60, 0xb4, 0x2032].map((c) => String.fromCharCode(c)).join('') + ']', 'g');
/** Комбинируемый знак ударения. */
export const COMBINING_ACUTE = String.fromCharCode(0x301);

export const BE_LOWER = 'абвгґдеёжзійклмнопрстуўфхцчшыьэюя';
export const BE_VOWELS = 'аеёіоуыэюя';
const VOWEL_SET = new Set(BE_VOWELS.split(''));

export function isVowel(ch: string): boolean {
  return VOWEL_SET.has(ch.toLowerCase());
}

/** NFC + канонический апостроф. Ударения не трогает. */
export function canon(s: string): string {
  return s.normalize('NFC').replace(APOSTROPHE_VARIANTS, APOSTROPHE);
}

/** Убирает знаки ударения (U+0301 и «+» из грамматической базы). */
export function stripStress(s: string): string {
  return s.normalize('NFD').split(COMBINING_ACUTE).join('').normalize('NFC').split('+').join('');
}

/**
 * Ключ для поиска и сравнения ответов: нижний регистр, без ударения,
 * один апостроф, без лишних пробелов. Ё/е, і/ы, у/ў, ь НЕ сливаются — это орфография.
 */
export function searchKey(s: string): string {
  return canon(stripStress(s)).toLowerCase().trim().replace(/\s+/g, ' ');
}

/** Ключ, в котором начальное «ў» = «у» (варианты после гласного). */
export function searchKeyU(s: string): string {
  const k = searchKey(s);
  return k.startsWith('ў') ? 'у' + k.slice(1) : k;
}

/** Число гласных в слове (без учёта ударений). */
export function countVowels(s: string): number {
  let n = 0;
  for (const ch of stripStress(s)) if (isVowel(ch)) n++;
  return n;
}

/**
 * Ставит ударение на гласную номер `vowelIndex` (1 — первая гласная).
 * Возвращает строку с U+0301 (только для показа и отчётов; в данных ударение хранится отдельно).
 * Над «ё» знак не ставится: она и так ударная.
 */
export function withStressMark(word: string, vowelIndex: number): string {
  let n = 0;
  let out = '';
  for (const ch of word) {
    out += ch;
    if (isVowel(ch)) {
      n++;
      if (n === vowelIndex && ch.toLowerCase() !== 'ё') out += COMBINING_ACUTE;
    }
  }
  return out;
}

/**
 * Номер ударной гласной из записи грамматической базы («вада+» → 2: «+» стоит после ударной).
 * Если «+» несколько (сложные слова), возвращает все номера.
 */
export function stressFromPlus(marked: string): number[] {
  const res: number[] = [];
  let n = 0;
  for (const ch of marked) {
    if (ch === '+') {
      if (n > 0) res.push(n);
      continue;
    }
    if (isVowel(ch)) n++;
  }
  return res;
}
