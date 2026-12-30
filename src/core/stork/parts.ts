/** Бусел (белый аист) — талисман «Мовы». Нарисован кодом с нуля: строение настоящей птицы, каждое перо — отдельная
 *  фигура. Здесь части тела в покое; двигает и собирает их вместе rig.ts, поэтому файлов с картинками нет. */
import { ellipse, move, mul, P, random, rotate, sample, smooth, tube, type Item, type Knot, type Matrix, type Paint, type Pt, type Shape } from '../draw/shapes.ts';

const INK = '#53637d'; // контур
const EDGE = '#93a7c1'; // край белого пера
export const LINE = 5.5;

type Stops = [number, string, number?][];
const lin = (from: Pt, to: Pt, ...stops: Stops): Paint => ({ kind: 'linear', from, to, stops });
const rad = (at: Pt, r: number, ...stops: Stops): Paint => ({ kind: 'radial', at, r, stops });
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mix = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

// ---------- перо ----------
interface Feather {
  at: Pt;
  /** куда смотрит кончик, градусы (0 — вправо, 90 — вниз) */
  angle: number;
  len: number;
  w: number;
  /** изгиб: доля длины, на которую кончик уходит в сторону */
  bend?: number;
  /** острый кончик (длинные перья на груди) */
  sharp?: boolean;
}
const place = (f: Feather) => {
  const r = (f.angle * Math.PI) / 180;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  return (u: number, v: number): Pt => {
    const x = u * f.len;
    const y = v * f.w + (f.bend ?? 0) * u * u * f.len;
    return [f.at[0] + x * c - y * s, f.at[1] + x * s + y * c];
  };
};
const side = (f: Feather, k: number): Knot[] => (f.sharp ? [[0, 0.3 * k], [0.32, 0.5 * k], [0.72, 0.34 * k]] : [[0, 0.3 * k], [0.36, 0.48 * k], [0.8, 0.45 * k]]);
const put = (f: Feather, k: Knot[]): Knot[] => {
  const p = place(f);
  return k.map(([u, v, c]) => [...p(u, v), c] as Knot);
};
const tip = (f: Feather): Knot => [1, 0, f.sharp ? 1 : 0];
const featherPath = (f: Feather): string => smooth(put(f, [...side(f, -1), tip(f), ...side(f, 1).reverse()]));
/** Только край у кончика — так перо мягко выходит из-под соседних. */
const tipEdge = (f: Feather): string => smooth(put(f, [...side(f, -1).slice(1), tip(f), ...side(f, 1).slice(1).reverse()]), false);
const shaft = (f: Feather, from: number, to: number): string => {
  const p = place(f);
  return P.M(p(from, 0)) + P.Q(p((from + to) / 2, 0), p(to, 0));
};

/** Ряд перьев: основания на плавной линии; угол, длина и ширина меняются вдоль неё. */
function row(n: number, line: Pt[], ang: [number, number], len: [number, number], w: [number, number], rnd: () => number, bend = 0, sharp = false): Feather[] {
  const pts = sample(line, 24);
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    return {
      at: pts[Math.round(t * (pts.length - 1))]!,
      angle: lerp(ang[0], ang[1], t) + (rnd() - 0.5) * 6,
      len: lerp(len[0], len[1], t) * (0.94 + rnd() * 0.12),
      w: lerp(w[0], w[1], t) * (0.95 + rnd() * 0.1),
      bend,
      sharp,
    };
  });
}
const outline = (fs: Feather[], more = ''): Shape => ({ d: fs.map(featherPath).join('') + more, stroke: INK, width: LINE });

function blackFeather(f: Feather): Shape[] {
  const p = place(f);
  return [
    { d: featherPath(f), fill: lin(p(0.1, -0.5), p(0.75, 0.6), [0, '#151b29'], [0.45, '#2c3a55'], [1, '#161d2c']) },
    { d: tipEdge(f), stroke: '#6b7fa3', width: 1.5 },
    { d: shaft(f, 0.05, 0.93), stroke: '#475a80', width: 1.3 },
  ];
}
/** soft: 0 — чёткое перо, 1 — едва заметное (у плеча и на груди); shade — перо в тени;
 *  fade — основание прозрачное, чтобы перо выходило из соседних без края. */
