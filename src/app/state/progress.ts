/**
 * Мотивация: журнал дней (kv 'days'), план и задания дня (kv 'today'), награды (kv 'awards').
 * Каждое занятие заканчивается вызовом logActivity: он прибавляет сделанное, продолжает счёт дней,
 * проверяет задания и награды и сообщает о них экрану (rewards.ts).
 */
import { useEffect, useState } from 'react';
import { currentLesson, loadIndex } from '../data/course.ts';
import { dayKey } from '../../core/day.ts';
import { dueCards } from '../../core/srs/fsrs.ts';
import { mistakeCards, weakRules } from '../../core/srs/session.ts';
import { isCourseCard, isWordCard, statusOf } from '../../core/srs/status.ts';
import { addToDay, daysFromEvents, total, type DayLog, type DayStat } from '../../core/progress/days.ts';
import { stepStreak, streakNow, type StreakNow } from '../../core/progress/streak.ts';
import { newAwards, rankOf, type AwardLog, type AwardStats } from '../../core/progress/awards.ts';
import { MISSION_XP, missionDone, pickMissions, type Mission, type MissionKind } from '../../core/progress/missions.ts';
import { planDay, type PlanStep } from '../../core/progress/plan.ts';
import { ruleProgress } from '../../core/progress/topics.ts';
import { eventsAll, kvGet, kvSet, srsAll } from './db.ts';
import { applyActivity, getProfile, type Profile } from './profile.ts';
import { DEFAULT_SETTINGS, type Settings } from './settings.tsx';
import { loadMarks, toggleInDeck } from './words.ts';
import { reward, type Reward } from './rewards.ts';

export interface Today {
  date: string;
  goal: number;
  plan: PlanStep[];
  missions: Mission[];
  /** Выполненные задания дня: очки за них уже начислены. */
  done: MissionKind[];
}

/** Записи идут по очереди: занятие и открытая главная не должны затереть друг друга. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

/**
 * Журнал дней. У тех, кто занимался до появления календаря, он восстанавливается по истории ответов.
 * before — начало текущего занятия: его ответы уже в истории, но в журнал их добавит само занятие.
 */
export async function loadDays(before = Infinity): Promise<DayLog> {
  const saved = await kvGet<DayLog>('days');
  if (saved) return saved;
  const days = daysFromEvents((await eventsAll()).filter((e) => e.ts < before));
  await kvSet('days', days);
  return days;
}

/** План и задания на сегодня: составляются один раз в день; план — заново, если изменилась цель. */
async function makeToday(now: number): Promise<Today> {
  const date = dayKey(now);
  const settings = { ...DEFAULT_SETTINGS, ...((await kvGet<Partial<Settings>>('settings')) ?? {}) };
  const goal = settings.goalMinutes;
  const saved = await kvGet<Today>('today');
  if (saved?.date === date && saved.goal === goal) return saved;
  const [cards, events, profile, lessons, texts, best, studyDay, index] = await Promise.all([
    srsAll(),
    eventsAll(),
    getProfile(),
    kvGet<Record<string, { best: number }>>('lessons'),
    kvGet<Record<string, unknown>>('texts'),
    kvGet<number>('quickBest'),
    kvGet<{ date: string; fresh: number; extra: number }>('studyDay'),
    // без списка уроков занятие всё равно должно засчитаться
    loadIndex().catch(() => null),
  ]);
  const sections = index?.sections ?? [];
  const done = lessons ?? {};
  const course = events.filter((e) => !e.card || isCourseCard(e.card));
  const due = dueCards(cards.filter((c) => isCourseCard(c.id)), now).length;
  const wordsDue = dueCards(cards.filter((c) => isWordCard(c.id)), now).length;
  const today = studyDay?.date === date ? studyDay : { fresh: 0, extra: 0 };
  const wordsNew = Math.max(0, settings.newWordsPerDay + today.extra - today.fresh);
  const weak = weakRules(course).length;
  const ctx = {
    goal,
    due,
    hasLesson: !!currentLesson(sections, done, profile.completedSections),
    weak,
    unreadText: sections.some((s) => s.text && profile.completedSections.includes(s.n) && !texts?.[s.text.id]),
  };
  const next: Today = {
    date,
    goal,
    plan: planDay({ ...ctx, wordsDue, wordsNew }),
    // цель поменяли среди дня — задания остаются прежними
    missions: saved?.date === date ? saved.missions : pickMissions(date, { ...ctx, started: Object.keys(done).length > 0, words: wordsDue + wordsNew, mistakes: mistakeCards(course).length, quickBest: best ?? 0 }),
    done: saved?.date === date ? saved.done : [],
  };
  await kvSet('today', next);
  return next;
}
export const loadToday = (now = Date.now()): Promise<Today> =>
  inTurn(async () => {
    // первый запуск после обновления: прежние заслуги записываются сразу, без праздника
    if (!(await kvGet<AwardLog>('awards'))) await kvSet('awards', newAwards({}, await awardStats(await loadDays(), await getProfile()), dayKey(now)).log);
    return makeToday(now);
  });

