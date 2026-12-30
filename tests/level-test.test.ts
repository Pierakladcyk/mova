/**
 * Контрольная уровня: задания из всех разделов уровня, корректные ответы; на дорожке курса она
 * идёт сразу после последнего раздела уровня и становится текущей, когда все его уроки пройдены.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { levelTestTasks, levelTestId, LEVEL_TEST_PASS } from '../src/core/course/compose.ts';
import type { CourseIndex, SectionData } from '../src/core/course/types.ts';
import { currentLesson } from '../src/app/data/course.ts';
import { courseOrder } from '../src/app/screens/Lesson.tsx';

const indexUrl = new URL('../public/data/course/index.json', import.meta.url);
const index: CourseIndex | null = existsSync(indexUrl) ? JSON.parse(readFileSync(indexUrl, 'utf8')) : null;
const LEVELS = ['A', 'B', 'C'] as const;
const levelSections = (lv: string) => index?.sections.filter((s) => s.level === lv) ?? [];
const isReady = (lv: string) => levelSections(lv).length > 0 && levelSections(lv).every((s) => s.ready);
const loadLevel = (lv: string): SectionData[] =>
  isReady(lv) ? levelSections(lv).map((s) => JSON.parse(readFileSync(new URL(`../public/data/course/s${String(s.n).padStart(2, '0')}.json`, import.meta.url), 'utf8')) as SectionData) : [];

describe.each(LEVELS.map((lv) => [lv] as const))('контрольная уровня %s', (lv) => {
  const ready = isReady(lv);
  const sections = loadLevel(lv);

  it.skipIf(!ready)('по три задания из каждого раздела, ответы корректны', () => {
    for (const seed of [1, 42, 2026, 7, 99]) {
      const tasks = levelTestTasks(sections, seed);
      expect(tasks.length).toBe(sections.length * 3);
      expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length);
      expect(tasks.some((t) => t.kind === 'intro')).toBe(false);
      for (const t of tasks) {
        if (t.kind === 'choice' || t.kind === 'gap' || t.kind === 'drill') {
          expect(t.answer, t.id).toBeGreaterThanOrEqual(0);
          expect(t.answer, t.id).toBeLessThan(t.options.length);
        }
      }
      // из каждого раздела есть задание
      for (const s of sections) expect(tasks.some((t) => t.id.startsWith(`${s.n}-T:`)), `раздел ${s.n}`).toBe(true);
    }
    expect(LEVEL_TEST_PASS).toBeGreaterThan(50);
  });

  it.skipIf(!ready)('на дорожке: после последнего раздела уровня, становится текущей', () => {
    const order = courseOrder(index!);
    const testId = levelTestId(lv);
    const at = order.indexOf(testId);
    expect(at).toBe(order.indexOf(`${levelSections(lv).at(-1)!.n}-R`) + 1);
    // всё до контрольной пройдено (и прежние контрольные) — текущей становится она
    const before = Object.fromEntries(order.slice(0, at).map((id) => [id, { best: 100, at: '', times: 1 }]));
    const completed = index!.sections.filter((s) => LEVELS.indexOf(s.level as (typeof LEVELS)[number]) <= LEVELS.indexOf(lv)).map((s) => s.n);
    if (lv === 'A') expect(currentLesson(index!.sections, {}, [])).toBe('1-1');
    expect(currentLesson(index!.sections, before, completed)).toBe(testId);
    expect(currentLesson(index!.sections, { ...before, [testId]: { best: 90, at: '', times: 1 } }, completed)).not.toBe(testId);
  });
});