function whiteFeather(f: Feather, soft = 0, shade = false, fade = soft > 0.6): Shape[] {
  const p = place(f);
  const stops: Stops = shade
    ? [[0, '#c9d5e4'], [0.55, '#e6edf5'], [1, '#f4f7fb']]
    : fade
      ? [[0, '#ffffff', 0], [0.45, '#f9fbfd'], [1, '#ffffff']]
      : [[0, '#dbe4ef'], [0.55, '#f8fafc'], [1, '#ffffff']];
  return [
    { d: featherPath(f), fill: lin(p(0, 0), p(1, 0), ...stops) },
    { d: tipEdge(f), stroke: EDGE, width: 1.7, opacity: 1 - soft * 0.65 },
    ...(soft > 0.7 ? [] : [{ d: shaft(f, 0.3, 0.88), stroke: '#c3cfdf', width: 1.2, opacity: 1 - soft * 0.6 }]),
  ];
}

// ---------- туловище ----------
const BODY_D = smooth([
  [336, 284], [290, 304], [240, 338], [184, 374], [136, 412], [104, 448], [96, 478],
  [120, 504], [164, 514], [210, 520], [262, 524], [316, 510], [362, 474], [393, 424], [406, 368], [401, 316], [384, 288],
]);
/** Тёмный силуэт чуть крупнее тела: поверх него ложится белое, и по краю остаётся контур. */
export const BODY_EDGE: Item[] = [{ d: BODY_D, fill: '#ffffff', stroke: INK, width: LINE }];
export const BODY: Item[] = [{ d: BODY_D, fill: lin([410, 300], [200, 540], [0, '#ffffff'], [0.5, '#f0f4f9'], [1, '#c2cfe0']) }];

const feathersOf = (fs: Feather[], soft: number, shade = false): Item[] => [outline(fs), ...fs.flatMap((f) => whiteFeather(f, soft, shade))];
/** Хвост — белые перья под чёрными маховыми. */
export const TAIL: Item[] = feathersOf(row(5, [[150, 500], [142, 478], [136, 456]], [172, 156], [118, 104], [26, 24], random(31), 0.02), 0, true);
/** Перья на голени: книзу сужаются. Начало координат — тазобедренный сустав. */
export const THIGH_NEAR: Item[] = feathersOf(row(7, [[-32, -4], [-2, 2], [34, -12]], [78, 108], [62, 66], [22, 22], random(41), 0, true), 0.75, true);
export const THIGH_FAR: Item[] = feathersOf(row(5, [[-26, -2], [-2, 4], [24, -2]], [78, 106], [54, 56], [20, 20], random(43), 0, true), 0.75, true);

