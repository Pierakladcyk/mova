/**
 * Картинка на главной: какое сейчас время года, где солнце и какого цвета небо. Всё считается по часам устройства —
 * без сети и без места, где находится ученик: восход и заход взяты средние для Беларуси.
 */
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export type DayPart = 'morning' | 'day' | 'evening' | 'night';
export type Rgb = readonly [number, number, number];

/** Время года по месяцу (0 — январь). */
export const seasonOf = (month: number): Season => (month === 11 || month <= 1 ? 'winter' : month <= 4 ? 'spring' : month <= 7 ? 'summer' : 'autumn');

/** Приветствие: утро с пяти, день с одиннадцати, вечер с восемнадцати, ночь с одиннадцати вечера. */
export const dayPart = (hour: number): DayPart => (hour < 5 || hour >= 23 ? 'night' : hour < 11 ? 'morning' : hour < 18 ? 'day' : 'evening');

/** Восход и заход солнца в середине месяца, в часах: январь … декабрь. */
const SUN: ReadonlyArray<readonly [number, number]> = [
  [9.3, 17.2], [8.4, 18.3], [7.3, 19.2], [6.1, 20.2], [5.1, 21.1], [4.6, 21.7],
  [4.9, 21.6], [5.7, 20.7], [6.7, 19.5], [7.6, 18.3], [8.6, 17.2], [9.3, 16.8],
];

export const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as unknown as Rgb;
export const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const css = (c: Rgb, alpha = 1): string => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(' ')} / ${Math.round(alpha * 1000) / 1000})`;

/** Краски неба и света: верх, середина, низ, полоса у горизонта, дымка, свет на земле, освещённая и теневая сторона облака. */
export interface Palette {
  top: Rgb;
  mid: Rgb;
  low: Rgb;
  edge: Rgb;
  haze: Rgb;
  /** Множитель цвета земли: день — 1, ночь — темно и сине. */
  light: Rgb;
  cloud: Rgb;
  shade: Rgb;
}
const pal = (top: string, mid: string, low: string, edge: string, haze: string, light: Rgb, cloud: string, shade: string): Palette => ({
  top: hex(top), mid: hex(mid), low: hex(low), edge: hex(edge), haze: hex(haze), light, cloud: hex(cloud), shade: hex(shade),
});
const mixPalette = (a: Palette, b: Palette, k: number): Palette =>
  Object.fromEntries((Object.keys(a) as Array<keyof Palette>).map((x) => [x, mix(a[x], b[x], k)])) as unknown as Palette;

const NIGHT = pal('#0a1430', '#142551', '#27406f', '#35517f', '#1e315c', [0.3, 0.38, 0.6], '#3d5180', '#1a2a50');
const DAWN = pal('#29508f', '#6a6fa8', '#eaa58c', '#ffd8a4', '#d9b3ae', [0.93, 0.84, 0.86], '#ffdccb', '#a58bb0');
const GOLD = pal('#2a5a9c', '#6f7fae', '#f6b36c', '#ffe0a0', '#e8c39a', [1.06, 0.92, 0.72], '#ffe6c0', '#b98f95');
const DUSK = pal('#1b2c60', '#4c4583', '#cf6a70', '#f5a56a', '#8c6590', [0.66, 0.55, 0.68], '#e9949a', '#5a4a80');
const DAY: Record<Season, Palette> = {
  winter: pal('#2f669f', '#5e92c0', '#c3daea', '#eaf2f7', '#cfe0ec', [0.97, 0.99, 1.03], '#ffffff', '#b9cadb'),
  spring: pal('#22679f', '#4d95c8', '#bcdff0', '#e9f5f6', '#c9e1e6', [1, 1, 0.98], '#ffffff', '#b8cbdc'),
  summer: pal('#175ca8', '#3a87ca', '#a4d3ef', '#def0f6', '#bcdcea', [1.02, 1.01, 0.96], '#ffffff', '#b3c8de'),
  autumn: pal('#2a609b', '#5b8dbb', '#c8d9e2', '#f3ecdc', '#d3d8d6', [1, 0.97, 0.92], '#fdfaf4', '#b6bfcc'),
};

export interface Look {
  season: Season;
  sky: Palette;
  /** 0 — день, 1 — глубокая ночь: от этого зависят звёзды и свет в окнах. */
  night: number;
  /** Солнце или луна: место на небе в долях ширины и высоты неба; null — за горизонтом. */
  sun: { x: number; y: number } | null;
  moon: { x: number; y: number; phase: number } | null;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/** Возраст луны: 0 — новолуние, 0,5 — полнолуние. Отсчёт от новолуния 6 января 2000 года. */
export const moonPhase = (t: number): number => {
  const p = ((t - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000 / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
};

/** Вид картинки в данную минуту. season — время года из настроек; по умолчанию — настоящее. */
export function lookAt(now: Date, season: Season = seasonOf(now.getMonth())): Look {
  // выбрано лето — и день летний: берём середину лета
  const month = season === seasonOf(now.getMonth()) ? now.getMonth() : { winter: 0, spring: 3, summer: 6, autumn: 9 }[season];
  const [rise, set] = SUN[month]!;
  const h = now.getHours() + now.getMinutes() / 60;
  const day = DAY[season];
  // ключевые моменты суток и краски; между ними цвета плавно переходят друг в друга
  const keys: Array<[number, Palette, number]> = [
    [rise - 1, NIGHT, 1],
    [rise, DAWN, 0.35],
    [rise + 1.3, day, 0],
    [set - 1.7, day, 0],
    [set - 0.5, GOLD, 0.1],
    [set + 0.3, DUSK, 0.5],
    [set + 1.1, NIGHT, 1],
  ];
  let sky = NIGHT;
  let night = 1;
  for (let i = 0; i + 1 < keys.length; i++) {
    const [a, pa, na] = keys[i]!;
    const [b, pb, nb] = keys[i + 1]!;
    if (h >= a && h <= b) {
      const k = (h - a) / (b - a);
      sky = mixPalette(pa, pb, k);
      night = na + (nb - na) * k;
    }
  }
  const s = (h - rise) / (set - rise);
  const nightLen = 24 - (set - rise);
  const m = ((h - set + 24) % 24) / nightLen;
  return {
    season,
    sky,
    night,
    // солнце и луна идут по правой половине неба, чтобы не светить в надпись
    sun: s > -0.02 && s < 1.02 ? { x: 0.6 + 0.32 * clamp(s), y: 0.9 - 0.72 * Math.sin(Math.PI * clamp(s)) } : null,
    moon: m > 0.06 && m < 0.94 ? { x: 0.62 + 0.28 * m, y: 0.72 - 0.5 * Math.sin(Math.PI * m), phase: moonPhase(now.getTime()) } : null,
  };
}
