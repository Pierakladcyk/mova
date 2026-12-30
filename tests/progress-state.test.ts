/** Мотивация в работе: занятие записывается в журнал дней, продолжает счёт, выполняет задания и приносит награды. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { kvGet, kvSet, resetAll } from '../src/app/state/db.ts';
import { saveSession } from '../src/app/state/learning.ts';
import { finishStudy } from '../src/app/state/study.ts';
import { loadDays, loadToday, logActivity, logCounter, toggleWord, type Today } from '../src/app/state/progress.ts';
import { EMPTY_PROFILE, getProfile, sessionMinutes, today, type Profile } from '../src/app/state/profile.ts';
import { MY_DECK } from '../src/app/state/words.ts';
import { onReward, type Reward } from '../src/app/state/rewards.ts';
import type { Answer } from '../src/core/srs/session.ts';
import type { DayLog } from '../src/core/progress/days.ts';
import { shiftDay } from '../src/core/day.ts';

vi.setConfig({ testTimeout: 60_000 });
const right = (n: number, o: Partial<Answer> = {}): Answer[] => Array.from({ length: n }, (_, i) => ({ task: `t${i}`, kind: 'choice', verdict: 'correct', retry: false, ...o }) as Answer);
const T = today();
const got: Reward[] = [];
const kinds = () => got.map((r) => r.t);
const profile = (p: Partial<Profile>) => kvSet('profile', { ...EMPTY_PROFILE, ...p });

describe('журнал дня', () => {
  beforeEach(async () => {
    await resetAll();
    got.length = 0;
    onReward((l) => void got.push(...l));
  });

  it('урок: очки, минуты, ответы и счётчик уроков; второй раз тот же урок «новым» не считается', async () => {
    const o = { ctx: 'lesson:1-1', answers: right(9), startedAt: Date.now() - 6 * 60_000, lessonId: '1-1' };
    await saveSession(o);
    expect((await loadDays())[T]).toMatchObject({ min: 6, n: 9, ok: 9, lessons: 1, perfect: 1 });
    await saveSession(o);
    const d = (await loadDays())[T]!;
    expect(d).toMatchObject({ min: 12, n: 18, lessons: 1, perfect: 2 });
    expect((await getProfile()).xp).toBe(d.xp);
  });
  it('повторы после ошибки не идут в счёт ответов, а в журнале ответов помечены', async () => {
    const answers = [...right(3), { task: 'e', kind: 'choice', verdict: 'wrong', retry: false }, { task: 'e', kind: 'choice', verdict: 'correct', retry: true }] as Answer[];
    await saveSession({ ctx: 'review:due', answers, startedAt: Date.now() });
    expect((await loadDays())[T]).toMatchObject({ n: 4, ok: 3 });
    expect((await loadDays())[T]!.perfect).toBeUndefined();
  });
  it('повторённые карточки и исправленные ошибки', async () => {
    const card = (id: string, verdict: Answer['verdict']): Answer => ({ task: id, card: id, kind: 'input', verdict, retry: false }) as Answer;
    await saveSession({ ctx: 'lesson:1-1', answers: [card('w:хата', 'wrong'), card('w:вёска', 'correct')], startedAt: Date.now(), lessonId: '1-1' });
    expect((await loadDays())[T]!.cards).toBeUndefined();
    await saveSession({ ctx: 'review:mistakes', answers: [card('w:хата', 'correct'), card('w:вёска', 'correct'), card('w:хата', 'correct')], startedAt: Date.now() });
    expect((await loadDays())[T]).toMatchObject({ cards: 2, fixed: 1 });
  });
  it('быстрый раунд: лучший за день, без отметки «без ошибок»', async () => {
    await saveSession({ ctx: 'review:quick', answers: right(14), startedAt: Date.now(), quick: 14 });
    await saveSession({ ctx: 'review:quick', answers: right(9), startedAt: Date.now(), quick: 9 });
    expect((await loadDays())[T]).toMatchObject({ quick: 14 });
    expect((await loadDays())[T]!.perfect).toBeUndefined();
  });
  it('занятие со словами', async () => {
    await finishStudy({ startedAt: Date.now() - 2 * 60_000, words: 10, correct: 8, newWords: 4, done: true });
    expect((await loadDays())[T]).toMatchObject({ min: 2, words: 10, n: 10, ok: 8, fresh: 4 });
    expect(await getProfile()).toMatchObject({ wordsLearned: 4, streak: 1 });
  });
  it('забытая открытой вкладка не прибавляет часы занятий', () => {
    const start = 1_000_000;
    expect(sessionMinutes(start, start + 8 * 3_600_000, 10)).toBe(17);
    expect(sessionMinutes(start, start + 5 * 60_000, 10)).toBe(5);
    expect(sessionMinutes(start, start + 3_000, 1)).toBe(1);
  });
  it('у тех, кто занимался раньше, календарь восстанавливается по ответам', async () => {
    await saveSession({ ctx: 'review:due', answers: right(5), startedAt: Date.now() });
    await kvSet('days', undefined);
    expect((await loadDays())[T]).toEqual({ n: 5, ok: 5 });
  });
});

describe('счёт дней, задания и награды', () => {
  beforeEach(async () => {
    await resetAll();
    got.length = 0;
    onReward((l) => void got.push(...l));
  });

  it('первое занятие за день продолжает счёт и радует один раз', async () => {
    await profile({ streak: 4, bestStreak: 4, lastActiveDate: shiftDay(T, -1) });
    await saveSession({ ctx: 'review:due', answers: right(3), startedAt: Date.now() });
    await saveSession({ ctx: 'review:due', answers: right(3), startedAt: Date.now() });
    expect(got.filter((r) => r.t === 'streak')).toEqual([{ t: 'streak', n: 5 }]);
    expect(await getProfile()).toMatchObject({ streak: 5, bestStreak: 5 });
  });
  it('пропущенный день закрывает заморозка: он отмечен в календаре', async () => {
    await profile({ streak: 4, bestStreak: 4, lastActiveDate: shiftDay(T, -2), freezes: 1 });
    await saveSession({ ctx: 'review:due', answers: right(3), startedAt: Date.now() });
    expect((await loadDays())[shiftDay(T, -1)]).toEqual({ frozen: true });
    expect(await getProfile()).toMatchObject({ streak: 5, freezes: 0 });
    expect(kinds()).toContain('freezeUsed');
  });
  it('цель дня празднуется, когда минут становится достаточно, и только раз', async () => {
    const act = (minutes: number) => logActivity({ xp: 5, minutes, startedAt: Date.now(), now: Date.now(), day: { n: 3 } });
    await act(6);
    expect(kinds()).not.toContain('goal');
    await act(5);
    await act(9);
    expect(got.filter((r) => r.t === 'goal')).toEqual([{ t: 'goal', n: 10 }]);
  });
  it('задание дня: десять очков один раз', async () => {
    const plan: Today = { date: T, goal: 10, plan: [], missions: [{ k: 'cards', n: 2 }, { k: 'xp', n: 5000 }], done: [] };
    await kvSet('today', plan);
    await logActivity({ xp: 7, minutes: 1, startedAt: Date.now(), now: Date.now(), day: { n: 2, cards: 1 } });
    expect(kinds()).not.toContain('mission');
    await logActivity({ xp: 7, minutes: 1, startedAt: Date.now(), now: Date.now(), day: { n: 2, cards: 1 } });
    await logActivity({ xp: 7, minutes: 1, startedAt: Date.now(), now: Date.now(), day: { n: 2, cards: 5 } });
    expect(got.filter((r) => r.t === 'mission')).toEqual([{ t: 'mission', mission: { k: 'cards', n: 2 }, xp: 10 }]);
    expect((await getProfile()).xp).toBe(31);
    expect((await loadToday()).done).toEqual(['cards']);
    expect((await loadDays())[T]).toMatchObject({ missions: 1, xp: 31 });
  });
  it('смена цели среди дня пересобирает план, но задания и сделанное остаются', async () => {
    const a = await loadToday();
    await kvSet('today', { ...a, done: [a.missions[0]!.k] });
    await kvSet('settings', { goalMinutes: 30 });
    const b = await loadToday();
    expect(b).toMatchObject({ goal: 30, missions: a.missions, done: [a.missions[0]!.k] });
    expect(a.missions).toHaveLength(3);
  });
  it('награды: старые заслуги при первом запуске записываются молча, новые празднуются', async () => {
    await kvSet('quickBest', 13);
    await loadToday();
    expect(got).toEqual([]);
    expect(((await kvGet('awards')) as Record<string, string[]>).quick).toEqual([T, T]);
    await kvSet('quickBest', 16);
    await saveSession({ ctx: 'review:quick', answers: right(16), startedAt: Date.now(), quick: 16 });
    expect(got).toContainEqual({ t: 'award', id: 'quick', level: 3, step: 16 });
  });
  it('новое звание', async () => {
    await profile({ xp: 95 });
    await saveSession({ ctx: 'review:due', answers: right(3), startedAt: Date.now() });
    expect(got).toContainEqual({ t: 'rank', id: 'verabej' });
  });
  it('слово в свою колоду: счётчик и награда; убрать и вернуть — всё равно одно слово', async () => {
    await toggleWord(MY_DECK, 'g1');
    await toggleWord(MY_DECK, 'g1');
    expect((await loadDays())[T]).toMatchObject({ own: 1 });
    expect(got).toContainEqual({ t: 'award', id: 'own', level: 1, step: 1 });
    // счёт дней одно лишь добавление слова не продолжает
    expect((await getProfile()).streak).toBe(0);
  });
  it('занятие и добавленное слово одновременно не затирают друг друга', async () => {
    await Promise.all([saveSession({ ctx: 'review:due', answers: right(4), startedAt: Date.now() }), logCounter({ own: 1 }), logCounter({ own: 1 }), finishStudy({ startedAt: Date.now(), words: 3, correct: 3, newWords: 1, done: true })]);
    const d = (await loadDays() as DayLog)[T]!;
    expect(d).toMatchObject({ n: 7, own: 2, words: 3 });
    expect((await getProfile()).xp).toBe(d.xp);
  });
  it('профиль из прежней версии получает заморозку и рекорд', async () => {
    await kvSet('profile', { xp: 50, streak: 6, lastActiveDate: shiftDay(T, -1), todayDate: '', todayMinutes: 0, wordsLearned: 3, rulesLearned: 1, completedSections: [1] });
    expect(await getProfile()).toMatchObject({ freezes: 1, bestStreak: 6, completedSections: [1] });
  });
});
