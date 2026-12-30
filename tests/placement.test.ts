/**
 * Тест на уровень (первый запуск, настройки) и проверка «ужо ведаю гэты раздзел»: состав заданий, порог,
 * досрочное окончание, зачёт разделов без уроков, что попадает в повторения и откуда продолжается курс.
 */
import { beforeEach, describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { canStillPass, levelReady, placementLevels, placementTasks, sectionSkipTasks, testPercent, SKIP_PASS } from '../src/core/course/placement.ts';
import { levelTestId, LEVEL_TEST_PASS } from '../src/core/course/compose.ts';
import type { CourseIndex, CourseIndexEntry, SectionData } from '../src/core/course/types.ts';
import type { Answer } from '../src/core/srs/session.ts';
import { newCard } from '../src/core/srs/fsrs.ts';
import { eventsAll, kvSet, resetAll, srsAll, srsPut } from '../src/app/state/db.ts';
import { creditSections, getLessons, saveSession } from '../src/app/state/learning.ts';
import { getProfile } from '../src/app/state/profile.ts';
import { currentLesson } from '../src/app/data/course.ts';
import { sectionLessonIds } from '../src/app/screens/Lesson.tsx';

const indexUrl = new URL('../public/data/course/index.json', import.meta.url);
const index: CourseIndex | null = existsSync(indexUrl) ? JSON.parse(readFileSync(indexUrl, 'utf8')) : null;
const section = (n: number): SectionData => JSON.parse(readFileSync(new URL(`../public/data/course/s${String(n).padStart(2, '0')}.json`, import.meta.url), 'utf8')) as SectionData;
const levelNs = (lv: string) => index!.sections.filter((s) => s.level === lv).map((s) => s.n);

/** Ответы на задания: `wrong` первых — ошибки, `typo` следующих — опечатки, остальные верны. */
const answers = (n: number, wrong = 0, typo = 0): Answer[] =>
  Array.from({ length: n }, (_, i) => ({ task: `t${i}`, kind: 'input', verdict: i < wrong ? 'wrong' : i < wrong + typo ? 'typo' : 'correct', retry: false }));

const entry = (n: number, level: string, ready = true) => ({ n, level, ready }) as CourseIndexEntry;

describe('уровни теста', () => {
  it('уровень готов, когда готовы все его разделы; дальше неготового уровня тест не идёт', () => {
    const secs = [entry(1, 'A'), entry(2, 'A'), entry(3, 'B'), entry(4, 'B', false), entry(5, 'C')];
    expect(levelReady(secs, 'A')).toBe(true);
    expect(levelReady(secs, 'B')).toBe(false);
    expect(levelReady([], 'A')).toBe(false);
    expect(placementLevels(secs)).toEqual(['A']);
  });

  it.skipIf(!index)('в курсе готовы все три уровня', () => {
    expect(placementLevels(index!.sections)).toEqual(['A', 'B', 'C']);
  });
});

describe('задания', () => {
  it.skipIf(!index).each([
    ['A', 16],
    ['B', 16],
    ['C', 12],
  ] as const)('уровень %s: по два из каждого раздела, всего %i', (lv, total) => {
    const sections = levelNs(lv).map(section);
    for (const seed of [1, 42, 2026, 7, 99]) {
      const tasks = placementTasks(sections, seed);
      expect(tasks.length).toBe(total);
      expect(new Set(tasks.map((t) => t.id)).size).toBe(total);
      for (const s of sections) {
        const own = tasks.filter((t) => t.id.startsWith(`${s.n}-T:`));
        expect(own.length, `раздел ${s.n}`).toBe(2);
        // слово и правило: одними словами (или одними правилами) раздел не проверить
        expect(own.filter((t) => t.id.startsWith(`${s.n}-T:w`)).length, `раздел ${s.n}`).toBe(1);
      }
      expect(tasks.some((t) => t.kind === 'intro' || t.kind === 'pairs')).toBe(false);
    }
  });

  it.skipIf(!index)('проверка раздела: задания есть в каждом разделе, без знакомства со словами', () => {
    for (const s of index!.sections) {
      const tasks = sectionSkipTasks(section(s.n), 5);
      expect(tasks.length, `раздел ${s.n}`).toBeGreaterThanOrEqual(12);
      expect(tasks.some((t) => t.kind === 'intro'), `раздел ${s.n}`).toBe(false);
    }
  });
});

describe('порог', () => {
  it('строже контрольной: здесь уроки пропускают целиком', () => {
    expect(SKIP_PASS).toBeGreaterThan(LEVEL_TEST_PASS);
  });

  it('проценты — от всех заданий; пропущенные из-за досрочного конца не засчитаны', () => {
    expect(testPercent(answers(16), 16)).toBe(100);
    expect(testPercent(answers(16, 3), 16)).toBe(81);
    expect(testPercent(answers(4), 16)).toBe(25);
    expect(testPercent(answers(10, 0, 4), 10)).toBe(80); // опечатка — половина балла
    expect(testPercent([], 0)).toBe(0);
  });

  it('повторные попытки не считаются', () => {
    const retried: Answer[] = [...answers(10, 5), ...answers(5).map((a) => ({ ...a, retry: true }))];
    expect(testPercent(retried, 10)).toBe(50);
  });

  it.each([
    [16, 3],
    [12, 2],
    [22, 4],
  ])('%i заданий: %i ошибки допустимы, на следующей тест заканчивается', (total, allowed) => {
    expect(canStillPass(answers(allowed, allowed), total)).toBe(true);
    expect(canStillPass(answers(allowed + 1, allowed + 1), total)).toBe(false);
    // и наоборот: тот, кому дали дойти до конца, действительно сдал
    expect(testPercent(answers(total, allowed), total)).toBeGreaterThanOrEqual(SKIP_PASS);
    expect(testPercent(answers(total, allowed + 1), total)).toBeLessThan(SKIP_PASS);
  });
});

describe('зачёт без уроков', () => {
  beforeEach(resetAll);

  it('уроки отмечены пометкой, пройденные раньше не меняются; слова и правила не считаются выученными', async () => {
    await kvSet('lessons', { '1-1': { best: 90, at: '2026-12-01', times: 2 } });
    await creditSections([
      { n: 2, lessonIds: ['2-1', '2-R'] },
      { n: 1, lessonIds: ['1-1', '1-R'] },
    ]);
    const lessons = await getLessons();
    expect(lessons['1-1']).toEqual({ best: 90, at: '2026-12-01', times: 2 });
    expect(lessons['1-R']).toMatchObject({ best: 0, times: 0, skipped: true });
    expect(Object.keys(lessons).sort()).toEqual(['1-1', '1-R', '2-1', '2-R']);
    expect(await getProfile()).toMatchObject({ completedSections: [1, 2], wordsLearned: 0, rulesLearned: 0, xp: 0 });
  });

  it('после настоящего урока пометка исчезает, правила урока считаются впервые пройденными', async () => {
    await creditSections([{ n: 1, lessonIds: ['1-1', '1-R'] }]);
    const s = await saveSession({ ctx: '1-1', answers: answers(4, 1), startedAt: Date.now(), lessonId: '1-1', section: 1, sectionLessons: ['1-1', '1-R'], rulesInLesson: 3 });
    expect(s).toMatchObject({ firstTime: true, sectionCompleted: false });
    const done = (await getLessons())['1-1']!;
    expect(done.skipped).toBeUndefined();
    expect(done).toMatchObject({ best: 75, times: 1 });
    expect((await getProfile()).rulesLearned).toBe(3);
  });

  it('несданный тест не добавляет в повторения незнакомые слова, а знакомое обновляет', async () => {
    await srsPut([newCard('w:хата', 1)]);
    const list: Answer[] = [
      { task: 'a', card: 'w:хата', kind: 'input', verdict: 'correct', retry: false },
      { task: 'b', card: 'w:вёска', kind: 'input', verdict: 'wrong', retry: false },
      { task: 'c', rule: 'ORTH-09', kind: 'gap', verdict: 'wrong', retry: false },
    ];
    const s = await saveSession({ ctx: 'placement:A', answers: list, startedAt: Date.now(), knownOnly: true });
    expect((await srsAll()).map((c) => [c.id, c.reps])).toEqual([['w:хата', 1]]);
    expect((await eventsAll()).map((e) => e.task)).toEqual(['a']);
    expect(s).toMatchObject({ newWords: 0, xp: 6 });
  });

  it('сданный тест: слова из него идут в повторения', async () => {
    const list: Answer[] = [
      { task: 'a', card: 'w:хата', kind: 'input', verdict: 'correct', retry: false },
      { task: 'b', card: 'w:вёска', kind: 'input', verdict: 'wrong', retry: false },
    ];
    await saveSession({ ctx: 'placement:A', answers: list, startedAt: Date.now(), lessonId: levelTestId('A') });
    expect((await srsAll()).map((c) => c.id).sort()).toEqual(['w:вёска', 'w:хата']);
    expect((await getLessons())['A-T']).toMatchObject({ best: 50, times: 1 });
  });
});

describe.skipIf(!index)('откуда продолжается курс', () => {
  beforeEach(resetAll);
  const credit = async (ns: number[]) => creditSections(ns.map((n) => ({ n, lessonIds: sectionLessonIds(section(n)) })));
  const passLevel = async (lv: string) => {
    await credit(levelNs(lv));
    await saveSession({ ctx: `placement:${lv}`, answers: answers(16), startedAt: Date.now(), lessonId: levelTestId(lv) });
  };
  const at = async () => currentLesson(index!.sections, await getLessons(), (await getProfile()).completedSections);

  it('после уровня A — первый урок уровня B, после A и B — первый урок уровня C, после всего курса — ничего', async () => {
    expect(await at()).toBe('1-1');
    await passLevel('A');
    expect(await at()).toBe(`${levelNs('B')[0]}-1`);
    await passLevel('B');
    expect(await at()).toBe(`${levelNs('C')[0]}-1`);
    await passLevel('C');
    expect(await at()).toBeUndefined();
  });

  it('засчитан один раздел — следующий урок в соседнем; последний раздел уровня — дальше контрольная', async () => {
    await credit([1]);
    expect(await at()).toBe('2-1');
    await credit(levelNs('A'));
    expect(await at()).toBe('A-T');
  });
});
