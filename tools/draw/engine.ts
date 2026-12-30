/** Рисование кодом: из одного описания фигур получаются и SVG, и PNG.
 *  Чужих картинок, программ и библиотек нет: только координаты, цвета и стандартный модуль zlib.
 *  Поэтому в готовых файлах нечему быть, кроме самого рисунка: ни метаданных, ни скрытых меток. */
import { deflateSync } from 'node:zlib';
import { apply, ID, invert, isGroup, mul, n1, type Group, type Item, type Matrix, type Paint, type Pt, type Shape, type Stop } from '../../src/core/draw/shapes.ts';

export * from '../../src/core/draw/shapes.ts';

// ---------- SVG ----------
/** Тот же контур короче: координаты относительно предыдущей точки, без лишних знаков. */
function compact(d: string): string {
  const r = (v: number) => Math.round(v * 10);
  const num = (v: number): string => {
    const s = String(v / 10);
    return s.replace(/^(-?)0\./, '$1.');
  };
  const join = (v: number[]): string => v.map(num).reduce((a, b) => (b[0] === '-' || !a ? a + b : a + ' ' + b), '');
  let out = '';
  let [x, y, sx, sy] = [0, 0, 0, 0];
  let last = '';
  for (const [, cmd, rest] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    if (cmd === 'Z') {
      out += 'z';
      [x, y] = [sx, sy];
      last = 'z';
      continue;
    }
    const v = (rest!.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map((n) => r(Number(n)));
    const rel = v.map((n, i) => n - (i % 2 ? y : x));
    [x, y] = [v[v.length - 2]!, v[v.length - 1]!];
    if (cmd === 'M') {
      out += 'M' + join(v);
      [sx, sy] = [x, y];
      last = 'M';
      continue;
    }
    const c = cmd!.toLowerCase();
    const body = join(rel);
    out += c === last ? (body[0] === '-' ? body : ' ' + body) : c + body;
    last = c;
  }
  return out;
}

/** Во сколько раз острый угол обводки может выступать дальше её толщины; острее — угол скругляется. */
const MITER = 4;

export function toSvg(items: Item[], w: number, h: number, opts: { box?: [number, number, number, number] } = {}): string {
  const defs: string[] = [];
  const seen = new Map<string, string>();
  const def = (body: (id: string) => string): string => {
    const key = body('');
    let id = seen.get(key);
    if (!id) {
      id = seen.size.toString(36).replace(/^(\d)/, 'a$1');
      seen.set(key, id);
      defs.push(body(id));
    }
    return `url(#${id})`;
  };
  const stops = (s: Stop[]) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined || a === 1 ? '' : ` stop-opacity="${a}"`}/>`).join('');
  const paint = (p: Paint): string => {
    if (typeof p === 'string') return p;
    if (p.kind === 'linear')
      return def((id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n1(p.from[0])}" y1="${n1(p.from[1])}" x2="${n1(p.to[0])}" y2="${n1(p.to[1])}">${stops(p.stops)}</linearGradient>`);
    return def((id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n1(p.at[0])}" cy="${n1(p.at[1])}" r="${n1(p.r)}">${stops(p.stops)}</radialGradient>`);
  };
  const n3 = (v: number) => String(Math.round(v * 1000) / 1000);
  const draw = (list: Item[]): string =>
    list
      .map((x) => {
        const op = x.opacity === undefined || x.opacity === 1 ? '' : ` opacity="${n3(x.opacity)}"`;
        if (isGroup(x)) {
          const clip = x.clip ? ` clip-path="${def((id) => `<clipPath id="${id}"><path d="${compact(x.clip!)}"/></clipPath>`)}"` : '';
          const tr = x.transform ? ` transform="matrix(${x.transform.map(n3).join(' ')})"` : '';
          return `<g${tr}${clip}${op}>${draw(x.items)}</g>`;
        }
        const fill = x.fill ? ` fill="${paint(x.fill)}"` : ' fill="none"';
        const stroke = x.stroke ? ` stroke="${paint(x.stroke)}" stroke-width="${n3(x.width ?? 1)}"${x.sharp ? ` stroke-linejoin="miter" stroke-miterlimit="${MITER}"` : ''}` : '';
        return `<path d="${compact(x.d)}"${fill}${stroke}${op}/>`;
      })
      .join('');
  const body = draw(items);
  const [bx, by, bw, bh] = opts.box ?? [0, 0, w, h];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${n1(bx)} ${n1(by)} ${n1(bw)} ${n1(bh)}" stroke-linecap="round" stroke-linejoin="round">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>`;
}

