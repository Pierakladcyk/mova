/**
 * Где у задания мог бы оказаться второй верный ответ:
 *   — «напиши по-беларусски»: слова словаря с тем же переводом (data/curated/course-synonyms.json, проверены по одному);
 *   — «собери предложение»: чужая плитка, с которой тоже выходит верный перевод («У нас ёсць дом» и плитка «хата»).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { sentencesOf, tokensOf, type Sentence } from '../core/course/practice.ts';
import type { PracticeData, SectionData } from '../core/course/types.ts';
import { parseList } from './dict-info.ts';
import { P } from './paths.ts';

export interface Synonyms {
  /** Слово курса → слова словаря, которые тоже засчитываются. */
  also: Record<string, string[]>;
  /** Перевод совпадает, а смысл другой: посмотрели и не засчитываем. */
  not: Record<string, string[]>;
}
export const readSynonyms = (): Synonyms => JSON.parse(readFileSync(resolve(P.curated, 'course-synonyms.json'), 'utf8')) as Synonyms;

/** Русский перевод без уточнения в скобках. */
export const bareRu = (s: string): string => s.toLowerCase().replace(/ё/g, 'е').replace(/\s*\([^)]*\)/g, '').trim();

/** Переводы всех слов приложения: списки словаря и слова курса. */
export function translations(sections: SectionData[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (be: string, ru: string[]) => {
    const k = be.toLowerCase();
    const s = out.get(k) ?? new Set<string>();
    for (const r of ru) s.add(bareRu(r));
    out.set(k, s);
  };
  const dir = resolve(P.curated, 'dict');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.txt'))) for (const it of parseList(f, readFileSync(resolve(dir, f), 'utf8')).items) if (!it.bare) add(it.lemma, it.ru);
  for (const s of sections) for (const w of s.words) add(w.be.t, w.ru);
  return out;
}

/** Похожи ли русские слова так, что это формы одного слова: «облако» — «облака», «играть» — «играют». */
export function sameStem(a: string, b: string): boolean {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n >= Math.max(3, Math.min(a.length, b.length) - 3);
}

export interface FormOf {
  lemma: string;
  /** Часть речи, падеж, число и лицо; у прилагательных и местоимений — ещё и род. */
  tag: string;
}

/**
 * Какие плитки не ставить к предложению. Беларусские: форма слова с тем же переводом в том же падеже и числе
 * («дом» — «хата») или вторая форма того же слова («дома» — «дому»). Русские: формы другого перевода слова,
 * которое есть в предложении («тучи» — «облака» у «хмары»). Другие падежи тех же слов остаются: на них и учатся.
 */
export function avoidTiles(sections: SectionData[], names: Set<string>, formsOf: (form: string) => FormOf[]): PracticeData['avoid'] {
  const ru = translations(sections);
  const list = sections.flatMap(sentencesOf);
  const last = (x: Sentence, lang: 'be' | 'ru') => tokensOf(lang === 'be' ? x.be : { t: x.ru, s: [] }, names).at(-1)!.t.toLowerCase();
  const beLast = [...new Set(list.map((x) => last(x, 'be')))].map((t) => ({ t, forms: formsOf(t) }));
  const ruLast = [...new Set(list.map((x) => last(x, 'ru')))];
  const shared = (a: string, b: string) => a === b || [...(ru.get(a) ?? [])].some((r) => ru.get(b)?.has(r));
  const out: PracticeData['avoid'] = {};
  for (const x of list) {
    const own = tokensOf(x.be, names).map((b) => b.t.toLowerCase());
    const mine = own.flatMap(formsOf);
    const be = beLast.filter(({ t, forms }) => !own.includes(t) && forms.some((f) => mine.some((m) => m.tag === f.tag && shared(m.lemma, f.lemma)))).map(({ t }) => t);
    const ownRu = tokensOf({ t: x.ru, s: [] }, names).map((b) => bareRu(b.t));
    const other = [...new Set([...own, ...mine.map((m) => m.lemma)].flatMap((l) => [...(ru.get(l) ?? [])]))].filter((r) => r.length >= 3 && !r.split(' ').some((w) => ownRu.some((o) => sameStem(o, w))));
    const rus = ruLast.filter((t) => !ownRu.includes(bareRu(t)) && other.some((r) => sameStem(r, bareRu(t))));
    if (be.length || rus.length) out[x.id] = { ...(be.length ? { be } : {}), ...(rus.length ? { ru: rus } : {}) };
  }
  return out;
}
