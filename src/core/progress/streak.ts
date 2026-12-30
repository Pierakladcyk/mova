/**
 * Дни подряд и «заморозка». Пропущенный день не обнуляет счёт, если есть запас: одна заморозка даётся сразу,
 * ещё одна — за каждые семь дней подряд, в запасе — не больше двух. Замороженный день счёт не увеличивает.
 */
import { daysBetween, shiftDay } from '../day.ts';

export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7;

export interface StreakState {
  streak: number;
  /** Последний день с занятием, YYYY-MM-DD; пусто — занятий ещё не было. */
  lastActiveDate: string;
  freezes: number;
  bestStreak: number;
}
export interface StreakStep extends StreakState {
  /** Дни, которые закрыла заморозка. */
  frozen: string[];
  /** За это занятие добавилась заморозка. */
  gained: boolean;
  /** Первое занятие за день. */
  firstToday: boolean;
}

/** Занятие в день today. */
export function stepStreak(p: StreakState, today: string): StreakStep {
  const same = { ...p, frozen: [], gained: false, firstToday: false };
  if (p.lastActiveDate === today) return same;
  const gap = p.lastActiveDate ? daysBetween(p.lastActiveDate, today) : 0;
  // часы перевели назад: прошлые дни не пересчитываем
  if (gap < 0) return same;
  const missed = gap - 1;
  const saved = p.streak > 0 && missed > 0 && missed <= p.freezes;
  const goesOn = p.streak > 0 && gap > 0 && (missed === 0 || saved);
  const streak = goesOn ? p.streak + 1 : 1;
  const frozen = saved ? Array.from({ length: missed }, (_, i) => shiftDay(p.lastActiveDate, i + 1)) : [];
  const left = p.freezes - frozen.length;
  const gained = goesOn && streak % FREEZE_EVERY === 0 && left < MAX_FREEZES;
  return { streak, lastActiveDate: today, freezes: left + (gained ? 1 : 0), bestStreak: Math.max(p.bestStreak, streak), frozen, gained, firstToday: true };
}

export interface StreakNow {
  n: number;
  /** done — сегодня уже занимался; waiting — счёт ждёт сегодняшнего занятия; frozen — вчера спасла заморозка; none — счёта нет. */
  state: 'done' | 'waiting' | 'frozen' | 'none';
  /** Сколько заморозок уйдёт, если заняться сегодня. */
  use: number;
}

/** Что показать сегодня: счёт сгорает, только если пропущено больше дней, чем есть заморозок. */
export function streakNow(p: StreakState, today: string): StreakNow {
  if (!p.lastActiveDate || !p.streak) return { n: 0, state: 'none', use: 0 };
  const missed = daysBetween(p.lastActiveDate, today) - 1;
  if (missed < 0) return { n: p.streak, state: 'done', use: 0 };
  if (missed === 0) return { n: p.streak, state: 'waiting', use: 0 };
  return missed <= p.freezes ? { n: p.streak, state: 'frozen', use: missed } : { n: 0, state: 'none', use: 0 };
}
