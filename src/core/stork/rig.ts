/** Живой бусел: скелет и движения. Каждая часть тела — на «пружинах»: шея гнётся дугой, голова поворачивается рывком
 *  и замирает (так смотрят птицы), ноги сгибаются в суставах, а лапы стоят на месте, пока тело двигается.
 *  Что бусел делает и когда, решает acts.ts. Здесь нет ни холста, ни времени браузера: всё считает step(). */
import { apply, move, mul, rotate, sample, scale, type Item, type Matrix, type Pt } from '../draw/shapes.ts';
import {
  BEAK_LOW, BEAK_TOP, BODY, BODY_EDGE, CHEEK, EYES, FLANK, FLOWER, GRIP, leg, lerp, lid, mouth, neckEdge, neckFill, neckPath, neckShade,
  PLUMES, SHOULDER, SKULL, SKULL_D, SKULL_EDGE, SKULL_SHADE, TAIL, THIGH_FAR, THIGH_NEAR, tufts, WING, WING_FAR, WING_NEAR, WRIST, type EyeKind,
} from './parts.ts';

export type Mood = 'calm' | 'happy' | 'sad' | 'think' | 'celebrate';
/** Рисунок спокойной птицы — 600 × 720 единиц; вокруг поля для взмахов, прыжка и поклона (проверяет tests/stork.test.ts). */
export const BOX = { w: 600, h: 720, left: 40, top: 150, right: 190, bottom: 40 };

