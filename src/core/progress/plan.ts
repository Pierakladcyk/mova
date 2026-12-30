/**
 * План на день по размеру цели (5, 10, 20 или 30 минут): повторения, новый материал, слова и слабые места.
 * Время — оценка: карточка курса — около 9 секунд, слово — 6, новое слово — 18, урок — 5 минут.
 */
import type { DayStat } from './days.ts';

export type PlanKind = 'review' | 'lesson' | 'words' | 'weak' | 'text';
export interface PlanStep {
  k: PlanKind;
  /** Карточек, уроков, слов; у weak и text — одно занятие. */
  n: number;
  min: number;
}
export const COST = { review: 0.15, lesson: 5, word: 0.1, fresh: 0.3, weak: 3, text: 4 } as const;

export interface PlanCtx {
  goal: number;
  due: number;
  hasLesson: boolean;
  wordsDue: number;
  /** Сколько новых слов осталось по дневному лимиту. */
  wordsNew: number;
  weak: number;
  unreadText: boolean;
}

export function planDay(c: PlanCtx): PlanStep[] {
  const steps: PlanStep[] = [];
  let left = c.goal;
  const add = (k: PlanKind, n: number, min: number) => {
    if (n <= 0) return;
    steps.push({ k, n, min: Math.max(1, Math.round(min)) });
    left -= min;
  };
  // 1. Повторения — до половины времени: без них новое быстро забывается.
  const cards = Math.min(c.due, Math.max(8, Math.floor((c.goal * 0.5) / COST.review)));
  add('review', cards, cards * COST.review);
  // 2. Новый урок. При цели в пять минут — только если повторять почти нечего.
  const lessons = c.hasLesson ? Math.min(3, Math.max(c.goal >= 10 ? 1 : left >= 4 ? 1 : 0, Math.floor((left - 2) / COST.lesson))) : 0;
  add('lesson', lessons, lessons * COST.lesson);
  // 3. Слабые места — когда на них остаётся время.
  if (c.weak > 0 && left >= COST.weak) add('weak', 1, COST.weak);
  // 4. Слова: сначала те, что пора повторить, затем новые. Хотя бы пять, если цель не самая маленькая.
  const room = Math.max(left, c.goal >= 10 ? 1.5 : left);
  const old = Math.min(c.wordsDue, Math.floor(room / COST.word));
  const fresh = Math.min(c.wordsNew, Math.max(0, Math.floor((room - old * COST.word) / COST.fresh)));
  if (old + fresh >= 3 || (old + fresh > 0 && !steps.length)) add('words', old + fresh, old * COST.word + fresh * COST.fresh);
  // 5. Текст — если время ещё есть.
  if (c.unreadText && left >= COST.text) add('text', 1, COST.text);
  return steps;
}

const COUNTER = { review: 'cards', lesson: 'lessons', words: 'words', weak: 'weak', text: 'texts' } as const;
export const planDone = (s: PlanStep, d: DayStat | undefined): number => Math.min(s.n, d?.[COUNTER[s.k]] ?? 0);
