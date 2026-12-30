/**
 * Задания дня: три небольших задания, за каждое — дополнительные очки. Набор зависит только от даты и от того,
 * что ученику сейчас доступно: невыполнимых заданий не бывает.
 */
import { rng } from '../course/generate.ts';
import type { DayStat } from './days.ts';

export type MissionKind = 'xp' | 'lesson' | 'cards' | 'words' | 'perfect' | 'quick' | 'text' | 'fixed' | 'weak' | 'own';
export interface Mission {
  k: MissionKind;
  n: number;
}
export const MISSION_XP = 10;
export const MISSIONS_A_DAY = 3;

export interface MissionCtx {
  goal: number;
  hasLesson: boolean;
  /** Пройден хотя бы один урок: доступны быстрый раунд и занятия на повторение. */
  started: boolean;
  due: number;
  /** Слова, которые ждут в «Слоўніку (вучобе)»: повторения и новые. */
  words: number;
  mistakes: number;
  weak: number;
  unreadText: boolean;
  quickBest: number;
}

const size = (goal: number, five: number, ten: number, twenty: number, thirty: number) => (goal >= 30 ? thirty : goal >= 20 ? twenty : goal >= 10 ? ten : five);
const seedOf = (date: string) => [...date].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export function pickMissions(date: string, c: MissionCtx): Mission[] {
  const r = rng(seedOf(date));
  const cards = Math.min(size(c.goal, 8, 12, 20, 30), c.due);
  const words = Math.min(size(c.goal, 5, 10, 15, 20), c.words);
  /** [задание, вес]: чем больше вес, тем чаще выпадает. */
  const pool: Array<[Mission, number]> = [[{ k: 'xp', n: size(c.goal, 15, 30, 50, 80) }, 2]];
  if (c.hasLesson) pool.push([{ k: 'lesson', n: size(c.goal, 1, 1, 2, 2) }, 3]);
  if (cards >= 5) pool.push([{ k: 'cards', n: cards }, 3]);
  if (words >= 3) pool.push([{ k: 'words', n: words }, 3]);
  if (c.started) pool.push([{ k: 'perfect', n: 1 }, 1.5], [{ k: 'quick', n: Math.min(25, Math.max(6, Math.round(c.quickBest * 0.8))) }, 1.5]);
  if (c.mistakes >= 1) pool.push([{ k: 'fixed', n: Math.min(3, c.mistakes) }, 2]);
  if (c.weak >= 1) pool.push([{ k: 'weak', n: 1 }, 2]);
  if (c.unreadText) pool.push([{ k: 'text', n: 1 }, 1.5]);
  pool.push([{ k: 'own', n: 1 }, 0.7]);
  const out: Mission[] = [];
  while (out.length < MISSIONS_A_DAY && pool.length) {
    let x = r() * pool.reduce((s, [, w]) => s + w, 0);
    let i = 0;
    while (i < pool.length - 1 && (x -= pool[i]![1]) > 0) i++;
    out.push(pool.splice(i, 1)[0]![0]);
  }
  return out;
}

const COUNTER = { xp: 'xp', lesson: 'lessons', cards: 'cards', words: 'words', perfect: 'perfect', quick: 'quick', text: 'texts', fixed: 'fixed', weak: 'weak', own: 'own' } as const;

/** Сколько уже сделано (не больше, чем нужно). */
export const missionDone = (m: Mission, d: DayStat | undefined): number => Math.min(m.n, d?.[COUNTER[m.k]] ?? 0);