// ---------- сложенное крыло ----------
interface Folded {
  /** силуэт верхних перьев, лежит позади тела: виден только там, где крыло выступает за спину */
  under: Item[];
  /** тень крыла на теле */
  shade: Item[];
  black: Item[];
  white: Item[];
}
export const WING: Folded = (() => {
  const rnd = random(7);
  const black = [
    ...row(6, [[250, 458], [232, 440], [208, 410]], [165, 152], [222, 178], [28, 27], rnd, 0.03),
    ...row(9, [[334, 420], [296, 440], [246, 434], [206, 386]], [170, 149], [112, 158], [30, 29], rnd, 0.04),
  ];
  const white: [Feather[], number][] = [
    [row(8, [[362, 404], [314, 414], [262, 396], [222, 352]], [170, 148], [78, 90], [38, 35], rnd, 0.05), 0],
    [row(8, [[374, 380], [328, 386], [280, 368], [242, 332]], [168, 148], [66, 74], [34, 32], rnd, 0.05), 0.15],
    [row(8, [[380, 356], [338, 360], [296, 344], [264, 316]], [166, 148], [54, 60], [30, 28], rnd, 0.05), 0.35],
    [row(7, [[380, 334], [346, 336], [312, 324], [288, 304]], [164, 146], [46, 50], [26, 25], rnd, 0.05), 0.6],
  ];
  // длинные перья плеча: спадают со спины поверх крыла
  const back = row(5, [[336, 312], [312, 300], [290, 302]], [157, 147], [92, 116], [27, 27], rnd, 0.05);
  const outer = [...black, ...white.slice(0, 2).flatMap(([f]) => f.slice(1))];
  const upper = [...white.slice(2).flatMap(([f]) => f.slice(4)), ...back.slice(2)];
  /** Гладкий сгиб крыла: под ним прячутся основания перьев. */
  const bend: Shape = {
    d: smooth([[296, 296], [344, 300], [378, 318], [394, 352], [391, 388], [372, 412], [346, 420, 1], [316, 408], [304, 372], [294, 330]]),
    fill: lin([396, 340], [318, 364], [0, '#ffffff'], [0.3, '#ffffff', 0.95], [0.62, '#ffffff', 0.45], [1, '#ffffff', 0]),
  };
  return {
    under: [outline(upper), { d: upper.map(featherPath).join(''), fill: '#ffffff' }],
    shade: [0, 7, 14, 21].map((k): Shape => ({ d: smooth([[362, 419], [336, 441 + k * 0.6], [300, 464 + k], [236, 484 + k], [150, 506 + k * 0.6], [110, 500], [230, 440], [330, 410]]), fill: '#5b7196', opacity: 0.08 })),
    // только края у кончиков: основания прозрачные, под ними контур был бы виден
    black: [{ d: outer.map(tipEdge).join(''), stroke: INK, width: 5 }, ...black.flatMap(blackFeather)],
    white: [
      ...white.flatMap(([f, soft]) => f.flatMap((x) => whiteFeather(x, soft))),
      bend,
      { d: smooth([[374, 316], [391, 344], [392, 380], [376, 408], [350, 420]], false), stroke: EDGE, width: 2.2, opacity: 0.85 },
      ...back.flatMap((x) => whiteFeather(x, 0.35, false, true)),
    ],
  };
})();
/** Плечо: вокруг него поворачивается крыло. */
export const SHOULDER: Pt = [372, 366];
/** Кисть поднятого крыла: на ней держатся первые маховые перья. */
export const WRIST: Pt = [308, 182];

// ---------- поднятое крыло ----------
interface Raised {
  /** контуры и перья трёх частей: кисть, предплечье, белые кроющие с «рукой» */
  edge: [Item[], Item[], Item[]];
  fill: [Item[], Item[], Item[]];
}
function raised(rnd: () => number, far: boolean): Raised {
  const hand = row(8, [[306, 176], [300, 196], [298, 222]], [256, 218], [168, 188], [27, 29], rnd, 0.03);
  const fore = row(9, [[298, 238], [302, 280], [312, 330], [322, 380]], [214, 186], [184, 140], [33, 35], rnd, 0.03);
  const white: [Feather[], number][] = [
    [row(10, [[306, 196], [316, 256], [334, 322], [344, 386]], [240, 187], [66, 80], [33, 39], rnd, 0.04), 0],
    [row(9, [[314, 202], [330, 254], [350, 316], [360, 376]], [238, 187], [50, 64], [28, 35], rnd, 0.04), 0.2],
    [row(8, [[320, 208], [340, 252], [360, 308], [372, 364]], [236, 188], [38, 50], [24, 31], rnd, 0.04), 0.45],
  ];
  const arm = tube([[378, 372], [374, 320], [354, 264], [327, 214], [308, 178]], [17, 17, 15, 12, 8]);
  return {
    edge: [[outline(hand)], [outline(fore)], [outline(white.flatMap(([f]) => f), arm)]],
    fill: [
      hand.flatMap(blackFeather),
      fore.flatMap(blackFeather),
      [...white.flatMap(([f, soft]) => f.flatMap((x) => whiteFeather(x, soft, far))), { d: arm, fill: far ? '#e3eaf3' : lin([392, 300], [330, 320], [0, '#ffffff'], [0.6, '#ffffff', 0.9], [1, '#ffffff', 0]) }],
    ],
  };
}
export const WING_NEAR = raised(random(11), false);
export const WING_FAR = raised(random(5), true);
/** Дальнее крыло видно чуть правее и повёрнутым. */

