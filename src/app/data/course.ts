/**
 * Загрузка учебных данных из public/data (их пишет `npm run course`). Данные отдельно от кода:
 * сервис-воркер кэширует их вместе с приложением, поэтому уроки работают офлайн.
 */
import { useEffect, useState } from 'react';
import type { CourseIndex, CourseIndexEntry, PracticeData, SectionData, RuleExplain, TextsData } from '../../core/course/types.ts';
import type { DayWord } from '../../core/dictionary/day-word.ts';
import { levelTestId } from '../../core/course/compose.ts';
import { levelReady } from '../../core/course/placement.ts';

const cache = new Map<string, Promise<unknown>>();

function getJson<T>(path: string): Promise<T> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p as Promise<T>;
}

export const sectionFile = (n: number) => `data/course/s${String(n).padStart(2, '0')}.json`;
export const loadIndex = () => getJson<CourseIndex>('data/course/index.json');
export const loadSection = (n: number) => getJson<SectionData>(sectionFile(n));
/** Данные дополнительных видов заданий: примеры к правилам, таблицы форм, темы, картинки. */
export const loadPractice = () => getJson<PracticeData>('data/practice.json');
/** Текст учебника 1918 г. по параграфам (черновик, со сканом не сверен) — для свёрнутого блока в справочнике. */
export const loadOriginal = () => getJson<Record<string, string>>('data/original.json');
/** Тексты для чтения с подсказками к каждому слову. */
export const loadTexts = () => getJson<TextsData>('data/texts.json');
/** «Слово дня» (выбирает сборка словаря). */
export const loadDayWords = () => getJson<DayWord[]>('data/day-words.json');
export const loadExplain = () => getJson<Record<string, RuleExplain>>('data/explain.json');

export async function loadReadySections(): Promise<SectionData[]> {
  const idx = await loadIndex();
  return Promise.all(idx.sections.filter((s) => s.ready).map((s) => loadSection(s.n)));
}

/** Итоговое повторение раздела — последний «урок» каждого раздела. */
export const reviewLessonId = (n: number) => `${n}-R`;

/** Первый непройденный урок в открытых разделах; после всех разделов уровня — его контрольная. */
export function currentLesson(sections: CourseIndexEntry[], done: Record<string, unknown>, completed: number[]): string | undefined {
  let prev: string | undefined;
  for (const s of sections) {
    // перешли на новый уровень: сначала контрольная предыдущего
    if (prev && s.level !== prev && levelReady(sections, prev) && !done[levelTestId(prev)]) return levelTestId(prev);
    prev = s.level;
    if (!s.ready) return undefined;
    if (s.n > 1 && !completed.includes(s.n - 1)) return undefined;
    const ids = [...s.lessons.map((l) => l.id), reviewLessonId(s.n)];
    const next = ids.find((id) => !done[id]);
    if (next) return next;
  }
  if (prev && levelReady(sections, prev) && !done[levelTestId(prev)]) return levelTestId(prev);
  return undefined;
}

export function useData<T>(load: () => Promise<T>, deps: unknown[]): { data?: T; error?: string } {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setState({ data }),
      (e: unknown) => alive && setState({ error: String(e) }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
