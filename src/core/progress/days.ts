/**
 * Журнал дней: что сделано за каждый календарный день. По нему строятся календарь активности, время занятий,
 * план на день, задания дня и часть наград. Хранится в kv 'days', ключ — YYYY-MM-DD, нули не записываются.
 */
import { dayKey, shiftDay } from '../day.ts';
import type { AnswerEvent } from '../srs/session.ts';

/** Счётчики, которые за день складываются. */
export const SUMS = ['min', 'xp', 'n', 'ok', 'lessons', 'cards', 'words', 'fresh', 'texts', 'fixed', 'perfect', 'weak', 'own', 'missions'] as const;
export type Counter = (typeof SUMS)[number];
export type DayStat = Partial<Record<Counter, number>> & {
  /** Лучший «Хуткі раўнд» за день (берётся наибольший, а не сумма). */
  quick?: number;
  /** Занятий не было, но счёт дней сохранила «заморозка». */
  frozen?: true;
};
/**
 * min — минуты, xp — очки, n и ok — ответы (первые попытки) и верные из них, lessons — уроки, cards — повторённые
 * карточки курса, words — слова в «Слоўніку (вучобе)», fresh — новые слова, texts — прочитанные тексты,
 * fixed — исправленные ошибки, perfect — занятия без ошибок, weak — занятия по слабым местам,
 * own — слова, добавленные в свои колоды, missions — выполненные задания дня.
 */
export type DayLog = Record<string, DayStat>;

/** Прибавить сделанное ко дню. Исходный журнал не меняется. */
export function addToDay(log: DayLog, key: string, patch: DayStat): DayLog {
  const next: DayStat = { ...log[key] };
  for (const k of SUMS) if (patch[k]) next[k] = (next[k] ?? 0) + patch[k]!;
  if (patch.quick) next.quick = Math.max(next.quick ?? 0, patch.quick);
  if (patch.frozen) next.frozen = true;
  // занятие в «замороженный» день (например, после смены часов) важнее заморозки
  if (next.n && next.frozen) delete next.frozen;
  return { ...log, [key]: next };
}

/** Был ли в этот день хоть один ответ. */
export const isActive = (d: DayStat | undefined): boolean => !!d && ((d.n ?? 0) > 0 || (d.words ?? 0) > 0 || (d.min ?? 0) > 0);

/** Журнал за время до появления календаря: из истории ответов известны только дни и ответы, но не минуты. */
export function daysFromEvents(events: AnswerEvent[]): DayLog {
  let log: DayLog = {};
  const by = new Map<string, { n: number; ok: number; words: Set<string> }>();
  for (const e of events) {
    const k = dayKey(e.ts);
    const d = by.get(k) ?? by.set(k, { n: 0, ok: 0, words: new Set() }).get(k)!;
    d.n++;
    if (e.verdict === 'correct') d.ok++;
    if (e.ctx === 'study' && e.card) d.words.add(e.card);
  }
  for (const [k, d] of by) log = addToDay(log, k, { n: d.n, ok: d.ok, words: d.words.size });
  return log;
}

export const total = (log: DayLog, k: Counter): number => Object.values(log).reduce((s, d) => s + (d[k] ?? 0), 0);

/** Последние n дней, сегодняшний — последний. */
export function lastDays(log: DayLog, n: number, today: string): Array<{ key: string; day: DayStat }> {
  return Array.from({ length: n }, (_, i) => shiftDay(today, i - n + 1)).map((key) => ({ key, day: log[key] ?? {} }));
}

/** Насколько день был насыщенным: 0 — без занятий, 1–4 — доля от цели дня. */
export function heat(d: DayStat | undefined, goalMinutes: number): 0 | 1 | 2 | 3 | 4 {
  if (!isActive(d)) return 0;
  // у дней до появления журнала минут нет: считаем по ответам (примерно 6 ответов в минуту)
  const part = (d!.min ?? (d!.n ?? 0) / 6) / goalMinutes;
  return part >= 1.5 ? 4 : part >= 1 ? 3 : part >= 0.5 ? 2 : 1;
}

/** Месяц недельными строками, неделя с понедельника; null — дни соседних месяцев. month: YYYY-MM. */
export function monthGrid(month: string): Array<Array<string | null>> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(y, m - 1, 1, 12);
  const days = new Date(y, m, 0, 12).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: Array<string | null> = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + n, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