/** Спина и бок под поднятым крылом. */
export const FLANK: Item[] = (() => {
  const rnd = random(19);
  const rows = [
    row(6, [[330, 470], [250, 486], [170, 474]], [172, 178], [70, 74], [36, 34], rnd, 0.04),
    row(7, [[372, 436], [290, 456], [190, 440]], [170, 172], [70, 78], [36, 34], rnd, 0.04),
    row(7, [[384, 400], [300, 420], [214, 398]], [168, 164], [70, 80], [36, 34], rnd, 0.04),
  ];
  const root = row(6, [[380, 372], [340, 384], [300, 362]], [168, 158], [72, 92], [35, 32], rnd, 0.04);
  return [{ items: [...rows.flatMap((r) => r.flatMap((f) => whiteFeather(f, 0.72))), ...root.flatMap((f) => whiteFeather(f, 0.3, false, true))], clip: BODY_D }];
})();

// ---------- голова (клюв смотрит вправо, центр черепа — 0,0) ----------
export const SKULL_D = smooth([[50, -11], [38, -23], [18, -33], [-8, -36], [-30, -27], [-42, -6], [-38, 18], [-18, 32], [10, 33], [34, 26], [50, 12]]);
export const SKULL_EDGE: Item[] = [{ d: SKULL_D, stroke: INK, width: LINE }];
export const SKULL: Item[] = [{ d: SKULL_D, fill: '#ffffff' }];
/** Мягкая тень под затылком и горлом, чтобы голова не выглядела шариком на шее. */
const soft = (at: Pt, r: number, a: number): Shape => ({ d: ellipse(at[0], at[1], r), fill: rad(at, r, [0, '#8ea4c4', a], [0.5, '#8ea4c4', a * 0.62], [1, '#8ea4c4', 0]) });
export const SKULL_SHADE: Item[] = [soft([-52, 16], 58, 0.34), soft([6, 50], 46, 0.42)];

export const BEAK_TOP: Item[] = [
  { d: smooth([[44, -18, 1], [72, -14], [130, -6], [184, 4], [210, 11, 1], [150, 12], [92, 9], [50, 6, 1]]), fill: lin([92, -15], [88, 12], [0, '#f48f66'], [0.32, '#e8573a'], [1, '#cc3a20']), stroke: '#86200d', width: 2 },
  { d: smooth([[66, -10], [122, -2], [176, 6]], false), stroke: '#ffc7ab', width: 2.6, opacity: 0.6 },
  { d: smooth([[70, -3], [82, -1], [94, 1]], false), stroke: '#8d2310', width: 2.8 },
];
export const BEAK_LOW: Item[] = [{ d: smooth([[46, 4, 1], [92, 9], [150, 12], [208, 11, 1], [170, 18], [112, 21], [70, 22], [44, 21, 1]]), fill: lin([90, 8], [88, 24], [0, '#cb3a20'], [1, '#a62711']), stroke: '#86200d', width: 2 }];
/** Раскрытый клюв изнутри. */
export const mouth = (open: number): Shape => ({ d: smooth([[46, 4, 1], [128, 11 - open * 1.2, 1], [106, 11 + open * 0.1], [128, 11 + open * 1.5, 1], [46, 14, 1]]), fill: '#5e1408' });
/** Перья заходят на основание клюва. */
export const CHEEK: Item[] = [{ d: smooth([[34, -19], [44, -15.5], [51, -9], [54, 0], [51, 9], [44, 16], [34, 20], [28, 8], [27, -8]]), fill: '#ffffff' }];