// ---------- точки (растр) ----------
type Poly = number[]; // x0,y0,x1,y1,…

const cmdRe = /([MLQCZ])([^MLQCZ]*)/g;
/** Контур → ломаные в точках экрана. */
function flatten(d: string, m: Matrix, fixed = 0): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let p: Pt = [0, 0];
  let start: Pt = [0, 0];
  for (const [, cmd, rest] of d.matchAll(cmdRe)) {
    const v = (rest!.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    if (cmd === 'M') {
      if (cur.length > 1) out.push(cur);
      p = start = [v[0]!, v[1]!];
      cur = [apply(m, p)];
    } else if (cmd === 'L') {
      p = [v[0]!, v[1]!];
      cur.push(apply(m, p));
    } else if (cmd === 'Q' || cmd === 'C') {
      const c1: Pt = cmd === 'C' ? [v[0]!, v[1]!] : [p[0] + (2 / 3) * (v[0]! - p[0]), p[1] + (2 / 3) * (v[1]! - p[1])];
      const e: Pt = cmd === 'C' ? [v[4]!, v[5]!] : [v[2]!, v[3]!];
      const c2: Pt = cmd === 'C' ? [v[2]!, v[3]!] : [e[0] + (2 / 3) * (v[0]! - e[0]), e[1] + (2 / 3) * (v[1]! - e[1])];
      const [a, b, c, z] = [apply(m, p), apply(m, c1), apply(m, c2), apply(m, e)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(z[0] - c[0], z[1] - c[1]);
      const n = fixed || Math.max(3, Math.min(80, Math.ceil(Math.sqrt(len) * 1.6)));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        cur.push([
          u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * z[0],
          u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * z[1],
        ]);
      }
      p = e;
    } else {
      cur.push(cur[0]!);
      p = start;
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Острые углы обводки: у каждого стыка — клин между краями соседних отрезков. */
function miters(line: Pt[], half: number): Poly[] {
  const pts = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) > 1e-6);
  const closed = pts.length > 2 && Math.hypot(pts[0]![0] - pts.at(-1)![0], pts[0]![1] - pts.at(-1)![1]) < 1e-6;
  if (closed) pts.pop();
  const n = pts.length;
  const out: Poly[] = [];
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const [a, p, b] = [pts[(i + n - 1) % n]!, pts[i]!, pts[(i + 1) % n]!];
    const [la, lb] = [Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    const u: Pt = [(p[0] - a[0]) / la, (p[1] - a[1]) / la];
    const v: Pt = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
    const turn = u[0] * v[1] - u[1] * v[0];
    // внешняя сторона поворота
    const side = turn > 0 ? -half : half;
    const e1: Pt = [p[0] - u[1] * side, p[1] + u[0] * side];
    const e2: Pt = [p[0] - v[1] * side, p[1] + v[0] * side];
    const cos = u[0] * v[0] + u[1] * v[1];
    // длина угла: 1 / cos(половина поворота)
    const ratio = 1 / Math.sqrt(Math.max(1e-9, (1 + cos) / 2));
    if (Math.abs(turn) < 1e-6 || ratio > MITER) continue;
    const mid: Pt = [(e1[0] + e2[0]) / 2 - p[0], (e1[1] + e2[1]) / 2 - p[1]];
    const k = (half * ratio) / Math.hypot(mid[0], mid[1]);
    const tip: Pt = [p[0] + mid[0] * k, p[1] + mid[1] * k];
    const wedge = [p, e1, tip, e2];
    const area = wedge.reduce((sum, q, j) => sum + q[0] * wedge[(j + 1) % 4]![1] - wedge[(j + 1) % 4]![0] * q[1], 0);
    out.push((area > 0 ? wedge : wedge.reverse()).flat());
  }
  return out;
}

/** Обводка → набор многоугольников одного направления (отрезки и стыки, круглые или острые). */
function strokePolys(lines: Pt[][], half: number, sharp = false): Poly[] {
  const out: Poly[] = sharp ? lines.flatMap((l) => miters(l, half)) : [];
  const steps = Math.max(8, Math.min(40, Math.ceil(half * 4) + 6));
  for (const l of lines) {
    for (let i = 0; i < l.length; i++) {
      const p = l[i]!;
      const circle: Poly = [];
      for (let k = 0; k < steps; k++) circle.push(p[0] + half * Math.cos((2 * Math.PI * k) / steps), p[1] + half * Math.sin((2 * Math.PI * k) / steps));
      out.push(circle);
      const q = l[i + 1];
      if (!q) continue;
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 1e-6) continue;
      const nx = (-(q[1] - p[1]) / len) * half;
      const ny = ((q[0] - p[0]) / len) * half;
      out.push([p[0] - nx, p[1] - ny, q[0] - nx, q[1] - ny, q[0] + nx, q[1] + ny, p[0] + nx, p[1] + ny]);
    }
  }
  return out;
}

