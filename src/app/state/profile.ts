/** Профиль ученика: очки, серия дней, минуты за сегодня (kv: 'profile'). */
import { useEffect, useState } from 'react';
import { dayKey } from '../../core/day.ts';
import { stepStreak } from '../../core/progress/streak.ts';
import { kvGet } from './db.ts';

export interface Profile {
  xp: number;
  streak: number;
  lastActiveDate: string; // YYYY-MM-DD
  todayDate: string;
  todayMinutes: number;
  wordsLearned: number;
  rulesLearned: number;
  completedSections: number[];
  /** Запас «заморозок»: пропущенный день не обнуляет счёт. */
  freezes: number;
  bestStreak: number;
}

export const EMPTY_PROFILE: Profile = {
  xp: 0, streak: 0, lastActiveDate: '', todayDate: '', todayMinutes: 0, wordsLearned: 0, rulesLearned: 0, completedSections: [],
  freezes: 1, bestStreak: 0,
};

/** Сегодняшнее число по местному времени. */
export const today = (d: Date | number = Date.now()): string => dayKey(d);

/** Минуты занятия. Оставленная открытой вкладка — не учёба: на ответ засчитывается не больше полутора минут. */
export const sessionMinutes = (startedAt: number, now: number, answers: number): number => Math.max(1, Math.min(Math.round((now - startedAt) / 60_000), 2 + Math.ceil(answers * 1.5)));

/** Учёт занятия: очки, минуты и дни подряд (пропуск начинает счёт заново, если нет «заморозки»). */
export function applyActivity(p: Profile, xp: number, minutes: number, now = new Date()): Profile {
  const t = today(now);
  const { streak, lastActiveDate, freezes, bestStreak } = stepStreak(p, t);
  const todayMinutes = (p.todayDate === t ? p.todayMinutes : 0) + minutes;
  return { ...p, xp: p.xp + xp, streak, lastActiveDate, freezes, bestStreak, todayDate: t, todayMinutes };
}

/** У профиля из прежней версии нет самой длинной серии: берём текущую. */
const full = (p: Partial<Profile> | undefined): Profile => ({ ...EMPTY_PROFILE, ...p, bestStreak: Math.max(p?.bestStreak ?? 0, p?.streak ?? 0) });

export async function getProfile(): Promise<Profile> {
  return full(await kvGet<Profile>('profile'));
}

export function useProfile(): Profile {
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  useEffect(() => {
    void getProfile().then(setProfile);
  }, []);
  return profile;
}
