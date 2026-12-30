/** «Слово дня»: готовый список из public/data и выбор слова по дате. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDayWords, DAY_WORDS_MIN, wordOfDay, type DayWord } from '../src/core/dictionary/day-word.ts';
import { shiftDay } from '../src/core/day.ts';
import type { Hit } from '../src/core/dictionary/engine.ts';

const list = JSON.parse(readFileSync('public/data/day-words.json', 'utf8')) as DayWord[];
const vowels = (w: string) => (w.match(/[аеёіоуыэюя]/gi) ?? []).length;

describe('список', () => {
  it('хватает на год, слова не повторяются, у каждого есть ударение и перевод без пояснений', () => {
    expect(list.length).toBeGreaterThanOrEqual(DAY_WORDS_MIN);
    expect(new Set(list.map((x) => x[1])).size).toBe(list.length);
    for (const [id, word, stress, ru] of list) {
      expect(id, word).toMatch(/^[gw]\d/);
      expect(stress >= 1 && stress <= vowels(word), word).toBe(true);
      expect(ru.length > 0 && ru.every((r) => /^[а-яё][а-яё ,-]*$/i.test(r)), `${word}: ${ru.join('/')}`).toBe(true);
    }
  });
  it('слов курса в нём нет: они встретятся на уроках', () => {
    const course = new Set<string>();
    for (let n = 1; n <= 22; n++) for (const w of JSON.parse(readFileSync(`public/data/course/s${String(n).padStart(2, '0')}.json`, 'utf8')).words) course.add(w.be.t.toLowerCase());
    expect(course.size).toBeGreaterThan(800);
    expect(list.filter((x) => course.has(x[1].toLowerCase())).map((x) => x[1])).toEqual([]);
  });
});

describe('слово по дате', () => {
  it('весь день одно и то же, завтра — другое, за год не повторяется', () => {
    const seen = new Set<string>();
    let day = '2026-12-30';
    for (let i = 0; i < DAY_WORDS_MIN; i++) {
      seen.add(wordOfDay(list, day)![0]);
      day = shiftDay(day, 1);
    }
    expect(seen.size).toBe(DAY_WORDS_MIN);
    expect(wordOfDay(list, '2026-12-30')).toBe(wordOfDay(list, '2026-12-30'));
  });
  it('часы, переведённые в прошлое, и пустой список ничего не ломают', () => {
    expect(wordOfDay(list, '2019-02-28')).toBeDefined();
    expect(wordOfDay([], '2026-12-30')).toBeUndefined();
  });
});

it('сборка не пропускает слово без перевода, без ударения, с двумя значениями и слово курса', () => {
  const hit = (o: Partial<Hit>, ru: string[] | null, lesson?: string) => ({ id: 'g1', lemma: 'слова', s: 1, ...o, ...(ru ? { info: { ru, tier: 1, ...(lesson ? { lesson } : {}) } } : {}) }) as Hit;
  const dict: Record<string, Hit[]> = {
    добра: [hit({ lemma: 'добра', s: 1 }, ['хорошо'])],
    'без перевода': [hit({}, null)],
    'без ударения': [hit({ lemma: 'без ударения', s: 0 }, ['x'])],
    дзве: [hit({}, ['раз']), hit({ id: 'g2' }, ['два'])],
    курс: [hit({ lemma: 'курс' }, ['курс'], '1-1')],
    'и так и так': [hit({ lemma: 'и так и так' }, ['почти']), hit({ id: 'g3', lemma: 'и так и так' }, ['почти'])],
  };
  const r = buildDayWords(`# пояснение\n${Object.keys(dict).join('; ')}; добра`, (w) => dict[w] ?? []);
  expect(r.list.map((x) => x[1]).sort()).toEqual(['добра', 'и так и так']);
  expect(r.errors.length).toBe(6);
});
