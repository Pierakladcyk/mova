/** Мотивация, чистые функции: журнал дней, дни подряд, награды, задания дня, план, темы. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addToDay, daysFromEvents, heat, isActive, lastDays, monthGrid, shiftMonth, total, type DayLog } from '../src/core/progress/days.ts';
import { MAX_FREEZES, stepStreak, streakNow, type StreakState } from '../src/core/progress/streak.ts';
import { AWARDS, levelFor, newAwards, RANKS, rankOf, sectionStars, starsFor, type AwardStats } from '../src/core/progress/awards.ts';
import { missionDone, MISSIONS_A_DAY, pickMissions, type MissionCtx } from '../src/core/progress/missions.ts';
import { planDay, planDone, type PlanCtx } from '../src/core/progress/plan.ts';
import { ruleProgress, TOPICS, topicOf, topicStats, weakestInTopic } from '../src/core/progress/topics.ts';
import type { AnswerEvent } from '../src/core/srs/session.ts';
import { shiftDay } from '../src/core/day.ts';

const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime();
const ev = (o: Partial<AnswerEvent>): AnswerEvent => ({ ts: at('2026-12-01'), task: 't', kind: 'choice', verdict: 'correct', ctx: 'lesson:1-1', ...o }) as AnswerEvent;

describe('журнал дней', () => {
  it('складывает счётчики, а лучший быстрый раунд берёт наибольший; исходный журнал не меняется', () => {
    const a: DayLog = { '2026-12-01': { min: 5, xp: 10, quick: 12 } };
    const b = addToDay(a, '2026-12-01', { min: 3, xp: 7, quick: 9, cards: 0 });
    expect(b['2026-12-01']).toEqual({ min: 8, xp: 17, quick: 12 });
    expect(a['2026-12-01']).toEqual({ min: 5, xp: 10, quick: 12 });
    expect(total(addToDay(b, '2026-12-02', { min: 4 }), 'min')).toBe(12);
  });
  it('занятие в замороженный день отменяет заморозку этого дня', () => {
    const a = addToDay({}, '2026-12-01', { frozen: true });
    expect(isActive(a['2026-12-01'])).toBe(false);
    expect(addToDay(a, '2026-12-01', { n: 5, min: 2 })['2026-12-01']).toEqual({ n: 5, min: 2 });
  });
  it('история ответов превращается в дни по местному времени', () => {
    const log = daysFromEvents([ev({ ts: at('2026-12-01', 23) }), ev({ ts: at('2026-12-01', 1), verdict: 'wrong' }), ev({ ts: at('2026-12-02', 0), ctx: 'study', card: 'd:g1' }), ev({ ts: at('2026-12-02', 1), ctx: 'study', card: 'd:g1' })]);
    expect(log).toEqual({ '2026-12-01': { n: 2, ok: 1 }, '2026-12-02': { n: 2, ok: 2, words: 1 } });
  });
  it('насыщенность дня — по доле от цели; у старых дней без минут — по ответам', () => {
    expect([undefined, { frozen: true as const }, { min: 2, n: 9 }, { min: 5, n: 9 }, { min: 10, n: 9 }, { min: 15, n: 9 }].map((d) => heat(d, 10))).toEqual([0, 0, 1, 2, 3, 4]);
    expect(heat({ n: 60 }, 10)).toBe(3);
  });
  it('месяц: недели с понедельника, високосный февраль, переход через год', () => {
    const dec = monthGrid('2026-12');
    expect(dec[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(dec.flat().filter(Boolean)).toHaveLength(31);
    expect(monthGrid('2028-02').flat().filter(Boolean)).toHaveLength(29);
    expect(dec.every((w) => w.length === 7)).toBe(true);
    expect([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1), shiftMonth('2026-03', -14)]).toEqual(['2027-01', '2025-12', '2025-01']);
    expect(lastDays({ '2026-12-01': { min: 3 } }, 3, '2026-12-02')).toEqual([{ key: '2026-11-30', day: {} }, { key: '2026-12-01', day: { min: 3 } }, { key: '2026-12-02', day: {} }]);
  });
});

describe('дни подряд и заморозка', () => {
  const start: StreakState = { streak: 0, lastActiveDate: '', freezes: 1, bestStreak: 0 };
  /** Занятия в указанные дни. */
  const run = (days: string[], from = start) => days.reduce<StreakState>((p, d) => stepStreak(p, d), from);
  const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => shiftDay(from, i));

  it('каждый день — плюс один, второй раз за день счёт не растёт', () => {
    expect(run(['2026-12-01', '2026-12-02', '2026-12-02'])).toMatchObject({ streak: 2, bestStreak: 2, freezes: 1 });
    expect(stepStreak(run(['2026-12-01']), '2026-12-01').firstToday).toBe(false);
  });
  it('пропуск дня закрывает заморозка: счёт продолжается, но сам замороженный день не прибавляется', () => {
    const s = stepStreak(run(['2026-12-01', '2026-12-02']), '2026-12-04');
    expect(s).toMatchObject({ streak: 3, freezes: 0, frozen: ['2026-12-03'], lastActiveDate: '2026-12-04' });
  });
  it('заморозок меньше, чем пропущенных дней, — счёт начинается заново, а заморозки не тратятся', () => {
    expect(stepStreak(run(['2026-12-01', '2026-12-02']), '2026-12-05')).toMatchObject({ streak: 1, freezes: 1, frozen: [], bestStreak: 2 });
    expect(stepStreak({ ...run(['2026-12-01', '2026-12-02']), freezes: 2 }, '2026-12-05')).toMatchObject({ streak: 3, freezes: 0, frozen: ['2026-12-03', '2026-12-04'] });
  });
  it('за каждые семь дней подряд — новая заморозка, в запасе не больше двух', () => {
    expect(run(span('2026-12-01', 6)).freezes).toBe(1);
    expect(run(span('2026-12-01', 7)).freezes).toBe(2);
    expect(run(span('2026-12-01', 40)).freezes).toBe(MAX_FREEZES);
    expect(stepStreak(run(span('2026-12-01', 6)), '2026-12-07').gained).toBe(true);
  });
  it('первое в жизни занятие заморозку не тратит; часы, переведённые назад, ничего не портят', () => {
    expect(run(['2026-12-10'])).toMatchObject({ streak: 1, freezes: 1 });
    expect(stepStreak(run(['2026-12-09', '2026-12-10']), '2026-12-08')).toMatchObject({ streak: 2, lastActiveDate: '2026-12-10', firstToday: false });
  });
  it('на главной счёт не сгорает, пока его может спасти заморозка', () => {
    const p = run(['2026-12-01', '2026-12-02']);
    expect(streakNow(start, '2026-12-02')).toEqual({ n: 0, state: 'none', use: 0 });
    expect(streakNow(p, '2026-12-02')).toEqual({ n: 2, state: 'done', use: 0 });
    expect(streakNow(p, '2026-12-03')).toEqual({ n: 2, state: 'waiting', use: 0 });
    expect(streakNow(p, '2026-12-04')).toEqual({ n: 2, state: 'frozen', use: 1 });
    expect(streakNow(p, '2026-12-05')).toEqual({ n: 0, state: 'none', use: 0 });
  });
});