// ---------- позы шеи ----------
/** Шея — цепочка из шести звеньев: углы, длины и половина толщины. Меняются углы, поэтому шея гнётся, а не сжимается. */
interface Neck {
  ang: number[];
  len: number[];
  half: number[];
  tilt: number;
}
const HALF = [70, 56, 41, 31, 28, 30, 32];
const BASE: Pt = [322, 366];
/** Поза по точкам оси шеи; tilt — наклон клюва (градусы вниз от горизонтали). */
function neck(tilt: number, pts: Pt[], half = HALF): Neck {
  const ang: number[] = [];
  const len: number[] = [];
  let was = -60;
  [BASE, ...pts].forEach((p, i, all) => {
    const q = all[i + 1];
    if (!q) return;
    let a = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    // угол продолжает прежний, без скачка через 180°
    while (a - was > 180) a -= 360;
    while (a - was < -180) a += 360;
    ang.push((was = a));
    len.push(Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  return { ang, len, half, tilt };
}
export const NECKS = {
  calm: neck(13, [[346, 320], [364, 272], [364, 222], [355, 174], [361, 134], [394, 110]]),
  happy: neck(7, [[344, 320], [359, 270], [360, 216], [354, 162], [358, 116], [390, 90]]),
  think: neck(-9, [[346, 320], [362, 270], [360, 218], [350, 168], [353, 126], [385, 100]]),
  sad: neck(42, [[350, 336], [376, 306], [388, 270], [383, 234], [388, 204], [412, 190]], [70, 58, 45, 37, 33, 31, 32]),
  /** голова закинута на спину — так бусел клекочет */
  back: neck(-168, [[352, 326], [362, 276], [340, 230], [297, 210], [256, 216], [230, 244]]),
  /** поклон: клюв у самой земли */
  bow: neck(74, [[360, 332], [404, 312], [446, 314], [474, 340], [484, 374], [492, 408]]),
  /** чистит перья на груди */
  breast: neck(126, [[354, 326], [380, 283], [394, 238], [416, 200], [450, 196], [466, 226]]),
  /** голова повёрнута назад, клюв опущен к перьям крыла (рисунок головы здесь зеркальный, поэтому наклон со знаком минус) */
  wing: neck(-52, [[353, 326], [369, 279], [360, 231], [327, 203], [289, 204], [263, 232]]),
  /** насторожился: шея вытянута вверх */
  tall: neck(3, [[343, 318], [354, 266], [357, 210], [356, 156], [362, 110], [390, 78]]),
} satisfies Record<string, Neck>;
export type NeckName = keyof typeof NECKS;

// ---------- пружины ----------
/** Пружина ведёт число к цели: w — быстрота, z — затухание (1 — без качания, меньше — упруго). */
class Spring {
  v = 0;
  to: number;
  constructor(public x: number, public w: number, public z: number) {
    this.to = x;
  }
  step(h: number): void {
    this.v += (this.w * this.w * (this.to - this.x) - 2 * this.z * this.w * this.v) * h;
    this.x += this.v * h;
  }
}
/** Что умеет двигаться. Углы — градусы, сдвиги — единицы рисунка, остальное — доли от 0 до 1. */
const START = {
  /** голова относительно позы: наклон, поворот к зрителю (+) или от него (−), сдвиг */
  tilt: 0, yaw: 0, hx: 0, hy: 0,
  /** тело: сдвиг и наклон */
  bx: 0, by: 0, br: 0,
  tail: 0,
  /** сложенное крыло приподнято; раскрытие крыльев; взмах (0 — вверху, 1 — внизу) */
  wing: 0, spread: 0, flap: 0,
  /** перья распушены */
  fluff: 0,
  /** лапы: шаг вперёд, подъём, поджата к телу */
  nx: 0, nl: 0, nt: 0, fx: 0, fl: 0, ft: 0,
};
export type Channel = keyof typeof START;
/** Обычная быстрота и упругость каждой части. */
const FEEL: Record<Channel, [number, number]> = {
  tilt: [22, 0.85], yaw: [24, 0.9], hx: [18, 0.9], hy: [18, 0.9],
  bx: [5, 1], by: [8, 0.9], br: [5, 0.9],
  tail: [16, 0.4],
  wing: [13, 0.5], spread: [11, 0.8], flap: [26, 0.8],
  fluff: [8, 0.8],
  nx: [9, 1], nl: [10, 0.9], nt: [7, 1], fx: [9, 1], fl: [10, 0.9], ft: [7, 1],
};

/** Ноги в покое: сустав у тела, стопа, длины двух костей. */
interface Leg {
  hip: Pt;
  foot: Pt;
  up: number;
  low: number;
  /** куда поджимается лапа */
  tuck: Pt;
}
export const NEAR: Leg = { hip: [308, 498], foot: [298, 688], up: 96.1, low: 94.4, tuck: [372, 590] };
export const FAR: Leg = { hip: [264, 496], foot: [244, 682], up: 96.3, low: 91.1, tuck: [340, 588] };
const HIPS: Pt = [286, 496];

const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);
const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Плавный переход от 0 к 1 между a и b. */
const ease = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Действие: отдаёт число секунд, сколько ждать до следующего шага. */
export type Act = Generator<number, void, void>;
interface Track {
  act: Act;
  wait: number;
}

export class Bird {
  readonly s: Record<Channel, Spring>;
  private ang: Spring[];
  private len: Spring[];
  private half: Spring[];
  private base: Spring;
  /** Время, секунды. */
  t = 0;
  eye: EyeKind = 'open';
  flower = false;
  /** Быстрые дрожащие движения: сила сейчас. Встряхивание, щёлканье клювом, виляние хвостом, перебирание перьев. */
  shake = 0;
  clatter = 0;
  wag = 0;
  nibble = 0;
  private wagAt = 0;
  private blinkAt = -1;
  /** Насколько голова остаётся на месте, когда тело двигается: птицы держат её неподвижно. */
  steady = 0.9;
  /** Прыжок: высота и скорость; пока бусел в воздухе, лапы не держатся за землю. */
  lift = 0;
  private vy = 0;
  private flowerLag = new Spring(0, 11, 0.16);
  private rows = PLUMES.map((_, i) => new Spring(0, 13 - i * 2, 0.22));
  private tracks: Track[] = [];
  private solo: Track | null = null;

  constructor(readonly mood: Mood, readonly rnd: () => number = Math.random) {
    this.s = Object.fromEntries((Object.keys(START) as Channel[]).map((k) => [k, new Spring(START[k], ...FEEL[k])])) as Record<Channel, Spring>;
    const n = NECKS.calm;
    this.ang = n.ang.map((x) => new Spring(x, 9, 0.9));
    this.len = n.len.map((x) => new Spring(x, 9, 1));
    this.half = n.half.map((x) => new Spring(x, 9, 1));
    this.base = new Spring(n.tilt, 9, 0.9);
  }

  // ---------- что говорит птице сценарий ----------
  /** Новые цели; w и z — быстрота и упругость этого движения. */
  go(to: Partial<Record<Channel, number>>, w?: number, z?: number): void {
    for (const [k, v] of Object.entries(to) as [Channel, number][]) {
      const s = this.s[k];
      s.to = v;
      [s.w, s.z] = [w ?? FEEL[k][0], z ?? FEEL[k][1]];
    }
  }
  /** Согнуть шею: поза a или часть пути k от неё к позе b. */
  bend(a: NeckName, w = 9, b: NeckName = a, k = 0, z = 0.9): void {
    const [p, q] = [NECKS[a], NECKS[b]];
    const set = (list: Spring[], x: number[], y: number[], zz: number) => list.forEach((s, i) => {
      s.to = lerp(x[i]!, y[i]!, k);
      // верх шеи легче и быстрее низа
      [s.w, s.z] = [w * (0.86 + 0.06 * i), zz];
    });
    set(this.ang, p.ang, q.ang, z);
    set(this.len, p.len, q.len, 1);
    set(this.half, p.half, q.half, 1);
    this.base.to = lerp(p.tilt, q.tilt, k);
    [this.base.w, this.base.z] = [w * 1.15, z];
  }
  blink(): void {
    if (this.blinkAt < 0) this.blinkAt = 0;
  }
  tailWag(power = 1): void {
    this.wag = power;
    this.wagAt = this.t;
  }
  jump(speed: number): void {
    this.vy = speed;
    this.lift = 0.01;
  }
  get inAir(): boolean {
    return this.lift > 0;
  }
  chance(p: number): boolean {
    return this.rnd() < p;
  }
  between(a: number, b: number): number {
    return lerp(a, b, this.rnd());
  }
  /** Постоянные дела (взгляд, переступание) идут одновременно. */
  run(...acts: Act[]): void {
    this.tracks = acts.map((act) => ({ act, wait: 0 }));
  }
  /** Дело на всю птицу: остальные ждут, пока оно не закончится. */
  alone(act: Act): void {
    this.solo ??= { act, wait: 0 };
  }
  get busy(): boolean {
    return this.solo !== null;
  }
  /** Сразу встать в позу — без движения. */
  settle(): void {
    for (const x of [...Object.values(this.s), ...this.ang, ...this.len, ...this.half, this.base, this.flowerLag, ...this.rows]) [x.x, x.v] = [x.to, 0];
  }

  // ---------- время ----------
  private advance(track: Track, h: number): boolean {
    track.wait -= h;
    while (track.wait <= 0) {
      const r = track.act.next();
      if (r.done) return false;
      track.wait += Math.max(0.001, r.value);
    }
    return true;
  }
  step(dt: number): void {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.tick(h);
  }
  private tick(h: number): void {
    this.t += h;
    if (this.solo) {
      if (!this.advance(this.solo, h)) this.solo = null;
    } else this.tracks = this.tracks.filter((x) => this.solo || this.advance(x, h));
    for (const x of Object.values(this.s)) x.step(h);
    for (const list of [this.ang, this.len, this.half]) for (const x of list) x.step(h);
    this.base.step(h);
    if (this.blinkAt >= 0) {
      this.blinkAt += h;
      if (this.blinkAt > 0.2) this.blinkAt = -1;
    }
    if (this.lift > 0) {
      this.vy -= 1500 * h;
      this.lift += this.vy * h;
      if (this.lift <= 0) {
        // приземлился: ноги пружинят
        this.lift = 0;
        this.s.by.v += clamp(-this.vy, 0, 420) * 0.9;
        this.vy = 0;
      }
    }
    // цветок и перья на груди отстают от головы и шеи
    const tilt = this.tiltNow();
    this.flowerLag.to = tilt;
    this.flowerLag.step(h);
    this.rows.forEach((r, i) => {
      r.to = this.ang[1 + (i >> 1)]!.x;
      r.step(h);
    });
  }

  // ---------- кадр ----------
  private wave(hz: number, late = 0): number {
    return Math.sin((this.t - late) * hz * 2 * Math.PI);
  }
  private tiltNow(): number {
    return this.base.x + this.s.tilt.x + this.shake * 7 * this.wave(8.5, 0.1) + this.nibble * 5 * this.wave(4.6);
  }
  /** Где сейчас все части. */
  pose(): Pose {
    const s = this.s;
    const breath = this.wave(0.29);
    const k = this.shake * this.wave(8.5);
    const puff = 1 + 0.03 * s.fluff.x;
    const bodyAt = (by: number): Matrix =>
      mul(mul(move(s.bx.x, by - this.lift), rotate(s.br.x + 1.5 * k + 0.3 * this.wave(0.17), HIPS)), mul(mul(move(250, 500), scale(puff, puff * (1 + 0.011 * breath))), move(-250, -500)));
    // тело опускается ровно настолько, чтобы лапы, которые стоят, доставали до земли
    let by = Math.max(0, s.by.x);
    const stand = [
      { l: NEAR, dx: s.nx.x, up: s.nl.x, tuck: s.nt.x },
      { l: FAR, dx: s.fx.x, up: s.fl.x, tuck: s.ft.x },
    ];
    let body = bodyAt(by);
    if (!this.lift)
      for (let i = 0; i < 3; i++) {
        let need = 0;
        for (const { l, dx, up, tuck } of stand) {
          if (up + tuck > 0.05) continue;
          const hip = apply(body, l.hip);
          const reach = (l.up + l.low) * 0.9995;
          const x = l.foot[0] + dx - hip[0];
          need = Math.max(need, l.foot[1] - Math.sqrt(Math.max(0, reach * reach - x * x)) - hip[1]);
        }
        if (need < 0.01) break;
        by += need;
        body = bodyAt(by);
      }
    const legs = stand.map(({ l, dx, up, tuck }): LegPose => {
      const hip = apply(body, l.hip);
      const high = Math.min(1, Math.max(0, up));
      // в прыжке ноги вытягиваются вслед за телом
      let foot: Pt = [l.foot[0] + dx - 16 * high, l.foot[1] - 52 * high - (this.lift ? Math.max(0, this.lift - 10) : 0)];
      const tucked = apply(body, l.tuck);
      const q = clamp(tuck, 0, 1);
      foot = [lerp(foot[0], tucked[0], q) - 26 * Math.sin(q * Math.PI), lerp(foot[1], tucked[1], q)];
      const [knee, end] = joint(hip, foot, l.up, l.low);
      return { hip, knee, foot: end, curl: clamp(Math.max(high, q, this.lift / 26), 0, 1) };
    });

    // шея: низ едет вместе с телом, верх держит голову на месте
    const root = apply(body, BASE);
    const [ox, oy] = [root[0] - BASE[0], root[1] - BASE[1]];
    const axis: Pt[] = [root];
    let p = root;
    this.ang.forEach((a, i) => {
      const deg = a.x + s.br.x * (1 - i / 5) + 4.5 * this.shake * this.wave(8.5, 0.02 + i * 0.018);
      p = [p[0] + cos(deg) * this.len[i]!.x, p[1] + sin(deg) * this.len[i]!.x];
      axis.push(p);
    });
    const nod = this.nibble * 5;
    const [mx, my] = [s.hx.x + nod * this.wave(5.3), s.hy.x + nod * this.wave(6.7, 0.05)];
    const hold = this.steady * (1 - clamp(this.lift / 12, 0, 1));
    const spine = axis.map((q, i): Pt => [q[0] + HOLD[i]! * (mx - hold * ox), q[1] + HOLD[i]! * (my - hold * oy)]);

    const yaw = s.yaw.x + 26 * this.shake * this.wave(8.5, 0.12);
    const end = spine[6]!;
    const gap = Math.max(0, this.clatter * 11 * (0.5 + 0.5 * this.wave(9)) + this.nibble * 4 * (0.5 + 0.5 * this.wave(7)));
    const shut = this.blinkAt < 0 ? 0 : this.blinkAt < 0.07 ? this.blinkAt / 0.07 : this.blinkAt < 0.1 ? 1 : 1 - (this.blinkAt - 0.1) / 0.1;
    const swing = this.wag * Math.exp(-(this.t - this.wagAt) / 0.32) * Math.sin((this.t - this.wagAt) * 6.4 * 2 * Math.PI);
    return {
      body, legs, spine, half: this.half.map((x) => x.x * (1 + 0.05 * s.fluff.x)),
      head: [end[0] + 2, end[1]], tilt: this.tiltNow(), yaw, gap, lid: clamp(shut, 0, 1),
      flower: clamp(this.flowerLag.x - this.tiltNow(), -26, 26) + 1.6 * this.wave(0.45),
      tail: s.tail.x + 9 * swing + 5 * k,
      wing: s.wing.x + 2.4 * this.shake * this.wave(8.5, 0.04) + 0.5 * breath,
      rows: this.rows.map((r, i) => clamp(r.x - this.ang[1 + (i >> 1)]!.x, -13, 13) + 7 * this.shake * this.wave(8.5, 0.05 + i * 0.03) + 1.8 * this.wave(0.4, i * 0.3)),
      fluff: s.fluff.x, spread: clamp(s.spread.x, 0, 1.06), flap: s.flap.x, hand: s.flap.v / 20,
    };
  }
}

/** Какая доля сдвига головы достаётся каждой точке шеи. */
const HOLD = [0, 0.04, 0.16, 0.36, 0.62, 0.86, 1];

export interface LegPose {
  hip: Pt;
  knee: Pt;
  foot: Pt;
  curl: number;
}
export interface Pose {
  body: Matrix;
  /** ближняя и дальняя нога */
  legs: LegPose[];
  spine: Pt[];
  half: number[];
  head: Pt;
  tilt: number;
  yaw: number;
  /** раскрытие клюва, градусы */
  gap: number;
  lid: number;
  flower: number;
  tail: number;
  wing: number;
  rows: number[];
  fluff: number;
  spread: number;
  flap: number;
  hand: number;
}

/** Сустав ноги, согнутый назад; если стопа дальше, чем достаёт нога, нога вытянута. */
export function joint(hip: Pt, foot: Pt, up: number, low: number): [Pt, Pt] {
  const [dx, dy] = [foot[0] - hip[0], foot[1] - hip[1]];
  const far = Math.hypot(dx, dy) || 1;
  const d = clamp(far, Math.abs(up - low) + 1, up + low - 0.01);
  const [ux, uy] = [dx / far, dy / far];
  const a = (d * d + up * up - low * low) / (2 * d);
  const h = Math.sqrt(Math.max(0, up * up - a * a));
  return [[hip[0] + ux * a - uy * h, hip[1] + uy * a + ux * h], [hip[0] + ux * d, hip[1] + uy * d]];
}

/** Угол между сложенным крылом (вдоль спины к хвосту) и поднятым. */
const FOLD = 93;

/** Все фигуры кадра по порядку: от дальней ноги к ближнему крылу. */
export function frame(bird: Bird): Item[] {
  const p = bird.pose();
  const out: Item[] = [];
  const add = (items: Item[], transform: Matrix, opacity = 1) => {
    if (opacity > 0.01) out.push({ items, transform, still: true, ...(opacity < 1 ? { opacity } : {}) });
  };
  // крыло разворачивается целиком от хвоста вверх вокруг плеча. Сложенное и раскрытое — разные рисунки: пока один
  // сменяет другой, оба повёрнуты одинаково, поэтому чёрные перья не исчезают сзади и не появляются из ниоткуда
  const wide = ease(0, 1, p.spread);
  const sweep = lerp(-FOLD, 0, wide) + lerp(9, -40, p.flap) * ease(0.25, 1, p.spread);
  const open = ease(0.16, 0.34, p.spread);
  const closed = 1 - ease(0.3, 0.5, p.spread);

  // кисть отстаёт от «руки»; дальнее крыло у сложенной птицы спрятано за ближним
  const wingAt = (far: boolean): [Matrix, Matrix] => {
    const long = lerp(0.96, 1, wide) * (1 - 0.16 * Math.sin(clamp(p.flap, 0, 1) * Math.PI) * wide);
    const arm = mul(rotate(sweep + (far ? 5 * wide : 0), SHOULDER), mul(mul(move(...SHOULDER), scale(lerp(0.56, 1, wide), long)), move(-SHOULDER[0], -SHOULDER[1])));
    const at = mul(p.body, far ? mul(mul(move(-2.7 * wide, 9.4 * wide), rotate(21 * wide, SHOULDER)), arm) : arm);
    return [at, mul(at, rotate(clamp(p.hand, -17, 17) + lerp(20, 0, wide), WRIST))];
  };
  if (open > 0) {
    const [arm, hand] = wingAt(true);
    [hand, arm, arm].forEach((m, i) => add(WING_FAR.edge[i]!, m, open));
    [hand, arm, arm].forEach((m, i) => add(WING_FAR.fill[i]!, m, open));
  }

  const thigh = (l: LegPose, rest: Leg): Matrix => {
    const was = (Math.atan2(rest.foot[1] - rest.hip[1], rest.foot[0] - rest.hip[0]) * 180) / Math.PI;
    const now = (Math.atan2(l.knee[1] - l.hip[1], l.knee[0] - l.hip[0]) * 180) / Math.PI;
    // перья голени идут за ногой, но не вылезают из-под живота
    const turn = now - was;
    return mul(mul(move(...l.hip), rotate(turn * 0.6)), scale(1 - 0.28 * Math.abs(sin(clamp(turn, -90, 90))), 1));
  };
  const [near, far] = p.legs as [LegPose, LegPose];
  out.push(...leg(far.hip, far.knee, far.foot, far.curl, true));
  add(THIGH_FAR, thigh(far, FAR));

  add(TAIL, mul(p.body, rotate(p.tail, [176, 474])));
  const wing = mul(p.body, rotate(p.wing + (sweep + FOLD) * ease(0, 0.12, p.spread), SHOULDER));
  add(WING.under, wing, closed);

  // общий контур: сначала тёмные силуэты чуть крупнее, сверху белые
  const pts = sample(p.spine, 6);
  const half = pts.map((_, i) => {
    const u = i / 6;
    const j = Math.min(5, Math.floor(u));
    return lerp(p.half[j]!, p.half[j + 1]!, ease(0, 1, u - j));
  });
  const neckD = neckPath(pts, half);
  const head = mul(move(...p.head), rotate(p.tilt));
  // голова повёрнута к зрителю: клюв короче, глаз ближе к затылку; за спину — зеркально
  const [turn, away] = [cos(p.yaw), sin(p.yaw)];
  const flip = scale(turn < 0 ? -1 : 1, 1);
  const face = (shift: number): Matrix => mul(head, mul(move(-shift * away, 0), scale(Math.abs(turn) < 0.12 ? 0.12 * (turn < 0 ? -1 : 1) : turn, 1)));
  const rows = PLUMES.map((row, i): Matrix => {
    const j = Math.min(pts.length - 2, Math.round(row.t * (pts.length - 1)));
    const [a, b] = [pts[j]!, pts[j + 1]!];
    const down = (Math.atan2(a[1] - b[1], a[0] - b[0]) * 180) / Math.PI;
    return mul(mul(move(...a), rotate(down + p.rows[i]! - 9 * p.fluff)), scale(1 + 0.12 * p.fluff));
  });
  add(BODY_EDGE, p.body);
  out.push(neckEdge(neckD));
  add(SKULL_EDGE, mul(head, flip));
  PLUMES.forEach((row, i) => add(row.edge, rows[i]!));

  out.push(...leg(near.hip, near.knee, near.foot, near.curl, false));
  add(THIGH_NEAR, thigh(near, NEAR));

  add(BODY, p.body);
  out.push(neckFill(neckD));
  add(SKULL, mul(head, flip));
  out.push({ items: [...neckShade(pts, half), ...tufts(pts, half)], clip: neckD });
  out.push({ items: [{ items: [{ items: SKULL_SHADE, transform: flip, still: true }], clip: SKULL_D }], transform: mul(head, flip) });

  const beak = face(4);
  if (bird.flower) {
    // василёк — круглый: при повороте головы он сдвигается вместе с клювом, но не сплющивается
    const [x, y] = apply(beak, GRIP);
    add(FLOWER, mul(mul(mul(move(x, y), rotate(p.tilt + p.flower)), flip), move(-GRIP[0], -GRIP[1])));
  }
  if (p.gap > 1) out.push({ items: [mouth(p.gap)], transform: beak });
  add(BEAK_LOW, mul(beak, rotate(p.gap, [42, 8])));
  add(BEAK_TOP, mul(beak, rotate(-p.gap * 0.8, [42, 0])));
  add(CHEEK, beak);
  const eye = face(17);
  add(EYES[bird.eye], eye);
  if (p.lid > 0.02 && bird.eye !== 'laugh') out.push({ items: [lid(p.lid)], transform: eye });

  PLUMES.forEach((row, i) => add(row.fill, rows[i]!));
  // под поднятым крылом — белый бок
  add(FLANK, p.body, ease(0, 0.14, p.spread));
  add(WING.shade, p.body, 1 - ease(0, 0.2, p.spread));
  add(WING.black, wing, closed);
  add(WING.white, p.spread > 0 ? wing : mul(p.body, rotate(p.wing * 0.7, SHOULDER)), closed);
  if (open > 0) {
    const [arm, hand] = wingAt(false);
    [hand, arm, arm].forEach((m, i) => add(WING_NEAR.edge[i]!, m, open));
    [hand, arm, arm].forEach((m, i) => add(WING_NEAR.fill[i]!, m, open));
  }
  return out;
}
