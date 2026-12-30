/**
 * Интервальные повторения: алгоритм FSRS-4.5 с параметрами по умолчанию (желаемая удержанность 90 %).
 * Карточка возвращается тогда, когда вероятность вспомнить падает до 90 %.
 * Новые и забытые карточки проходят короткие шаги (1 и 10 минут) внутри дня.
 */
import { dayStart } from '../day.ts';
export type Rating = 1 | 2 | 3 | 4; // ня памятаю / з цяжкасцю / памятаю / лёгка
export type CardState = 'new' | 'learning' | 'review' | 'relearning';

export interface Card {
  id: string;
  state: CardState;
  due: number; // мс
  stability: number; // дни
  difficulty: number; // 1…10
  reps: number;
  lapses: number;
  step: number; // номер учебного шага
  lastReview: number; // мс, 0 — не было
}

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const RETENTION = 0.9;
const MIN = 60_000;
const DAY = 86_400_000;
const LEARNING_STEPS = [1 * MIN, 10 * MIN];
const RELEARNING_STEPS = [10 * MIN];
const MAX_INTERVAL_DAYS = 36500;

const clampD = (d: number) => Math.min(10, Math.max(1, d));
const initStability = (g: Rating) => Math.max(W[g - 1]!, 0.1);
const initDifficulty = (g: Rating) => clampD(W[4]! - (g - 3) * W[5]!);

export function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

/** Интервал (дни), при котором удержанность падает до RETENTION. */
export function intervalDays(stability: number): number {
  const i = (stability / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(i)));
}

function nextDifficulty(d: number, g: Rating): number {
  const next = d - W[6]! * (g - 3);
  return clampD(W[7]! * initDifficulty(4) + (1 - W[7]!) * next);
}

function recallStability(d: number, s: number, r: number, g: Rating): number {
  const hard = g === 2 ? W[15]! : 1;
  const easy = g === 4 ? W[16]! : 1;
  return s * (Math.exp(W[8]!) * (11 - d) * Math.pow(s, -W[9]!) * (Math.exp(W[10]! * (1 - r)) - 1) * hard * easy + 1);
}

function forgetStability(d: number, s: number, r: number): number {
  return Math.min(s, W[11]! * Math.pow(d, -W[12]!) * (Math.pow(s + 1, W[13]!) - 1) * Math.exp(W[14]! * (1 - r)));
}

export function newCard(id: string, now = Date.now()): Card {
  return { id, state: 'new', due: now, stability: 0, difficulty: 0, reps: 0, lapses: 0, step: 0, lastReview: 0 };
}

/** Ответ ученика по карточке → новое состояние карточки. */
export function review(card: Card, g: Rating, now = Date.now()): Card {
  const c: Card = { ...card, reps: card.reps + 1, lastReview: now };
  if (card.state === 'new') {
    c.stability = initStability(g);
    c.difficulty = initDifficulty(g);
  } else {
    const elapsed = Math.max(0, (now - card.lastReview) / DAY);
    const r = retrievability(elapsed, card.stability);
    c.difficulty = nextDifficulty(card.difficulty, g);
    if (card.state === 'review') {
      c.stability = g === 1 ? forgetStability(card.difficulty, card.stability, r) : recallStability(card.difficulty, card.stability, r, g);
    } else if (g >= 3 && elapsed >= 1) {
      c.stability = recallStability(card.difficulty, card.stability, r, g);
    }
  }
  const steps = card.state === 'review' || card.state === 'relearning' ? RELEARNING_STEPS : LEARNING_STEPS;
  const learning = card.state === 'new' || card.state === 'learning' || card.state === 'relearning';
  if (g === 4 || (learning && g === 3 && card.step + 1 >= steps.length) || (card.state === 'review' && g >= 2)) {
    c.state = 'review';
    c.step = 0;
    c.due = now + intervalDays(c.stability) * DAY;
  } else if (g === 1) {
    if (card.state === 'review') c.lapses = card.lapses + 1;
    c.state = card.state === 'review' || card.state === 'relearning' ? 'relearning' : 'learning';
    c.step = 0;
    c.due = now + (card.state === 'review' || card.state === 'relearning' ? RELEARNING_STEPS[0]! : LEARNING_STEPS[0]!);
  } else {
    // «цяжка» повторяет шаг, «памятаю» переходит к следующему
    c.state = card.state === 'new' ? 'learning' : card.state;
    c.step = g === 3 ? card.step + 1 : card.step;
    c.due = now + (steps[Math.min(c.step, steps.length - 1)] ?? 10 * MIN) * (g === 2 ? 1.5 : 1);
  }
  return c;
}

/** Меньше этого срока после ответа карточка не возвращается, даже если наступило новое число (занятие около полуночи). */
const REST = 12 * 60 * MIN;
/**
 * Пора ли повторять. Короткие учебные шаги считаются по минутам, а повторения — по дням: карточка с сегодняшним числом
 * доступна с утра, а не с того часа, когда её повторяли в прошлый раз.
 */
export function isDue(c: Card, now = Date.now()): boolean {
  if (c.state === 'new') return false;
  return c.due <= now || (c.state === 'review' && dayStart(c.due) <= dayStart(now) && now - c.lastReview >= REST);
}

/** Карточки, которые пора повторить, — самые «просроченные» первыми. */
export function dueCards(cards: Card[], now = Date.now()): Card[] {
  return cards.filter((c) => isDue(c, now)).sort((a, b) => a.due - b.due);
}

/** Прогноз по календарным дням: сколько карточек придёт сегодня (включая просроченные), завтра и т. д. */
export function forecast(cards: Card[], days = 7, now = Date.now()): number[] {
  const out = new Array(days).fill(0) as number[];
  const today = dayStart(now);
  for (const c of cards) {
    if (c.state === 'new') continue;
    const d = Math.round((dayStart(c.due) - today) / DAY);
    if (d < days) out[Math.max(0, d)]!++;
  }
  return out;
}