const SKIN = '#1b2030'; // чёрная кожа вокруг глаза
export type EyeKind = 'open' | 'happy' | 'sad' | 'up' | 'laugh';
function eye(kind: EyeKind): Item[] {
  // конец пятна у клюва приподнят — взгляд добрый
  const patch: Knot[] = kind === 'sad'
    ? [[-9, 6], [-6, -5], [4, -15], [16, -20], [28, -20], [40, -19], [51, -15, 1], [40, -8], [28, 0], [16, 7], [2, 10]]
    : [[-6, 2], [-5, -10], [4, -19], [16, -20], [28, -17], [40, -15], [51, -13, 1], [40, -6], [29, 1], [18, 7], [5, 8]];
  const items: Item[] = [{ d: smooth(patch), fill: SKIN }];
  const [x, y] = [9, -6];
  const cheek: Shape = { d: smooth([[-8, 13.4], [2, 17.4], [14, 16.8], [25, 11.6]], false), stroke: '#b3c3d8', width: 2.4 };
  // зажмурился от радости
  if (kind === 'laugh') return [...items, { d: smooth([[-1, -1.5], [3.5, -8], [10.5, -10.6], [17.5, -8], [22, -1.5]], false), stroke: '#ffffff', width: 3.2 }, cheek];
  const [dx, dy] = kind === 'up' ? [2.6, -3.4] : kind === 'sad' ? [1.4, 2.6] : [0.8, -0.4];
  const big = kind === 'happy' ? 12.4 : 11.6;
  items.push({ d: ellipse(x, y, big), fill: rad([8, -3], 12.5, [0, '#8a6547'], [0.5, '#553c2d'], [1, '#1a1411']) }, { d: ellipse(x + dx, y + dy, big - 4), fill: '#0b0a0d' });
  if (kind === 'sad') {
    items.push({ d: ellipse(x + 4.4, y + 1.4, 2.7), fill: '#ffffff' });
    // верхнее веко приспущено
    items.push({ d: smooth([[-4.4, -1, 1], [-1, -11], [8, -19], [17, -17.4], [21.6, -9.6, 1], [13, -7.4], [4, -4.4]]), fill: '#2b3449' });
    items.push({ d: smooth([[-4, -1.2], [4, -4.6], [13, -7.6], [21.2, -9.4]], false), stroke: '#6b7b97', width: 1.9 });
    return items;
  }
  items.push({ d: ellipse(x + dx + 4, y + dy - 4.2, kind === 'happy' ? 4.8 : 4.1), fill: '#ffffff' }, { d: ellipse(x - 3.4, y + 4.4, kind === 'happy' ? 2.6 : 2), fill: '#ffffff', opacity: 0.75 });
  if (kind === 'happy') items.push(cheek);
  return items;
}
export const EYES: Record<EyeKind, Item[]> = { open: eye('open'), happy: eye('happy'), sad: eye('sad'), up: eye('up'), laugh: eye('laugh') };
/** Веко опускается сверху: 0 — глаз открыт, 1 — закрыт. */
export const lid = (k: number): Shape => ({ d: ellipse(9.5, -19.2 + 13 * k, 13, 13 * k), fill: SKIN });

// ---------- василёк ----------
/** Клюв держит стебель в этой точке. */
export const GRIP: Pt = [132, 2];
/** Стебель поперёк клюва, цветок сверху. Координаты — как у головы. */
export const FLOWER: Item[] = (() => {
  const rnd = random(7);
  const at: Pt = [150, -52];
  const stem = tube([[112, 66], [122, 32], [133, -6], [145, -40]], [2.6, 2.4, 2.4, 3]);
  const leaf = (p: Pt, angle: number, len: number): Shape[] => {
    const l: Feather = { at: p, angle, len, w: 10, bend: 0.18, sharp: true };
    return [{ d: featherPath(l), fill: '#6da356', stroke: '#3f6f35', width: 1.6 }, { d: shaft(l, 0.05, 0.85), stroke: '#4c8040', width: 1.2 }];
  };
  // цветок-воронка с зубчиками
  const petal = (angle: number, len: number, w: number, c: [string, string]): Shape => {
    const l: Feather = { at, angle, len, w };
    const k: Knot[] = [[0.12, -0.1], [0.55, -0.3], [0.86, -0.56, 1], [0.84, -0.26, 1], [1.02, -0.2, 1], [0.9, 0, 1], [1.02, 0.2, 1], [0.84, 0.26, 1], [0.86, 0.56, 1], [0.55, 0.3], [0.12, 0.1]];
    return { d: smooth(put(l, k)), fill: lin(at, place(l)(1, 0), [0, c[1]], [1, c[0]]), stroke: '#23399a', width: 1.5 };
  };
  const items: Item[] = [...leaf([121, 38], 214, 38), ...leaf([129, 8], 330, 32), { d: stem, fill: '#5d9447', stroke: '#3f6f35', width: 1.6 }];
  items.push({ d: ellipse(at[0] - 3, at[1] + 12, 9, 11.5), fill: lin([141, 0], [156, 0], [0, '#4d7f3b'], [1, '#7fb562']), stroke: '#3f6f35', width: 1.6 });
  const outer = Array.from({ length: 9 }, (_, i) => petal(-90 + i * 40 + (rnd() - 0.5) * 12 + 18, 37 + rnd() * 5, 25, ['#7c9dff', '#3a5ae0']));
  // светлая кайма: на ночном синем фоне синий цветок иначе не виден
  items.push(...outer.map((x): Shape => ({ d: x.d, stroke: '#eef2ff', width: 7 })), ...outer);
  for (let i = 0; i < 7; i++) items.push(petal(-90 + i * 51 + (rnd() - 0.5) * 16, 25 + rnd() * 4, 19, ['#a9c0ff', '#4a68e2']));
  for (let i = 0; i < 11; i++) {
    const r = (i * 137.5 * Math.PI) / 180;
    const q = 2.6 * Math.sqrt(i);
    items.push({ d: ellipse(at[0] + Math.cos(r) * q, at[1] + Math.sin(r) * q, 2.4), fill: i % 3 ? '#5a2c93' : '#8a4fc4' });
  }
  return items;
})();

