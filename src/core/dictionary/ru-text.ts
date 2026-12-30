/**
 * Переводы всех слов словаря одной строкой: строка на статью в том же порядке, что в words.json,
 * внутри — «перевод/второй перевод»; пустая — перевода нет. Отдельные строки вырезаются, только когда нужны:
 * так сто с лишним тысяч переводов занимают мало памяти, а поиск — это один проход по тексту.
 */
import { searchKey } from '../text/normalize.ts';

export interface PackedRu {
  v: number;
  t: string;
}

/** Русское слово для сравнения: без регистра и ударений, «ё» как «е». */
export const ruKey = (s: string): string => searchKey(s).replace(/ё/g, 'е');
export const ruWords = (s: string): string[] => ruKey(s).match(/[\p{L}-]+/gu) ?? [];

/**
 * Насколько перевод подходит к запросу: 900 — он и есть (пояснение в скобках не мешает: «лук (оружие)»),
 * 600 — начинается с запроса, 500 — в нём есть все слова запроса, 400 — слова с такими началами.
 */
export function ruScore(q: string, words: string[], keys: string[], keyWords: string[]): number {
  if (keys.some((k) => k === q || k.startsWith(`${q} (`))) return 900;
  if (keys.some((k) => k.startsWith(q))) return 600;
  if (words.every((w) => keyWords.includes(w))) return 500;
  return words.every((w) => keyWords.some((x) => x.startsWith(w))) ? 400 : 0;
}

const isLetter = (ch: string | undefined): boolean => ch !== undefined && ((ch >= 'а' && ch <= 'я') || ch === '-');

export class RuText {
  private readonly start: Int32Array;
  private low: string | null = null;

  constructor(private readonly text: string) {
    let n = 1;
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
    this.start = new Int32Array(n + 1);
    let row = 1;
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) this.start[row++] = i + 1;
    this.start[n] = text.length + 1;
  }

  /** Сколько строк: столько же, сколько статей. */
  get size(): number {
    return this.start.length - 1;
  }

  /** Перевод статьи как он записан: «дом/здание»; пустая строка — перевода нет. */
  line(row: number): string {
    return this.text.slice(this.start[row]!, this.start[row + 1]! - 1);
  }
  get(row: number): string[] | undefined {
    const s = this.line(row);
    return s ? s.split('/') : undefined;
  }

  /** Тот же текст для поиска: буква в букву на тех же местах. */
  private lower(): string {
    return (this.low ??= this.text.toLowerCase().replace(/ё/g, 'е'));
  }

  /** Статьи, где есть слово с таким началом: номер строки и её текст для сравнения. */
  private *rowsWith(word: string): Generator<[number, string]> {
    const low = this.lower();
    let row = 0;
    for (let i = low.indexOf(word); i >= 0; ) {
      if (isLetter(low[i - 1])) {
        i = low.indexOf(word, i + 1);
        continue;
      }
      while (this.start[row + 1]! <= i) row++;
      const end = this.start[row + 1]! - 1;
      yield [row, low.slice(this.start[row]!, end)];
      i = low.indexOf(word, end);
    }
  }

  /** Поиск по переводу: строка статьи → насколько подходит (ruScore). Один-два знака ищутся только как целый перевод. */
  find(query: string): Map<number, number> {
    const q = ruKey(query);
    const words = ruWords(query);
    const out = new Map<number, number>();
    if (!words.length) return out;
    const longest = words.reduce((a, b) => (b.length > a.length ? b : a));
    for (const [row, s] of this.rowsWith(longest)) {
      const keys = s.split('/');
      const score = ruScore(q, words, keys, q.length < 3 ? [] : ruWords(s));
      if (score && (q.length > 2 || score === 900)) out.set(row, score);
    }
    return out;
  }

  /** Статьи с точно таким же переводом (одним из). */
  same(keys: ReadonlySet<string>): number[] {
    const out = new Set<number>();
    for (const k of keys) {
      const first = ruWords(k)[0];
      if (first) for (const [row, s] of this.rowsWith(first)) if (s.split('/').includes(k)) out.add(row);
    }
    return [...out].sort((a, b) => a - b);
  }
}

/** Переводы статей в порядке строк словаря → файл ru.json. */
export const packRu = (lines: string[]): PackedRu => ({ v: 1, t: lines.join('\n') });
