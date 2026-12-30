/** Награды и звания. Награда — это семья ступеней: «10 слов, 50, 100…». Полученная ступень не отбирается. */

export interface AwardStats {
  /** Самая длинная серия дней. */
  streak: number;
  /** Слова со статусом «знаю» и «выучено». */
  words: number;
  /** Освоенные правила. */
  rules: number;
  sections: number;
  perfect: number;
  texts: number;
  /** Лучший «Хуткі раўнд». */
  quick: number;
  minutes: number;
  /** Слова в своих колодах. */
  own: number;
  fixed: number;
  missions: number;
}
export type AwardId = keyof AwardStats;

/** Ступени. Для времени — в минутах: 1 ч, 5, 10, 25, 50, 100 ч. */
export const AWARDS: ReadonlyArray<{ id: AwardId; steps: readonly number[] }> = [
  { id: 'streak', steps: [3, 7, 14, 30, 60, 100, 365] },
  { id: 'words', steps: [10, 50, 100, 250, 500, 1000, 2500] },
  { id: 'rules', steps: [5, 25, 50, 100, 150, 202] },
  { id: 'sections', steps: [1, 4, 8, 16, 22] },
  { id: 'minutes', steps: [60, 300, 600, 1500, 3000, 6000] },
  { id: 'perfect', steps: [1, 5, 20, 50, 100] },
  { id: 'missions', steps: [3, 15, 50, 150, 500] },
  { id: 'fixed', steps: [10, 50, 150, 400] },
  { id: 'texts', steps: [1, 5, 11, 22] },
  { id: 'quick', steps: [8, 12, 16, 20, 25] },
  { id: 'own', steps: [1, 10, 50, 200] },
];

/** Сколько ступеней пройдено при таком значении. */
export const levelFor = (id: AwardId, value: number): number => AWARDS.find((a) => a.id === id)!.steps.filter((s) => value >= s).length;

/** Полученные ступени: семья → даты (по одной на ступень). */
export type AwardLog = Partial<Record<AwardId, string[]>>;

/** Новые ступени по сравнению с журналом. */
export function newAwards(log: AwardLog, stats: AwardStats, date: string): { log: AwardLog; won: Array<{ id: AwardId; level: number; step: number }> } {
  const next: AwardLog = { ...log };
  const won: Array<{ id: AwardId; level: number; step: number }> = [];
  for (const { id, steps } of AWARDS) {
    const had = log[id]?.length ?? 0;
    const now = levelFor(id, stats[id]);
    if (now <= had) continue;
    next[id] = [...(log[id] ?? []), ...Array<string>(now - had).fill(date)];
    // сразу несколько ступеней — показываем только верхнюю
    won.push({ id, level: now, step: steps[now - 1]! });
  }
  return { log: next, won };
}

/** Звания по очкам — птицы Беларуси, от птенца до аиста. */
export const RANKS = [
  { id: 'ptushania', xp: 0 },
  { id: 'verabej', xp: 100 },
  { id: 'sinica', xp: 300 },
  { id: 'shpak', xp: 700 },
  { id: 'lastauka', xp: 1500 },
  { id: 'salavej', xp: 3000 },
  { id: 'zhorau', xp: 6000 },
  { id: 'busel', xp: 10000 },
] as const;
export type RankId = (typeof RANKS)[number]['id'];

export function rankOf(xp: number): { i: number; id: RankId; from: number; to: number | null } {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1]!.xp) i++;
  return { i, id: RANKS[i]!.id, from: RANKS[i]!.xp, to: RANKS[i + 1]?.xp ?? null };
}

/** Звёзды урока: 1 — пройден, 2 — от 70 % верных ответов, 3 — от 90 %. */
export const starsFor = (accuracy: number): 1 | 2 | 3 => (accuracy >= 90 ? 3 : accuracy >= 70 ? 2 : 1);

/** Звёзды раздела — по самому слабому уроку, как в итогах урока: 1 — раздел пройден, 2 — каждый урок от 70 %, 3 — от 90 %. */
export function sectionStars(lessonIds: string[], done: Record<string, { best: number }>): 0 | 1 | 2 | 3 {
  if (!lessonIds.length || lessonIds.some((id) => !done[id])) return 0;
  return starsFor(Math.min(...lessonIds.map((id) => done[id]!.best)));
}