describe('награды, звания, звёзды', () => {
  const none: AwardStats = { streak: 0, words: 0, rules: 0, sections: 0, perfect: 0, texts: 0, quick: 0, minutes: 0, own: 0, fixed: 0, missions: 0 };
  it('ступени каждой награды идут по возрастанию', () => {
    for (const { id, steps } of AWARDS) expect([...steps].sort((a, b) => a - b), id).toEqual([...steps]);
    expect(AWARDS.map((a) => a.id).sort()).toEqual(Object.keys(none).sort());
  });
  it('ступень даётся один раз и не отбирается, если число потом уменьшилось', () => {
    const a = newAwards({}, { ...none, words: 55 }, '2026-12-01');
    expect(a.won).toEqual([{ id: 'words', level: 2, step: 50 }]);
    expect(a.log.words).toEqual(['2026-12-01', '2026-12-01']);
    const b = newAwards(a.log, { ...none, words: 9 }, '2026-12-02');
    expect(b).toEqual({ log: a.log, won: [] });
    expect(newAwards(b.log, { ...none, words: 100 }, '2026-12-03').log.words).toEqual(['2026-12-01', '2026-12-01', '2026-12-03']);
    expect(levelFor('quick', 7)).toBe(0);
  });
  it('звания: от птенца до аиста', () => {
    expect([0, 99, 100, 9999, 10000, 50000].map((x) => rankOf(x).id)).toEqual(['ptushania', 'ptushania', 'verabej', 'zhorau', 'busel', 'busel']);
    expect(rankOf(150)).toEqual({ i: 1, id: 'verabej', from: 100, to: 300 });
    expect(rankOf(10000).to).toBeNull();
    expect(RANKS.every((r, i) => !i || r.xp > RANKS[i - 1]!.xp)).toBe(true);
  });
  it('звёзды раздела — по самому слабому уроку, засчитанные тестом уроки дают одну', () => {
    expect([0, 69, 70, 89, 90, 100].map(starsFor)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(sectionStars(['1-1', '1-2'], { '1-1': { best: 100 } })).toBe(0);
    expect(sectionStars(['1-1', '1-2'], { '1-1': { best: 100 }, '1-2': { best: 75 } })).toBe(2);
    expect(sectionStars(['1-1', '1-2'], { '1-1': { best: 100 }, '1-2': { best: 0 } })).toBe(1);
  });
});

describe('задания дня', () => {
  const full: MissionCtx = { goal: 10, hasLesson: true, started: true, due: 40, words: 20, mistakes: 7, weak: 3, unreadText: true, quickBest: 10 };
  const fresh: MissionCtx = { goal: 10, hasLesson: true, started: false, due: 0, words: 10, mistakes: 0, weak: 0, unreadText: false, quickBest: 0 };
  const year = Array.from({ length: 365 }, (_, i) => shiftDay('2026-01-01', i));

  it('три разных задания; в один день набор всегда один и тот же', () => {
    for (const d of year) {
      const m = pickMissions(d, full);
      expect(m).toHaveLength(MISSIONS_A_DAY);
      expect(new Set(m.map((x) => x.k)).size).toBe(MISSIONS_A_DAY);
      expect(pickMissions(d, full)).toEqual(m);
    }
  });
  it('за год встречаются все виды заданий', () => {
    expect(new Set(year.flatMap((d) => pickMissions(d, full).map((m) => m.k))).size).toBe(10);
  });
  it('невыполнимых заданий не бывает: только то, что есть у ученика, и не больше, чем есть', () => {
    for (const d of year) {
      for (const m of pickMissions(d, fresh)) expect(['xp', 'lesson', 'words', 'own']).toContain(m.k);
      for (const m of pickMissions(d, { ...full, due: 6, mistakes: 2, words: 4 })) {
        if (m.k === 'cards') expect(m.n).toBe(6);
        if (m.k === 'fixed') expect(m.n).toBe(2);
        if (m.k === 'words') expect(m.n).toBe(4);
      }
    }
  });
  it('счёт задания берётся из журнала дня и не превышает нужного', () => {
    expect(missionDone({ k: 'cards', n: 12 }, undefined)).toBe(0);
    expect(missionDone({ k: 'cards', n: 12 }, { cards: 5 })).toBe(5);
    expect(missionDone({ k: 'quick', n: 8 }, { quick: 14 })).toBe(8);
  });
});

describe('план на день', () => {
  const ctx = (o: Partial<PlanCtx>): PlanCtx => ({ goal: 10, due: 0, hasLesson: true, wordsDue: 0, wordsNew: 10, weak: 0, unreadText: false, ...o });
  const minutes = (c: PlanCtx) => planDay(c).reduce((s, x) => s + x.min, 0);

  it('первый день: урок и слова', () => {
    expect(planDay(ctx({})).map((s) => s.k)).toEqual(['lesson', 'words']);
  });
  it('повторения стоят первыми и занимают не больше половины времени', () => {
    for (const goal of [10, 20, 30]) {
      const p = planDay(ctx({ goal, due: 500 }));
      expect(p[0]!.k).toBe('review');
      expect(p[0]!.min).toBeLessThanOrEqual(goal / 2 + 1);
      expect(p.some((s) => s.k === 'lesson')).toBe(true);
    }
  });
  it('план помещается в цель дня (с небольшим запасом) при любом положении дел', () => {
    for (const goal of [5, 10, 20, 30])
      for (const due of [0, 3, 20, 300])
        for (const wordsDue of [0, 10, 200])
          for (const weak of [0, 4])
            for (const hasLesson of [true, false]) {
              const c = ctx({ goal, due, wordsDue, weak, hasLesson, unreadText: true });
              expect(minutes(c), JSON.stringify(c)).toBeLessThanOrEqual(goal * 1.35 + 1);
              expect(planDay(c).length, JSON.stringify(c)).toBeGreaterThan(0);
              for (const s of planDay(c)) expect(s.n).toBeGreaterThan(0);
            }
  });
  it('всё сделано и слов на сегодня нет — плана нет', () => {
    expect(planDay(ctx({ hasLesson: false, wordsNew: 0 }))).toEqual([]);
  });
  it('шаг отмечается по журналу дня', () => {
    const [lesson, words] = planDay(ctx({}));
    expect(planDone(lesson!, { lessons: 1 })).toBe(lesson!.n);
    expect(planDone(words!, { words: 2 })).toBe(2);
    expect(planDone(words!, undefined)).toBe(0);
  });
});

describe('темы и правила', () => {
  const file = new URL('../data/curated/rules.json', import.meta.url);
  it.skipIf(!existsSync(file))('каждое правило справочника относится ровно к одной теме, пустых тем нет', () => {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { rules: Array<{ id: string }> } | Array<{ id: string }>;
    const ids = (Array.isArray(raw) ? raw : raw.rules).map((r) => r.id);
    expect(ids.length).toBe(202);
    expect(ids.filter((id) => !topicOf(id))).toEqual([]);
    expect(new Set(ids.map(topicOf)).size).toBe(TOPICS.length);
  });
  it('точность темы — по последним ответам; повтор после ошибки и чужие ответы не считаются', () => {
    const old = Array.from({ length: 60 }, (_, i) => ev({ rule: 'NOUN-01', verdict: 'wrong', ts: at('2026-11-01') + i }));
    const now = Array.from({ length: 60 }, (_, i) => ev({ rule: 'NOUN-02', ts: at('2026-12-01') + i }));
    expect(topicStats([...old, ...now, ev({ rule: 'NOUN-01', verdict: 'wrong', retry: true, ts: at('2026-12-02') }), ev({ card: 'w:хата' })])).toEqual([{ id: 'cases', n: 60, acc: 100 }]);
    expect(topicStats(old.slice(0, 4))).toEqual([]);
  });
  it('правило освоено после пяти ответов, если верны хотя бы 80 % последних десяти', () => {
    const list = (rule: string, marks: string) => [...marks].map((m, i) => ev({ rule, verdict: m === '+' ? 'correct' : m === '~' ? 'typo' : 'wrong', ts: at('2026-12-01') + i }));
    const p = ruleProgress([...list('NOUN-01', '++++'), ...list('NOUN-02', '+++++'), ...list('NOUN-03', '-----++++++++++'), ...list('NOUN-04', '++++++++--'), ...list('NOUN-05', '+++++++---')]);
    expect(p.known.sort()).toEqual(['NOUN-02', 'NOUN-03', 'NOUN-04']);
    expect(p.learning.sort()).toEqual(['NOUN-01', 'NOUN-05']);
  });
  it('для тренировки темы — сначала правила, где больше ошибок', () => {
    const e = [ev({ rule: 'NOUN-01' }), ev({ rule: 'NOUN-02', verdict: 'wrong' }), ev({ rule: 'NOUN-03', verdict: 'typo' }), ev({ rule: 'ADJ-01', verdict: 'wrong' })];
    expect(weakestInTopic(e, 'cases')).toEqual(['NOUN-02', 'NOUN-03', 'NOUN-01']);
    expect(weakestInTopic(e, 'cases', 1)).toEqual(['NOUN-02']);
  });
});
