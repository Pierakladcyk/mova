/**
 * Разметка учебных текстов в исходниках курса.
 *   «+» после гласной — ударение (как в грамматической базе): «дзя+куй».
 *   [[…]]  — беларусский фрагмент внутри русского текста: [[калі+ ла+ска]].
 *   ((…))  — слово, разбитое дефисами на склады или части: ((стра-ха+)); проверяется слитное слово.
 *   {{…}}  — буквы и звуки, не слова: {{ы}}, {{[йа]}}; {{!…}} — небеларусское ({{!и}}, {{!щ}}).
 *   «~» перед словом — служебное слово без своего ударения (§ 94): «~перад на+мі», «~цераз ха+ту».
 * Всё остальное — текст на языке строки (be или ru).
 */
import type { Bt } from './types.ts';
import { isVowel, APOSTROPHE, canon } from '../text/normalize.ts';

export type SegKind = 'plain' | 'be' | 'split' | 'letters' | 'foreign';

export interface MarkedToken {
  /** Слово без «+», как в тексте (с дефисом, если это слово с дефисом). */
  w: string;
  /** Начало в Bt.t. */
  start: number;
  /** Номера ударных гласных внутри слова (1 — первая гласная). */
  stress: number[];
  /** Слово разбито на склады — проверять слитное написание. */
  split: boolean;
  /** Служебное слово без своего ударения («~перад»): знак ударения не нужен. */
  clitic?: boolean;
}

export interface ParsedMarked {
  bt: Bt;
  /** Беларусские слова для проверки (словарь, ударение). */
  tokens: MarkedToken[];
  /** Текст для линтера: беларусские части, склады слиты, буквы и чужие фрагменты убраны. */
  lintParts: string[];
  /** Русские части (для проверки, что в них не осталось беларусских слов без разметки). */
  ruParts: string[];
  letters: string[];
  errors: string[];
}

const MARK = /\[\[(.+?)\]\]|\(\((.+?)\)\)|\{\{(!?)(.+?)\}\}/g;
const WORD = /~?[\p{Script=Cyrillic}’+-]+/gu;

function vowelCount(w: string): number {
  let n = 0;
  for (const ch of w) if (isVowel(ch)) n++;
  return n;
}

/** Разбор строки с разметкой. `lang` — язык самой строки. */
export function parseMarked(src: string, lang: 'be' | 'ru'): ParsedMarked {
  const errors: string[] = [];
  const text = canon(src).split("'").join(APOSTROPHE);
  const segs: Array<{ kind: SegKind; s: string }> = [];
  let last = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > last) segs.push({ kind: 'plain', s: text.slice(last, m.index) });
    if (m[1] !== undefined) segs.push({ kind: 'be', s: m[1] });
    else if (m[2] !== undefined) segs.push({ kind: 'split', s: m[2] });
    else segs.push({ kind: m[3] === '!' ? 'foreign' : 'letters', s: m[4]! });
    last = m.index + m[0].length;
  }
  if (last < text.length) segs.push({ kind: 'plain', s: text.slice(last) });

  let t = '';
  const s: number[] = [];
  const tokens: MarkedToken[] = [];
  const lintParts: string[] = [];
  const ruParts: string[] = [];
  const letters: string[] = [];
  const foreign: number[] = [];
  const beParts: number[] = [];
  const notWords: number[] = [];

  for (const seg of segs) {
    const isBe = seg.kind === 'be' || seg.kind === 'split' || (seg.kind === 'plain' && lang === 'be');
    if (!isBe) {
      if (seg.s.includes('+')) errors.push(`знак «+» вне беларусского текста: «${seg.s}»`);
      if (/[\[\]{}()]{2}/.test(seg.s)) errors.push(`незакрытая разметка: «${seg.s}»`);
      if (seg.kind === 'plain') ruParts.push(seg.s);
      if (seg.kind === 'letters') {
        letters.push(seg.s);
        if (/\p{L}/u.test(seg.s)) notWords.push(t.length, t.length + seg.s.length);
      }
      if (seg.kind === 'foreign') foreign.push(t.length, t.length + seg.s.length);
      t += seg.s;
      continue;
    }
    if (/\[\[|\]\]|\{\{|\}\}|\(\(|\)\)/.test(seg.s)) errors.push(`незакрытая разметка: «${seg.s}»`);
    // токены со знаком «+»
    const base = t.length;
    let plain = '';
    let pos = 0;
    for (const m of seg.s.matchAll(WORD)) {
      plain += seg.s.slice(pos, m.index);
      pos = m.index + m[0].length;
      const raw = m[0];
      const start = base + plain.length;
      let w = '';
      const stress: number[] = [];
      let v = 0;
      const clitic = raw.startsWith('~');
      for (const ch of clitic ? raw.slice(1) : raw) {
        if (ch === '+') {
          const prev = w[w.length - 1];
          if (!prev || !isVowel(prev)) errors.push(`«+» не после гласной: «${raw}»`);
          else {
            stress.push(v);
            if (prev.toLowerCase() !== 'ё' && vowelCount(w.replace(/-/g, '')) >= 1) s.push(start + w.length - 1);
          }
          continue;
        }
        if (isVowel(ch)) v++;
        w += ch;
      }
      plain += w;
      if (w.replace(/[-’]/g, '').length === 0) continue;
      if (clitic && stress.length) errors.push(`у служебного слова «~${w}» не бывает ударения`);
      tokens.push({ w, start, stress, split: seg.kind === 'split', ...(clitic ? { clitic: true } : {}) });
    }
    plain += seg.s.slice(pos);
    if (plain.includes('~')) errors.push(`«~» не перед словом: «${seg.s}»`);
    if (lang === 'ru' && plain) beParts.push(t.length, t.length + plain.length);
    t += plain;
    lintParts.push(seg.kind === 'split' ? plain.replace(/-/g, '') : plain);
  }

  // знаки над односложными словами не ставим (и в интерфейсе их нет)
  const finalS = s.filter((i) => {
    const tok = tokens.find((k) => i >= k.start && i < k.start + k.w.length);
    if (!tok) return false;
    const parts = tok.split ? [tok.w.replace(/-/g, '')] : [tok.w];
    return parts.some((p) => vowelCount(p) >= 2);
  });
  const bt: Bt = { t, s: [...new Set(finalS)].sort((a, b) => a - b), ...(foreign.length ? { f: foreign } : {}), ...(beParts.length ? { b: beParts } : {}), ...(notWords.length ? { x: notWords } : {}) };
  return { bt, tokens, lintParts, ruParts, letters, errors };
}

/** Простой текст → Bt без ударений (для строк, где ударение не нужно). */
export function plainBt(t: string): Bt {
  return { t, s: [] };
}