/** Числа, по которым даются награды. */
export async function awardStats(days: DayLog, profile: Profile): Promise<AwardStats> {
  const [cards, events, texts, quick, marks] = await Promise.all([srsAll(), eventsAll(), kvGet<Record<string, unknown>>('texts'), kvGet<number>('quickBest'), loadMarks()]);
  return {
    streak: profile.bestStreak,
    words: cards.filter((c) => isWordCard(c.id) && ['known', 'learned'].includes(statusOf(c))).length,
    rules: ruleProgress(events).known.length,
    sections: profile.completedSections.length,
    perfect: total(days, 'perfect'),
    texts: Object.keys(texts ?? {}).length,
    quick: quick ?? 0,
    minutes: total(days, 'min'),
    own: new Set(marks.decks.flatMap((d) => d.words)).size,
    fixed: total(days, 'fixed'),
    missions: total(days, 'missions'),
  };
}

/** Проверить задания дня и награды. Само занятие к этому времени уже записано. */
async function settle(today: Today, profile: Profile, log: DayLog, xpBefore: number, won: Reward[]): Promise<Profile> {
  const { date } = today;
  let days = log;
  let next = profile;
  const fresh = today.missions.filter((m) => !today.done.includes(m.k) && missionDone(m, days[date]) >= m.n);
  if (fresh.length) {
    const xp = fresh.length * MISSION_XP;
    days = addToDay(days, date, { missions: fresh.length, xp });
    next = { ...next, xp: next.xp + xp };
    await kvSet('today', { ...today, done: [...today.done, ...fresh.map((m) => m.k)] });
    await kvSet('days', days);
    await kvSet('profile', next);
    for (const m of fresh) won.push({ t: 'mission', mission: m, xp: MISSION_XP });
  }
  const { log: awards, won: steps } = newAwards((await kvGet<AwardLog>('awards')) ?? {}, await awardStats(days, next), date);
  if (steps.length) await kvSet('awards', awards);
  for (const s of steps) won.push({ t: 'award', ...s });
  const rank = rankOf(next.xp);
  if (rank.i > rankOf(xpBefore).i) won.push({ t: 'rank', id: rank.id });
  return next;
}

export interface Activity {
  xp: number;
  minutes: number;
  startedAt: number;
  now: number;
  /** Счётчики дня (минуты и очки прибавятся сами). */
  day: DayStat;
  /** Новые слова и правила из уроков — для общего счёта в профиле. */
  newWords?: number;
  newRules?: number;
  /** Раздел, который пройден этим занятием. */
  section?: number;
}
/** Итог занятия. Профиль читается и пишется внутри очереди, поэтому два занятия подряд не затирают друг друга. */
export function logActivity(a: Activity): Promise<Profile> {
  return inTurn(async () => {
    const date = dayKey(a.now);
    const profile = await getProfile();
    profile.wordsLearned += a.newWords ?? 0;
    profile.rulesLearned += a.newRules ?? 0;
    if (a.section && !profile.completedSections.includes(a.section)) profile.completedSections = [...profile.completedSections, a.section].sort((x, y) => x - y);
    const step = stepStreak(profile, date);
    const next = applyActivity(profile, a.xp, a.minutes, new Date(a.now));
    let days = await loadDays(a.startedAt);
    const before = days[date]?.min ?? 0;
    for (const d of step.frozen) days = addToDay(days, d, { frozen: true });
    days = addToDay(days, date, { ...a.day, min: a.minutes, xp: a.xp });
    await kvSet('days', days);
    await kvSet('profile', next);
    const won: Reward[] = [];
    if (step.frozen.length) won.push({ t: 'freezeUsed', n: step.frozen.length });
    if (step.firstToday && step.streak > 1) won.push({ t: 'streak', n: step.streak });
    if (step.gained) won.push({ t: 'freezeGained' });
    const today = await makeToday(a.now);
    if (before < today.goal && before + a.minutes >= today.goal) won.push({ t: 'goal', n: today.goal });
    const result = await settle(today, next, days, profile.xp, won);
    reward(won);
    changed();
    return result;
  });
}

/** Сделанное вне занятий (слово добавлено в свою колоду): счёт дней это не продолжает. */
export function logCounter(day: DayStat, now = Date.now()): Promise<void> {
  return inTurn(async () => {
    const date = dayKey(now);
    const days = addToDay(await loadDays(), date, day);
    await kvSet('days', days);
    const profile = await getProfile();
    const won: Reward[] = [];
    await settle(await makeToday(now), profile, days, profile.xp, won);
    reward(won);
    changed();
  });
}

/** Добавить слово в свою колоду или убрать его. Добавленное слово идёт в счёт задания дня и награды. */
export async function toggleWord(deck: string, id: string): Promise<void> {
  const had = (await loadMarks()).decks.some((d) => d.words.includes(id));
  await toggleInDeck(deck, id);
  if (!had) await logCounter({ own: 1 });
}

export interface Progress {
  days: DayLog;
  today: Today;
  awards: AwardLog;
  profile: Profile;
  streak: StreakNow;
}
/** План, задания и журнал для экранов; обновляются сами, когда что-то засчитано. */
export function useProgress(): { data: Progress | null } {
  const [data, setData] = useState<Progress | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const today = await loadToday();
      const [days, awards, profile] = await Promise.all([loadDays(), kvGet<AwardLog>('awards'), getProfile()]);
      if (alive) setData({ today, days, awards: awards ?? {}, profile, streak: streakNow(profile, today.date) });
    })();
    return () => {
      alive = false;
    };
  }, [n]);
  useEffect(() => {
    const on = () => setN((x) => x + 1);
    listeners.add(on);
    // приложение оставили открытым до следующего дня
    const wake = () => document.visibilityState === 'visible' && on();
    document.addEventListener('visibilitychange', wake);
    return () => {
      listeners.delete(on);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  return { data };
}