// ---------- ноги ----------
const LEG_LINE = '#86200d';
/** Нога: hip — тазобедренный сустав, knee — сустав, который у птиц гнётся назад, foot — стопа.
 *  curl: 0 — лапа стоит на земле, 1 — поднята, пальцы собраны и свисают. */
export function leg(hip: Pt, knee: Pt, foot: Pt, curl: number, far: boolean): Item[] {
  const c = far ? ['#c2452c', '#a93219', '#8a2511'] as const : ['#f0714d', '#dc4a2b', '#b7331a'] as const;
  const shank = tube([hip, mix(hip, knee, 0.5), mix(hip, knee, 0.86), knee, mix(knee, foot, 0.2), mix(knee, foot, 0.6), foot], [8.5, 7, 7.6, 10, 7, 6.2, 7.6]);
  const x = (hip[0] + foot[0]) / 2;
  const scutes = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => {
    const p = mix(knee, foot, t);
    return P.M([p[0] - 3, p[1]]) + P.Q([p[0] + 1, p[1] + 2.4], [p[0] + 5, p[1] - 0.6]);
  });
  const toe = (down: Pt, up: Pt, w: number): Shape => {
    const [dx, dy] = mix(down, up, curl);
    const to: Pt = [foot[0] + dx, foot[1] + dy];
    const m = mix(foot, to, 0.5);
    return { d: tube([foot, [m[0], m[1] - lerp(4, 1, curl)], to], [w, w * 0.8, w * 0.35]), fill: c[1], stroke: LEG_LINE, width: 1.8 };
  };
  return [
    toe([-26, 9], [-14, 24], 5),
    toe([50, -1], [44, 18], 5.5),
    toe([56, 11], [32, 32], 6.3),
    toe([34, 19], [10, 37], 6.3),
    { d: shank, fill: lin([x - 11, 0], [x + 11, 0], [0, c[2]], [0.45, c[1]], [0.8, c[0]]), stroke: LEG_LINE, width: 2 },
    { d: scutes.join(''), stroke: LEG_LINE, width: 1.3, opacity: 0.45 },
  ];
}

