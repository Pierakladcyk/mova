/** Фигуры для рисования кодом: точки, цвета, повороты и плавные линии. Из них сделаны бусел, значок и вышивка.
 *  Чужих картинок нет: только координаты и цвета. */
export type Pt = [x: number, y: number];
export type Stop = [offset: number, color: string, opacity?: number];
export type Paint =
  | string
  | { kind: 'linear'; from: Pt; to: Pt; stops: Stop[] }
  | { kind: 'radial'; at: Pt; r: number; stops: Stop[] };
/** Матрица SVG: x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

export interface Shape {
  /** контур: только абсолютные команды M L Q C Z */
  d: string;
  fill?: Paint;
  stroke?: Paint;
  width?: number;
  /** углы обводки острые, а не скруглённые: для щита и букв */
  sharp?: boolean;
  opacity?: number;
}
export interface Group {
  items: Item[];
  clip?: string;
  opacity?: number;
  transform?: Matrix;
  /** Содержимое не меняется: в приложении такая группа рисуется один раз и дальше двигается готовой. */
  still?: boolean;
}
export type Item = Shape | Group;

export const isGroup = (x: Item): x is Group => 'items' in x;

// ---------- преобразования ----------
export const ID: Matrix = [1, 0, 0, 1, 0, 0];
export const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Matrix, [x, y]: Pt): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const invert = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const k = 1 / (a * d - b * c);
  return [d * k, -b * k, -c * k, a * k, (c * f - d * e) * k, (b * e - a * f) * k];
};
export const move = (dx: number, dy: number): Matrix => [1, 0, 0, 1, dx, dy];
export const scale = (k: number, ky = k): Matrix => [k, 0, 0, ky, 0, 0];
/** Поворот на угол в градусах вокруг точки (по часовой стрелке, как в SVG). */
export const rotate = (deg: number, [cx, cy]: Pt = [0, 0]): Matrix => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};

// ---------- контуры ----------
/** Число с одним знаком после точки — для записи контура. */
export const n1 = (v: number): string => String(Math.round(v * 10) / 10);
export const P = {
  M: (p: Pt) => `M${n1(p[0])} ${n1(p[1])}`,
  L: (p: Pt) => `L${n1(p[0])} ${n1(p[1])}`,
  C: (a: Pt, b: Pt, p: Pt) => `C${n1(a[0])} ${n1(a[1])} ${n1(b[0])} ${n1(b[1])} ${n1(p[0])} ${n1(p[1])}`,
  Q: (a: Pt, p: Pt) => `Q${n1(a[0])} ${n1(a[1])} ${n1(p[0])} ${n1(p[1])}`,
};

/** Точка плавной линии; третий элемент 1 — острый угол. */
export type Knot = [x: number, y: number, corner?: 0 | 1];

/** Плавная линия через точки (Кэтмелл — Ром). */
export function smooth(k: Knot[], closed = true, tension = 1): string {
  const n = k.length;
  const at = (i: number): Knot => (closed ? k[((i % n) + n) % n]! : k[Math.max(0, Math.min(n - 1, i))]!);
  let d = P.M([k[0]![0], k[0]![1]]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    // у острого угла касательная смотрит вдоль отрезка
    const t1: Pt = p1[2] ? [(p2[0] - p1[0]) / 3, (p2[1] - p1[1]) / 3] : [((p2[0] - p0[0]) / 6) * tension, ((p2[1] - p0[1]) / 6) * tension];
    const t2: Pt = p2[2] ? [(p2[0] - p1[0]) / 3, (p2[1] - p1[1]) / 3] : [((p3[0] - p1[0]) / 6) * tension, ((p3[1] - p1[1]) / 6) * tension];
    d += P.C([p1[0] + t1[0], p1[1] + t1[1]], [p2[0] - t2[0], p2[1] - t2[1]], [p2[0], p2[1]]);
  }
  return d + (closed ? 'Z' : '');
}

