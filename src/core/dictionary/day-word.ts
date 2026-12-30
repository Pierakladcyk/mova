/**
 * «Слово дня»: слова, которые в белорусском и русском совсем разные (хмарачос — небоскрёб, поўня — полнолуние).
 * Их не угадать, поэтому они и интересны. Список отобран вручную (data/curated/day-words.txt), сборка словаря
 * добавляет ударение и перевод. Слово на каждый день у всех одно и то же и повторяется не раньше чем через год.
 */
import { daysBetween } from '../day.ts';
import { rng, shuffle } from '../course/generate.ts';
import type { Hit } from './engine.ts';

/** Номер статьи словаря, слово, номер ударного гласного, переводы. */
export type DayWord = [id: string, word: string, stress: number, ru: string[]];

/** Меньше нельзя: слово повторилось бы в том же году. */
export const DAY_WORDS_MIN = 366;
const START = '2026-01-01';
const VOWELS = /[аеёіоуыэюя]/gi;

/** Список из файла → готовые записи; всё, что не сошлось со словарём, — в errors. */
export function buildDayWords(source: string, byLemma: (lemma: string) => Hit[]): { list: DayWord[]; errors: string[] } {
  const errors: string[] = [];
  const list: DayWord[] = [];
  const words = source.split('\n').flatMap((line) => line.replace(/#.*/, '').split(';')).map((w) => w.trim()).filter(Boolean);
  for (const w of new Set(words)) {
    const hits = byLemma(w).filter((h) => h.info);
    const h = hits[0];
    if (!h) errors.push(`«${w}»: в словаре нет такого слова с переводом`);
    // «амаль» — и наречие, и частица, но слово и перевод те же
    else if (hits.some((x) => x.s !== h.s || String(x.info!.ru) !== String(h.info!.ru))) errors.push(`«${w}»: переводов несколько (${hits.map((x) => x.info!.ru.join('/')).join('; ')}) — для первого экрана не годится`);
    else if (h.info!.lesson) errors.push(`«${w}»: это слово курса (урок ${h.info!.lesson})`);
    else if (!h.s && (w.match(VOWELS) ?? []).length > 1) errors.push(`«${w}»: нет ударения`);
    else list.push([h.id, h.lemma, h.s, h.info!.ru]);
  }
  if (words.length !== new Set(words).size) errors.push('в списке есть повторы');
  if (list.length < DAY_WORDS_MIN) errors.push(`слов ${list.length}, а нужно не меньше ${DAY_WORDS_MIN}`);
  return { list: shuffle(list, rng(1918)), errors };
}

export function wordOfDay(list: DayWord[], day: string): DayWord | undefined {
  if (!list.length) return undefined;
  const n = daysBetween(START, day) % list.length;
  return list[n < 0 ? n + list.length : n];
}