const SUB = 16; // строк на точку; по горизонтали покрытие считается точно

interface Mask {
  x0: number;
  y0: number;
  w: number;
  h: number;
  a: Float32Array;
}

/** Доля каждой точки, закрытая фигурой (правило nonzero, как в SVG). */
function coverage(polys: Poly[], W: number, H: number): Mask | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polys)
    for (let i = 0; i < p.length; i += 2) {
      minX = Math.min(minX, p[i]!);
      maxX = Math.max(maxX, p[i]!);
      minY = Math.min(minY, p[i + 1]!);
      maxY = Math.max(maxY, p[i + 1]!);
    }
  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(W, Math.ceil(maxX));
  const y1 = Math.min(H, Math.ceil(maxY));
  if (x1 <= x0 || y1 <= y0) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  const a = new Float32Array(w * h);
  // рёбра по строкам, с которых они начинаются
  const buckets: number[][] = Array.from({ length: h }, () => []);
  const ex: number[] = [];
  const ey0: number[] = [];
  const ey1: number[] = [];
  const ek: number[] = [];
  const ed: number[] = [];
  for (const p of polys) {
    const n = p.length;
    for (let i = 0; i < n; i += 2) {
      const xa = p[i]!;
      const ya = p[i + 1]!;
      const xb = p[(i + 2) % n]!;
      const yb = p[(i + 3) % n]!;
      if (ya === yb) continue;
      const up = ya > yb;
      const top = up ? yb : ya;
      const bot = up ? ya : yb;
      if (bot <= y0 || top >= y1) continue;
      const k = (xb - xa) / (yb - ya);
      buckets[Math.max(0, Math.floor(top) - y0)]!.push(ex.length);
      ex.push((up ? xb : xa) - k * top);
      ey0.push(top);
      ey1.push(bot);
      ek.push(k);
      ed.push(up ? -1 : 1);
    }
  }
  let active: number[] = [];
  const xs: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    active = active.filter((e) => ey1[e]! > y + y0);
    active.push(...buckets[y]!);
    if (!active.length) continue;
    const row = y * w;
    for (let s = 0; s < SUB; s++) {
      const yy = y + y0 + (s + 0.5) / SUB;
      xs.length = 0;
      for (const e of active) if (ey0[e]! <= yy && ey1[e]! > yy) xs.push([ex[e]! + ek[e]! * yy - x0, ed[e]!]);
      xs.sort((p, q) => p[0] - q[0]);
      let wind = 0;
      let from = 0;
      for (const [x, dir] of xs) {
        const was = wind;
        wind += dir;
        if (was === 0) from = x;
        else if (wind === 0) {
          const l = Math.max(0, from);
          const r = Math.min(w, x);
          if (r <= l) continue;
          const il = Math.floor(l);
          const ir = Math.min(w - 1, Math.floor(r));
          if (il === ir) a[row + il]! += (r - l) / SUB;
          else {
            a[row + il]! += (il + 1 - l) / SUB;
            for (let i = il + 1; i < ir; i++) a[row + i]! += 1 / SUB;
            a[row + ir]! += (r - ir) / SUB;
          }
        }
      }
    }
  }
  return { x0, y0, w, h, a };
}