/** Точки на плавной незамкнутой линии: n отрезков на каждый участок. */
export function sample(k: Pt[], n = 8): Pt[] {
  const r = (v: number) => Math.round(v * 10) / 10;
  const last = k.length - 1;
  const out: Pt[] = [[r(k[0]![0]), r(k[0]![1])]];
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [k[Math.max(0, i - 1)]!, k[i]!, k[i + 1]!, k[Math.min(last, i + 2)]!];
    // те же точки, что у smooth: концы и направления кривой Безье
    const [ax, ay, dx, dy] = [r(p1[0]), r(p1[1]), r(p2[0]), r(p2[1])];
    const [bx, by] = [r(p1[0] + (p2[0] - p0[0]) / 6), r(p1[1] + (p2[1] - p0[1]) / 6)];
    const [cx, cy] = [r(p2[0] - (p3[0] - p1[0]) / 6), r(p2[1] - (p3[1] - p1[1]) / 6)];
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      const u = 1 - t;
      const [q0, q1, q2, q3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push([q0 * ax + q1 * bx + q2 * cx + q3 * dx, q0 * ay + q1 * by + q2 * cy + q3 * dy]);
    }
  }
  return out;
}

/** Линия переменной толщины: точки оси и половина толщины в каждой точке. */
export function tube(axis: Pt[], half: number[], opts: { startCap?: boolean; endCap?: boolean; step?: number } = {}): string {
  const { startCap = true, endCap = true, step = 6 } = opts;
  const pts = sample(axis, step);
  const segs = axis.length - 1;
  const left: Knot[] = [];
  const right: Knot[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const u = (i / (pts.length - 1)) * segs;
    const j = Math.min(segs - 1, Math.floor(u));
    const t = u - j;
    const s = t * t * (3 - 2 * t);
    const w = half[j]! * (1 - s) + half[j + 1]! * s;
    left.push([p[0] + nx * w, p[1] + ny * w]);
    right.push([p[0] - nx * w, p[1] - ny * w]);
  });
  const cap = (at: 'start' | 'end'): Knot[] => {
    const i = at === 'start' ? 0 : pts.length - 1;
    const p = pts[i]!;
    const q = pts[at === 'start' ? 1 : pts.length - 2]!;
    const len = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    const w = half[at === 'start' ? 0 : half.length - 1]!;
    const ang = Math.atan2((p[1] - q[1]) / len, (p[0] - q[0]) / len);
    return [45, 0, -45].map((d): Knot => [p[0] + Math.cos(ang + (d * Math.PI) / 180) * w, p[1] + Math.sin(ang + (d * Math.PI) / 180) * w]);
  };
  return smooth([...left, ...(endCap ? cap('end') : []), ...right.reverse(), ...(startCap ? cap('start') : [])]);
}

export const ellipse = (cx: number, cy: number, rx: number, ry = rx): string => {
  const k = 0.5523;
  return (
    P.M([cx + rx, cy]) +
    P.C([cx + rx, cy + ry * k], [cx + rx * k, cy + ry], [cx, cy + ry]) +
    P.C([cx - rx * k, cy + ry], [cx - rx, cy + ry * k], [cx - rx, cy]) +
    P.C([cx - rx, cy - ry * k], [cx - rx * k, cy - ry], [cx, cy - ry]) +
    P.C([cx + rx * k, cy - ry], [cx + rx, cy - ry * k], [cx + rx, cy]) +
    'Z'
  );
};

export const roundRect = (x: number, y: number, w: number, h: number, r: number): string => {
  const k = r * (1 - 0.5523);
  return (
    P.M([x + r, y]) +
    P.L([x + w - r, y]) +
    P.C([x + w - k, y], [x + w, y + k], [x + w, y + r]) +
    P.L([x + w, y + h - r]) +
    P.C([x + w, y + h - k], [x + w - k, y + h], [x + w - r, y + h]) +
    P.L([x + r, y + h]) +
    P.C([x + k, y + h], [x, y + h - k], [x, y + h - r]) +
    P.L([x, y + r]) +
    P.C([x, y + k], [x + k, y], [x + r, y]) +
    'Z'
  );
};

/** Случайность с постоянным зерном: рисунок «живой», но при каждой сборке одинаковый. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
