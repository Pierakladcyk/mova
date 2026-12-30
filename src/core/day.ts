/**
 * Календарные дни по местному времени ученика. Счёт по числам, а не «минус 24 часа»: в день перевода часов сутки
 * длятся 23 или 25 часов, и серия дней иначе сбилась бы.
 */
const pad = (n: number) => String(n).padStart(2, '0');

/** Число в виде 2026-12-24. */
export function dayKey(t: Date | number = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** День через n дней от данного (n может быть отрицательным). */
export function shiftDay(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d + n, 12));
}

/** Сколько дней от a до b. */
export function daysBetween(a: string, b: string): number {
  const at = (k: string) => {
    const [y, m, d] = k.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((at(b) - at(a)) / 86_400_000);
}

/** Начало календарного дня. */
export function dayStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