const rgbCache = new Map<string, [number, number, number]>();
const rgb = (c: string): [number, number, number] => {
  let v = rgbCache.get(c);
  if (!v) {
    if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`цвет «${c}»: нужен вид #rrggbb`);
    v = [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
    rgbCache.set(c, v);
  }
  return v;
};

export class Canvas {
  readonly px: Float32Array; // цвет, умноженный на непрозрачность
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.px = new Float32Array(w * h * 4);
  }

  draw(items: Item[], m: Matrix = ID, clip: Float32Array | null = null): this {
    for (const x of items) {
      if (isGroup(x)) {
        const mm = x.transform ? mul(m, x.transform) : m;
        let c = clip;
        if (x.clip) {
          c = new Float32Array(this.w * this.h);
          const mask = coverage(flatten(x.clip, mm).map((l) => l.flat()), this.w, this.h);
          if (mask) for (let y = 0; y < mask.h; y++) for (let i = 0; i < mask.w; i++) {
            const at = (y + mask.y0) * this.w + i + mask.x0;
            c[at] = Math.min(1, mask.a[y * mask.w + i]!) * (clip ? clip[at]! : 1);
          }
        }
        if (x.opacity !== undefined && x.opacity < 1) {
          const layer = new Canvas(this.w, this.h).draw(x.items, mm, c);
          for (let i = 0; i < layer.px.length; i += 4) this.over(i, layer.px[i]!, layer.px[i + 1]!, layer.px[i + 2]!, layer.px[i + 3]!, x.opacity);
        } else this.draw(x.items, mm, c);
        continue;
      }
      const lines = flatten(x.d, m);
      if (x.fill) this.paint(coverage(lines.map((l) => l.flat()), this.w, this.h), x.fill, x.opacity ?? 1, m, clip);
      if (x.stroke) {
        const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
        this.paint(coverage(strokePolys(lines, ((x.width ?? 1) * k) / 2, x.sharp), this.w, this.h), x.stroke, x.opacity ?? 1, m, clip);
      }
    }
    return this;
  }

  private over(i: number, r: number, g: number, b: number, a: number, k: number): void {
    const q = 1 - a * k;
    this.px[i] = r * k + this.px[i]! * q;
    this.px[i + 1] = g * k + this.px[i + 1]! * q;
    this.px[i + 2] = b * k + this.px[i + 2]! * q;
    this.px[i + 3] = a * k + this.px[i + 3]! * q;
  }

  private paint(mask: Mask | null, p: Paint, opacity: number, m: Matrix, clip: Float32Array | null): void {
    if (!mask) return;
    const solid = typeof p === 'string' ? rgb(p) : null;
    const inv = solid ? ID : invert(m);
    for (let y = 0; y < mask.h; y++)
      for (let i = 0; i < mask.w; i++) {
        let cov = Math.min(1, mask.a[y * mask.w + i]!) * opacity;
        if (cov <= 0) continue;
        const at = (y + mask.y0) * this.w + i + mask.x0;
        if (clip) cov *= clip[at]!;
        if (cov <= 0) continue;
        let c = solid;
        let a = 1;
        if (!c) {
          const g = p as Exclude<Paint, string>;
          const [ux, uy] = apply(inv, [i + mask.x0 + 0.5, y + mask.y0 + 0.5]);
          let t: number;
          if (g.kind === 'linear') {
            const dx = g.to[0] - g.from[0];
            const dy = g.to[1] - g.from[1];
            t = ((ux - g.from[0]) * dx + (uy - g.from[1]) * dy) / (dx * dx + dy * dy);
          } else t = Math.hypot(ux - g.at[0], uy - g.at[1]) / g.r;
          const s = g.stops;
          let j = 0;
          while (j < s.length - 1 && t > s[j + 1]![0]) j++;
          const s0 = s[j]!;
          const s1 = s[Math.min(j + 1, s.length - 1)]!;
          const u = s1[0] === s0[0] ? 0 : Math.max(0, Math.min(1, (t - s0[0]) / (s1[0] - s0[0])));
          const c0 = rgb(s0[1]);
          const c1 = rgb(s1[1]);
          c = [c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u, c0[2] + (c1[2] - c0[2]) * u];
          a = (s0[2] ?? 1) + ((s1[2] ?? 1) - (s0[2] ?? 1)) * u;
        }
        this.over(at * 4, c[0] * a, c[1] * a, c[2] * a, a, cov);
      }
  }

  /** Точки RGBA, по байту на цвет. */
  pixels(): Buffer {
    const raw = Buffer.alloc(this.w * this.h * 4);
    for (let i = 0; i < raw.length; i += 4) {
      const a = Math.min(1, this.px[i + 3]!);
      raw[i + 3] = Math.round(a * 255);
      if (!raw[i + 3]) continue;
      for (let k = 0; k < 3; k++) raw[i + k] = Math.max(0, Math.min(255, Math.round((this.px[i + k]! / a) * 255)));
    }
    return raw;
  }

  /** PNG только из обязательных частей: размер, точки, конец файла. */
  png(): Buffer {
    const { w, h } = this;
    const raw = this.pixels();
    // без прозрачности цвет занимает три байта вместо четырёх
    let opaque = true;
    for (let i = 3; i < raw.length && opaque; i += 4) opaque = raw[i] === 255;
    const bpp = opaque ? 3 : 4;
    const stride = w * bpp;
    const data = opaque ? Buffer.alloc(h * stride) : raw;
    if (opaque) for (let i = 0, j = 0; i < raw.length; i += 4) for (let k = 0; k < 3; k++) data[j++] = raw[i + k]!;
    const lines: Buffer[] = [];
    for (let y = 0; y < h; y++) {
      let best: Buffer | null = null;
      let bestSum = Infinity;
      for (let f = 0; f < 5; f++) {
        const line = Buffer.alloc(stride + 1);
        line[0] = f;
        let sum = 0;
        for (let i = 0; i < stride; i++) {
          const at = y * stride + i;
          const l = i >= bpp ? data[at - bpp]! : 0;
          const u = y ? data[at - stride]! : 0;
          const ul = y && i >= bpp ? data[at - stride - bpp]! : 0;
          let pr = 0;
          if (f === 1) pr = l;
          else if (f === 2) pr = u;
          else if (f === 3) pr = (l + u) >> 1;
          else if (f === 4) {
            const e = l + u - ul;
            const [da, db, dc] = [Math.abs(e - l), Math.abs(e - u), Math.abs(e - ul)];
            pr = da <= db && da <= dc ? l : db <= dc ? u : ul;
          }
          const v = (data[at]! - pr) & 255;
          line[i + 1] = v;
          sum += v < 128 ? v : 256 - v;
        }
        if (sum < bestSum) {
          bestSum = sum;
          best = line;
        }
      }
      lines.push(best!);
    }
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w, 0);
    head.writeUInt32BE(h, 4);
    head[8] = 8; // бит на цвет
    head[9] = opaque ? 2 : 6; // цвет или цвет с прозрачностью
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(Buffer.concat(lines), { level: 9, memLevel: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function chunk(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  let c = 0xffffffff;
  for (let i = 4; i < body.length + 8; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 8);
  return out;
}
