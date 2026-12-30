/**
 * Итоги занятия → интервальные повторения. Каждая карточка получает ОДНУ оценку за занятие
 * (сколько бы раз слово ни встречалось), по первой попытке:
 *   всё верно → «памятаю» (3); только опечатки → «цяжка» (2);
 *   ошибка: новое слово, исправленное в конце урока → «цяжка» (2), не исправленное → «не памятаю» (1);
 *   ошибка в уже выученном слове → «не памятаю» (1): это забывание.
 * Урок сам служит учебными шагами, поэтому новое слово после урока сразу уходит в повторение по дням.
 */
import { type Card, type Rating, newCard, review, intervalDays } from './fsrs.ts';
import type { Verdict } from '../answer/check.ts';

export interface Answer {
  task: string;
  card?: string;
  rule?: string;
  kind: string;
  verdict: Verdict;
  /** Повтор задания в конце урока после ошибки. */
  retry: boolean;
}

const DAY = 86_400_000;

export function ratingFor(answers: Answer[], isNew: boolean): Rating {
  const first = answers.filter((a) => !a.retry);
  const retries = answers.filter((a) => a.retry);
  if (first.length && first.every((a) => a.verdict === 'correct')) return 3;
  if (!first.some((a) => a.verdict === 'wrong')) return 2;
  const fixed = retries.length > 0 && retries[retries.length - 1]!.verdict !== 'wrong';
  return isNew && fixed ? 2 : 1;
}

/** Применение одной оценки: новое слово из урока с оценкой 2–3 сразу переходит в повторения по дням. */
export function applyRating(card: Card, g: Rating, now: number): Card {
  const c = review(card, g, now);
  if (card.state === 'new' && g >= 2 && c.state !== 'review') {
    return { ...c, state: 'review', step: 0, due: now + intervalDays(c.stability) * DAY };
  }
  return c;
}

/** Обновлённые карточки по ответам занятия. `cards` — текущие карточки ученика. */
export function applySession(cards: Map<string, Card>, answers: Answer[], now = Date.now()): Card[] {
  const byCard = new Map<string, Answer[]>();
  for (const a of answers) {
    if (!a.card) continue;
    const list = byCard.get(a.card);
    if (list) list.push(a);
    else byCard.set(a.card, [a]);
  }
  const out: Card[] = [];
  for (const [id, list] of byCard) {
    const card = cards.get(id) ?? newCard(id, now);
    out.push(applyRating(card, ratingFor(list, card.state === 'new'), now));
  }
  return out;
}

/** Точность занятия: доля верных первых попыток (опечатка считается наполовину). */
export function accuracy(answers: Answer[]): number {
  const first = answers.filter((a) => !a.retry);
  if (!first.length) return 100;
  const score = first.reduce((s, a) => s + (a.verdict === 'correct' ? 1 : a.verdict === 'typo' ? 0.5 : 0), 0);
  return Math.round((score / first.length) * 100);
}

// ---------- «Мае памылкі» и «Слабыя месцы» ----------
export interface AnswerEvent {
  id?: number;
  ts: number;
  task: string;
  card?: string;
  rule?: string;
  kind: string;
  verdict: Verdict;
  /** Где был ответ: урок, повторение и т. п. */
  ctx: string;
  /** Повторная попытка в том же занятии: в точность не входит. */
  retry?: true;
}

/** Карточки, на которых последняя попытка была ошибкой (и с тех пор не исправлена). */
export function mistakeCards(events: AnswerEvent[]): string[] {
  const last = new Map<string, { ts: number; v: Verdict }>();
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) if (e.card) last.set(e.card, { ts: e.ts, v: e.verdict });
  return [...last.entries()]
    .filter(([, x]) => x.v === 'wrong')
    .sort((a, b) => b[1].ts - a[1].ts)
    .map(([id]) => id);
}

export interface WeakRule {
  rule: string;
  wrong: number;
  total: number;
}

/** Правила с частыми ошибками среди последних ответов: не меньше 3 ответов и не меньше 25 % ошибок. */
export function weakRules(events: AnswerEvent[], lastN = 300): WeakRule[] {
  const recent = events.filter((e) => e.rule).sort((a, b) => b.ts - a.ts).slice(0, lastN);
  const m = new Map<string, WeakRule>();
  for (const e of recent) {
    if (!e.rule) continue;
    const w = m.get(e.rule) ?? { rule: e.rule, wrong: 0, total: 0 };
    w.total++;
    if (e.verdict === 'wrong') w.wrong++;
    m.set(e.rule, w);
  }
  return [...m.values()].filter((w) => w.total >= 3 && w.wrong / w.total >= 0.25).sort((a, b) => b.wrong / b.total - a.wrong / a.total);
}
