/** Значок «Мовы»: всадник с поднятым мечом на синем поле и надпись «МОВА ТАРАШКЕВІЦА».
 *  Всё нарисовано кодом: всадник — knight.ts, буквы — letters.ts. */
import { ellipse, move, mul, rotate, roundRect, scale, type Item, type Matrix, type Paint, type Pt } from './engine.ts';
import { KNIGHT_CENTER, knight } from './knight.ts';
import { layer, setWord } from './letters.ts';

export const SIZE = 1024;

const lin = (from: Pt, to: Pt, ...stops: [number, string, number?][]): Paint => ({ kind: 'linear', from, to, stops });
const rad = (at: Pt, r: number, ...stops: [number, string, number?][]): Paint => ({ kind: 'radial', at, r, stops });
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;

/** Синее поле: темнее слева внизу, свет справа вверху. */
function field(): Item[] {
  return [
    { d: rect(0, 0, SIZE, SIZE), fill: lin([110, 1010], [900, 60], [0, '#131c78'], [0.3, '#10389f'], [0.58, '#0f6cc4'], [0.82, '#3fa9e4'], [1, '#a9e0fa']) },
    { d: ellipse(930, 90, 620), fill: rad([930, 90], 620, [0, '#ffffff', 0.95], [0.3, '#ffffff', 0.5], [0.65, '#ffffff', 0.13], [1, '#ffffff', 0]) },
    { d: ellipse(500, 400, 430), fill: rad([500, 400], 430, [0, '#6cc4f2', 0.42], [0.6, '#4aa9e6', 0.16], [1, '#4aa9e6', 0]) },
  ];
}

/** Светлая рамка с объёмом — только у скруглённого значка. */
function frame(): Item[] {
  const t = 38;
  const outer = roundRect(0, 0, SIZE, SIZE, 226);
  const inner = roundRect(t, t, SIZE - 2 * t, SIZE - 2 * t, 192);
  return [
    { d: outer, fill: lin([120, 1000], [900, 40], [0, '#7f86d6'], [0.45, '#a9b9ec'], [0.8, '#d3e0f7'], [1, '#e2ecfb']) },
    { d: roundRect(4, 4, SIZE - 8, SIZE - 8, 222), stroke: lin([0, 0], [0, SIZE], [0, '#9db4e2', 0.9], [0.5, '#8fa3dc', 0.5], [1, '#3b3f97', 0.55]), width: 8 },
    { items: field(), clip: inner },
    { d: inner, stroke: lin([0, t], [0, SIZE - t], [0, '#0b2a74', 0.5], [0.5, '#0b2a74', 0.12], [1, '#ffffff', 0.45]), width: 5 },
  ];
}

/** Цвет между двумя: t от 0 до 1. */
const mix = (a: string, b: string, t: number): string =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

/** «МОВА»: объёмные буквы по дуге. Каждая стоит на одной окружности и повёрнута целиком, поэтому форма букв не искажается.
 *  Снизу вверх: мягкая тень, золотые боковые грани, кант и белая лицевая сторона с фаской. */
function bigWord(y: number): Item[] {
  const k = 1.37;
  const DEEP = 20;
  const RADIUS = 1500;
  const word = setWord('МОВА', 27, (x, w) => {
    const a = (x * k) / RADIUS;
    const at = move(SIZE / 2 + RADIUS * Math.sin(a), y + RADIUS * (Math.cos(a) - 1));
    return mul(mul(mul(at, rotate((-a * 180) / Math.PI)), scale(k, k * 1.08)), move(-w / 2, -50));
  });
  /** Слой толщины: чем глубже, тем ближе к середине слова — видны боковые грани букв. */
  const deep = (i: number): Matrix => mul(move((SIZE / 2) * 0.0011 * i, i), scale(1 - 0.0011 * i, 1));
  const rim = 9.6;
  const gold = lin([0, 0], [0, 100], [0, '#fff6cf'], [0.3, '#f8d777'], [0.62, '#e5ae43'], [1, '#c4862a']);
  return [
    ...Array.from({ length: 14 }, (_, i): Item => ({ items: layer(word, mul(move(0, 9), deep(DEEP)), { fill: '#030a33', stroke: '#030a33', width: rim + (13 - i) * 2.6 }), opacity: 0.045 })),
    ...Array.from({ length: DEEP }, (_, i) => DEEP - i).flatMap((i) => layer(word, deep(i), { fill: '#6b4312', stroke: i > DEEP - 3 ? '#4a2c0a' : mix('#d09a3f', '#7a4d17', i / DEEP), width: rim, sharp: true })),
    ...layer(word, move(0, 0), { stroke: gold, width: rim, sharp: true }),
    ...word.map(({ d, m }): Item => ({
      transform: m,
      items: [
        { d, fill: '#a9bcde' },
        { clip: d, items: [{ items: [{ d, fill: lin([0, 0], [0, 100], [0, '#ffffff'], [0.5, '#fdfeff'], [1, '#e3ebf8']) }], transform: move(0, -4) }] },
        { d, stroke: '#a87220', width: 1.7, sharp: true },
      ],
    })),
  ];
}

/** «ТАРАШКЕВІЦА» — ровная строка под главным словом. */
function smallWord(y: number): Item[] {
  const k = 0.585;
  const word = setWord('ТАРАШКЕВІЦА', 16, (x, w): Matrix => mul(mul(move(SIZE / 2 + x * k, y), scale(k)), move(-w / 2, -50)));
  return [
    ...[4, 2, 0].flatMap((dy) => layer(word, move(0, dy), { stroke: '#101d5c', width: 13, sharp: true })),
    ...layer(word, move(0, 0), { fill: lin([0, 0], [0, 100], [0, '#ffffff'], [1, '#e6edf9']) }),
  ];
}

/** Всадник: масштаб и место середины. */
function rider(k: number, at: Pt): Item[] {
  const m = mul(move(at[0] - KNIGHT_CENTER[0] * k, at[1] - KNIGHT_CENTER[1] * k), scale(k));
  return [{ items: knight(), transform: m }];
}

export interface IconSpec {
  /** full — квадрат до краёв (iPhone и Android скругляют сами), rounded — скруглённый с рамкой и прозрачными углами */
  shape: 'full' | 'rounded';
  /** масштаб всего рисунка от середины: Android вырезает круг, и всё важное должно в него попасть */
  k: number;
  /** на самом мелком значке надписи нет: её не прочитать */
  words: boolean;
}

/** Какие файлы нужны и как устроен каждый. */
export const ICONS: Record<string, IconSpec & { px: number }> = {
  'mova-512.png': { px: 512, shape: 'rounded', k: 1, words: true },
  'mova-192.png': { px: 192, shape: 'rounded', k: 1, words: true },
  'mova-maskable-512.png': { px: 512, shape: 'full', k: 0.76, words: true },
  'mova-apple-180.png': { px: 180, shape: 'full', k: 1.04, words: true },
  // вкладка браузера и шапка приложения: всадник крупнее, без надписи
  'mova-96.png': { px: 96, shape: 'rounded', k: 1, words: false },
  'mova-48.png': { px: 48, shape: 'rounded', k: 1, words: false },
};

export function icon(spec: IconSpec): Item[] {
  const c = SIZE / 2;
  const scene = spec.words ? [...rider(0.94, [512, 344]), ...bigWord(712), ...smallWord(873)] : rider(1.42, [506, 516]);
  const about: Matrix = mul(mul(move(c, c), scale(spec.k)), move(-c, -c));
  return [...(spec.shape === 'full' ? field() : frame()), { items: scene, transform: about }];
}