// ---------- шея ----------
/** Линия переменной толщины без петель на крутом сгибе: точки, попавшие внутрь соседнего круга, выбрасываются. */
export function neckPath(pts: Pt[], half: number[]): string {
  const n = pts.length;
  const left: Knot[] = [];
  const right: Knot[] = [];
  const inside = (p: Pt, i: number) => pts.some((q, j) => Math.abs(i - j) > 1 && Math.hypot(p[0] - q[0], p[1] - q[1]) < half[j]! - 5);
  for (let i = 0; i < n; i++) {
    const [a, b, p, w] = [pts[Math.max(0, i - 1)]!, pts[Math.min(n - 1, i + 1)]!, pts[i]!, half[i]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [(-(b[1] - a[1]) / len) * w, ((b[0] - a[0]) / len) * w];
    const [l, r]: [Pt, Pt] = [[p[0] + nx, p[1] + ny], [p[0] - nx, p[1] - ny]];
    if (!inside(l, i)) left.push(l);
    if (!inside(r, i)) right.push(r);
  }
  const cap = (i: number, from: number): Knot[] => {
    const [p, q, w] = [pts[i]!, pts[from]!, half[i]!];
    const ang = Math.atan2(p[1] - q[1], p[0] - q[0]);
    return [45, 0, -45].map((d): Knot => [p[0] + Math.cos(ang + (d * Math.PI) / 180) * w, p[1] + Math.sin(ang + (d * Math.PI) / 180) * w]);
  };
  return smooth([...left, ...cap(n - 1, n - 2), ...right.reverse(), ...cap(0, 1)]);
}
export const neckEdge = (d: string): Shape => ({ d, fill: '#ffffff', stroke: INK, width: LINE });
export const neckFill = (d: string): Shape => ({ d, fill: '#ffffff' });

/** Мягкая тень на задней стороне шеи: несколько полос разной ширины вместо размытия. */
export function neckShade(pts: Pt[], half: number[]): Shape[] {
  const line = pts.map((p, i): Knot => {
    const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(pts.length - 1, i + 1)]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / len) * half[i]! * 1.02, p[1] - ((b[0] - a[0]) / len) * half[i]! * 1.02];
  });
  const d = smooth(line, false);
  return [1, 0.82, 0.64, 0.46, 0.28].map((k): Shape => ({ d, stroke: '#8ea4c4', width: 62 * k, opacity: 0.082 }));
}

/** Мелкие штрихи-перья вдоль шеи: место (доля длины и ширины), наклон и длина. */
const TUFTS = (() => {
  const rnd = random(1918);
  return Array.from({ length: 70 }, (_, i) => ({ tone: i % 3, t: 0.05 + 0.85 * rnd(), s: rnd() * 1.6 - 0.8, a: (rnd() - 0.5) * 14, len: 13 + rnd() * 12, bend: (rnd() - 0.5) * 0.2 }));
})();
export function tufts(pts: Pt[], half: number[]): Shape[] {
  const d = ['', '', ''];
  for (const f of TUFTS) {
    const u = f.t * (pts.length - 1);
    const j = Math.min(pts.length - 2, Math.floor(u));
    const [a, b] = [pts[j]!, pts[j + 1]!];
    const down = Math.atan2(a[1] - b[1], a[0] - b[0]);
    const s = f.s * lerp(half[j]!, half[j + 1]!, u - j);
    const at: Pt = [a[0] - Math.sin(down) * s, a[1] + Math.cos(down) * s];
    const p = place({ at, angle: (down * 180) / Math.PI + f.a, len: f.len, w: 7, bend: f.bend });
    d[f.tone] += P.M(p(0, 0)) + P.Q(p(0.5, 0.35), p(1, 0));
  }
  return d.map((x, i) => ({ d: x, stroke: '#aebed3', width: 1.6, opacity: 0.35 + i * 0.15 }));
}

/** Длинные перья на груди тремя рядами. Начало координат — точка на оси шеи, ось X смотрит вниз по шее. */
export const PLUMES: { t: number; edge: Item[]; fill: Item[] }[] = (() => {
  const rnd = random(23);
  return ([[0.17, 62, 57], [0.25, 58, 49], [0.33, 52, 41]] as const).map(([t, len, half]) => {
    const fs = Array.from({ length: 5 }, (_, k): Feather => ({
      at: [(rnd() - 0.5) * 18, -lerp(-0.15, 0.7, k / 4) * half + (rnd() - 0.5) * 8],
      angle: lerp(4, -7, k / 4) + (rnd() - 0.5) * 8,
      len: len * (0.85 + rnd() * 0.35),
      w: 16,
      bend: -0.04,
      sharp: true,
    }));
    return { t, edge: [{ d: fs.map(featherPath).join(''), fill: '#ffffff', stroke: INK, width: LINE }], fill: fs.flatMap((f) => whiteFeather(f, 0.72)) };
  });
})();
