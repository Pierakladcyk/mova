/**
 * Состояние учёбы: пройденные уроки (kv: 'lessons'), прочитанные тексты (kv: 'texts'), карточки повторений (srs),
 * журнал ответов (events).
 * Итоги занятия записывает в базу только saveSession, засчитанные тестом разделы — только creditSections.
 */
import { useCallback, useEffect, useState } from 'react';
import { kvGet, kvSet, srsAll, srsPut, eventsAdd, eventsAll } from './db.ts';
import { getProfile, sessionMinutes } from './profile.ts';
import { logActivity } from './progress.ts';
import { applySession, accuracy, mistakeCards, type Answer, type AnswerEvent } from '../../core/srs/session.ts';
import type { Card } from '../../core/srs/fsrs.ts';
import { isCourseCard } from '../../core/srs/status.ts';

export interface LessonDone {
  best: number;
  at: string;
  times: number;
  /** Урок не проходили: он засчитан тестом на уровень или проверкой раздела. После настоящего урока пометка исчезает. */
  skipped?: true;
}
export type LessonMap = Record<string, LessonDone>;

export async function getLessons(): Promise<LessonMap> {
  return (await kvGet<LessonMap>('lessons')) ?? {};
}

/** Прочитанные тексты: id → лучший результат. */
export type TextMap = Record<string, { best: number; at: string; times: number }>;

export interface Learning {
  lessons: LessonMap;
  texts: TextMap;
  cards: Card[];
  events: AnswerEvent[];
}

/** Карточки и ответы курса. Слова, взятые из словаря, повторяются только в «Слоўніку (вучобе)». */
export const courseCards = async (): Promise<Card[]> => (await srsAll()).filter((c) => isCourseCard(c.id));
export const courseEvents = async (): Promise<AnswerEvent[]> => (await eventsAll()).filter((e) => !e.card || isCourseCard(e.card));

export function useLearning(): { data: Learning | null; reload: () => void } {
  const [data, setData] = useState<Learning | null>(null);
  const reload = useCallback(() => {
    void Promise.all([getLessons(), kvGet<TextMap>('texts'), courseCards(), courseEvents()]).then(([lessons, texts, cards, events]) => setData({ lessons, texts: texts ?? {}, cards, events }));
  }, []);
  useEffect(reload, [reload]);
  return { data, reload };
}

export interface SessionSummary {
  accuracy: number;
  xp: number;
  minutes: number;
  newWords: number;
  firstTime: boolean;
  sectionCompleted: boolean;
}

/**
 * Засчитать разделы без уроков: сдан тест на уровень или проверка «ужо ведаю гэты раздзел». Уроки отмечаются
 * пройденными с пометкой skipped, уже пройденные не меняются. «Выученных слов» и правил это не добавляет:
 * в приложении их не учили.
 */
export async function creditSections(sections: Array<{ n: number; lessonIds: string[] }>): Promise<void> {
  const lessons = await getLessons();
  const at = new Date().toISOString();
  for (const id of sections.flatMap((s) => s.lessonIds)) lessons[id] ??= { best: 0, at, times: 0, skipped: true };
  await kvSet('lessons', lessons);
  const profile = await getProfile();
  profile.completedSections = [...new Set([...profile.completedSections, ...sections.map((s) => s.n)])].sort((a, b) => a - b);
  await kvSet('profile', profile);
}

/**
 * Записать итоги: карточки (FSRS), журнал ответов, урок пройден, профиль (очки, минуты, серия).
 * `sectionLessons` — все уроки раздела, чтобы отметить раздел пройденным.
 * `knownOnly` — тест не сдан: в повторения идут только карточки, которые у ученика уже есть. Иначе
 * в «Паўтарэнні» появились бы слова, которых он ещё не видел в уроках.
 */
export async function saveSession(opts: {
  ctx: string;
  answers: Answer[];
  startedAt: number;
  lessonId?: string;
  section?: number;
  sectionLessons?: string[];
  rulesInLesson?: number;
  knownOnly?: boolean;
  /** Прочитан текст (Reading.tsx). */
  textId?: string;
  /** Верных ответов в «Хуткім раўндзе». */
  quick?: number;
}): Promise<SessionSummary> {
  const now = Date.now();
  const wrong = new Set(mistakeCards(await eventsAll()));
  const cards = await srsAll();
  const before = new Map(cards.map((c) => [c.id, c]));
  const recorded = opts.knownOnly ? opts.answers.filter((a) => a.card && before.has(a.card)) : opts.answers;
  const updated = applySession(before, recorded, now);
  const newWords = updated.filter((c) => c.id.startsWith('w:') && !before.has(c.id)).length;
  await srsPut(updated);
  await eventsAdd(
    recorded.map((a) => ({
      ts: now,
      task: a.task,
      kind: a.kind,
      verdict: a.verdict,
      ctx: opts.ctx,
      ...(a.card ? { card: a.card } : {}),
      ...(a.rule ? { rule: a.rule } : {}),
      ...(a.retry ? { retry: true as const } : {}),
    })),
  );
  const acc = accuracy(opts.answers);
  let firstTime = false;
  let sectionCompleted = false;
  if (opts.lessonId) {
    const lessons = await getLessons();
    const prev = lessons[opts.lessonId];
    firstTime = !prev || !!prev.skipped;
    lessons[opts.lessonId] = { best: Math.max(prev?.best ?? 0, acc), at: new Date(now).toISOString(), times: (prev?.times ?? 0) + 1 };
    await kvSet('lessons', lessons);
    sectionCompleted = !!opts.section && !!opts.sectionLessons?.every((id) => lessons[id]) && !(await getProfile()).completedSections.includes(opts.section);
  }
  if (opts.textId) {
    const texts = (await kvGet<TextMap>('texts')) ?? {};
    const prev = texts[opts.textId];
    texts[opts.textId] = { best: Math.max(prev?.best ?? 0, acc), at: new Date(now).toISOString(), times: (prev?.times ?? 0) + 1 };
    await kvSet('texts', texts);
  }
  const first = opts.answers.filter((a) => !a.retry);
  const right = first.filter((a) => a.verdict === 'correct');
  const xp = 5 + right.length;
  const minutes = sessionMinutes(opts.startedAt, now, opts.answers.length);
  const quick = opts.ctx === 'review:quick';
  await logActivity({
    xp,
    minutes,
    startedAt: opts.startedAt,
    now,
    newWords,
    newRules: firstTime ? (opts.rulesInLesson ?? 0) : 0,
    ...(sectionCompleted ? { section: opts.section! } : {}),
    day: {
      n: first.length,
      ok: right.length,
      fresh: newWords,
      // повторённый урок — тоже занятие, но «новым уроком» дня он не считается
      lessons: firstTime && /^(lesson|test):/.test(opts.ctx) ? 1 : 0,
      cards: opts.ctx.startsWith('review:') ? new Set(recorded.flatMap((a) => (a.card && before.has(a.card) ? [a.card] : []))).size : 0,
      texts: opts.textId ? 1 : 0,
      fixed: new Set(right.flatMap((a) => (a.card && wrong.has(a.card) ? [a.card] : []))).size,
      // короткое занятие без ошибок — ещё не достижение, а в быстром раунде ошибок не разбирают
      perfect: acc === 100 && first.length >= 8 && !quick ? 1 : 0,
      weak: opts.ctx === 'review:weak' ? 1 : 0,
      ...(quick ? { quick: opts.quick ?? 0 } : {}),
    },
  });
  return { accuracy: acc, xp, minutes, newWords, firstTime, sectionCompleted };
}
