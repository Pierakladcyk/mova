/**
 * Пейзаж для баннера: неподвижные слои. Рисуется кодом прямо на холсте — без файлов картинок.
 * Порядок: небо → облака → даль (лес, поле, река, пригорок с хатой) → берёза → передний луг.
 * Всё случайное (форма облаков, место каждой ели) берётся из генератора с постоянным зерном: картинка не «прыгает».
 */
import { rng } from '../../../core/course/generate.ts';
import { css, hex, mix, type Look, type Rgb, type Season } from '../../../core/scene/look.ts';

export type C2 = CanvasRenderingContext2D;
export type Rand = () => number;

/** Размеры и опорные точки: линия горизонта gy и масштаб мелких предметов s. */
export interface Frame {
  w: number;
  h: number;
  dpr: number;
  gy: number;
  s: number;
}
export const makeFrame = (w: number, h: number, dpr: number): Frame => ({ w, h, dpr, gy: h * 0.55, s: Math.max(0.82, Math.min(1.2, w / 620)) });

/** Отдельный холст-слой с тем же масштабом точек. */
export function layer(f: Frame, w: number, h: number, draw: (c: C2) => void): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.ceil(w * f.dpr));
  el.height = Math.max(1, Math.ceil(h * f.dpr));
  const c = el.getContext('2d');
  if (c) {
    c.scale(f.dpr, f.dpr);
    draw(c);
  }
  return el;
}

const pick = <T>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
const colors = (...list: string[]): Rgb[] => list.map(hex);

interface Land {
  ridge: Rgb;
  wood: Rgb[];
  field: Rgb[];
  hill: Rgb[];
  near: Rgb[];
  blade: Rgb[];
  crown: Rgb[];
  /** Доля елей и сосен в лесу. */
  fir: number;
}
export const LAND: Record<Season, Land> = {
  winter: { ridge: hex('#8fa6b4'), wood: colors('#4f6a72', '#5d7780', '#6d858c', '#45606a'), field: colors('#f6f9fd', '#d5e2f0'), hill: colors('#ffffff', '#c9d9eb'), near: colors('#ffffff', '#bfd1e6'), blade: colors('#a99668', '#8f7f58', '#c0ae82'), crown: colors('#eef4fb', '#d3e1f0', '#ffffff'), fir: 0.75 },
  spring: { ridge: hex('#7d9f78'), wood: colors('#7fa65a', '#93b566', '#5f8a52', '#a9bf77', '#4e7a4c'), field: colors('#bcd57c', '#93bd5b'), hill: colors('#aace6b', '#6fa548'), near: colors('#8abb50', '#437f33'), blade: colors('#4f8f34', '#6dab45', '#93c358'), crown: colors('#8fbe52', '#a9d06a', '#76a948', '#bddc83'), fir: 0.45 },
  summer: { ridge: hex('#5d8a66'), wood: colors('#3f7045', '#4d824c', '#2f5f3c', '#5f9150', '#386a48'), field: colors('#e2cf7c', '#bdb65c'), hill: colors('#95c058', '#57923f'), near: colors('#6ca63f', '#2f6a2a'), blade: colors('#37782b', '#559639', '#79b34b'), crown: colors('#5a9742', '#73ad50', '#478338', '#8cc162'), fir: 0.45 },
  autumn: { ridge: hex('#968c68'), wood: colors('#cf9438', '#b56d2f', '#ddb04c', '#6b7a43', '#98602f', '#4f6b45'), field: colors('#dcc88f', '#b8a066'), hill: colors('#bfae64', '#837f3f'), near: colors('#a0954a', '#565c2c'), blade: colors('#a8903c', '#857834', '#c7ad5c'), crown: colors('#e8b23c', '#d6902d', '#f2cb58', '#bd742c'), fir: 0.35 },
};

/** Цвет предмета при нынешнем свете; haze — насколько его скрывает дымка дали. */
export const lit = (c: Rgb, l: Look, haze = 0): Rgb => mix([c[0] * l.sky.light[0], c[1] * l.sky.light[1], c[2] * l.sky.light[2]], l.sky.haze, haze);
const tone = (c: Rgb, k: number): Rgb => (k >= 0 ? mix(c, [255, 255, 255], k) : mix(c, [0, 0, 0], -k));

/** Плавная волнистая линия: основа холмов и опушек. */
const wave = (r: Rand, amp: number, len: number) => {
  const p = [r() * 6.3, r() * 6.3, r() * 6.3];
  return (x: number) => amp * (0.6 * Math.sin(x / len + p[0]!) + 0.28 * Math.sin((x / len) * 2.3 + p[1]!) + 0.12 * Math.sin((x / len) * 5.1 + p[2]!));
};

// ---------- небо ----------
export function paintSky(c: C2, f: Frame, l: Look): void {
  const { sky } = l;
  const g = c.createLinearGradient(0, 0, 0, f.gy * 1.05);
  g.addColorStop(0, css(sky.top));
  g.addColorStop(0.45, css(sky.mid));
  g.addColorStop(0.84, css(sky.low));
  g.addColorStop(1, css(sky.edge));
  c.fillStyle = g;
  c.fillRect(0, 0, f.w, f.h);
  if (l.sun) {
    const x = l.sun.x * f.w;
    const y = l.sun.y * f.gy;
    // чем ниже солнце, тем оно теплее и тем шире заря вокруг него
    const warm = Math.max(0, Math.min(1, (l.sun.y - 0.18) / 0.6));
    const color = mix(hex('#fff8de'), hex('#ffb35c'), warm);
    for (const [rad, a] of [[f.w * 0.42, 0.3 + 0.25 * warm], [f.w * 0.16, 0.45], [46 * f.s, 0.7]] as const) {
      const s = c.createRadialGradient(x, y, 0, x, y, rad);
      s.addColorStop(0, css(color, a));
      s.addColorStop(0.35, css(color, a * 0.38));
      s.addColorStop(1, css(color, 0));
      c.fillStyle = s;
      c.fillRect(0, 0, f.w, f.gy * 1.2);
    }
    const disc = c.createRadialGradient(x, y, 0, x, y, 15 * f.s);
    disc.addColorStop(0, '#fffdf2');
    disc.addColorStop(0.72, css(mix(hex('#fff3c0'), hex('#ffd08a'), warm)));
    disc.addColorStop(0.86, css(color, 0.75));
    disc.addColorStop(1, css(color, 0));
    c.fillStyle = disc;
    c.beginPath();
    c.arc(x, y, 15 * f.s, 0, 7);
    c.fill();
  }
  if (l.moon) paintMoon(c, l.moon.x * f.w, l.moon.y * f.gy, 13 * f.s, l.moon.phase, l.night);
}

/** Луна в настоящей фазе: тёмный диск чуть виден, светлая часть очерчена полуэллипсом. */
function paintMoon(c: C2, x: number, y: number, rad: number, phase: number, night: number): void {
  const glow = c.createRadialGradient(x, y, rad * 0.6, x, y, rad * 6);
  const full = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  glow.addColorStop(0, `rgb(214 226 255 / ${0.12 + 0.3 * full * night})`);
  glow.addColorStop(1, 'rgb(214 226 255 / 0)');
  c.fillStyle = glow;
  c.fillRect(x - rad * 6, y - rad * 6, rad * 12, rad * 12);
  c.save();
  c.translate(x, y);
  c.rotate(-0.35);
  c.globalAlpha = 0.25 + 0.75 * night;
  c.fillStyle = 'rgb(150 168 214 / 0.2)';
  c.beginPath();
  c.arc(0, 0, rad, 0, 7);
  c.fill();
  // растущая луна светится справа, убывающая — слева
  if (phase > 0.5) c.scale(-1, 1);
  const p = phase > 0.5 ? 1 - phase : phase;
  const k = Math.cos(p * Math.PI * 2);
  c.beginPath();
  c.arc(0, 0, rad, -Math.PI / 2, Math.PI / 2);
  c.ellipse(0, 0, Math.abs(k) * rad, rad, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  c.closePath();
  const g = c.createRadialGradient(rad * 0.3, -rad * 0.3, 0, 0, 0, rad * 1.1);
  g.addColorStop(0, '#fffef6');
  g.addColorStop(1, '#dfe4ee');
  c.fillStyle = g;
  c.fill();
  c.clip();
  c.fillStyle = 'rgb(150 160 185 / 0.35)';
  for (const [mx, my, mr] of [[0.2, -0.35, 0.24], [0.45, 0.1, 0.18], [0.05, 0.3, 0.28], [-0.4, -0.1, 0.22], [-0.3, 0.45, 0.16]] as const) {
    c.beginPath();
    c.arc(mx * rad, my * rad, mr * rad, 0, 7);
    c.fill();
  }
  c.restore();
}

/** Кучевое облако: тело из мягких клубов, свет сверху, тень снизу, ровное основание. */
export function paintCloud(f: Frame, l: Look, r: Rand, w: number, h: number): HTMLCanvasElement {
  const n = 34;
  const puffs = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const e = Math.sin(Math.PI * Math.min(1, Math.max(0, t + (r() - 0.5) * 0.08))) ** 0.8;
    const rad = h * (0.1 + 0.2 * e * (0.55 + 0.6 * r()));
    return { x: w * (0.13 + 0.74 * t), y: h * 0.76 - rad * 0.55 - e * h * 0.3 * r(), rad };
  });
  return layer(f, w, h, (c) => {
    const ball = (x: number, y: number, rad: number, color: Rgb, a: number, core: number) => {
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, css(color, a));
      g.addColorStop(core, css(color, a * 0.92));
      g.addColorStop(1, css(color, 0));
      c.fillStyle = g;
      c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    };
    for (const p of puffs) ball(p.x, p.y, p.rad * 1.25, l.sky.cloud, 0.95, 0.5);
    c.globalCompositeOperation = 'source-atop';
    const v = c.createLinearGradient(0, h * 0.16, 0, h * 0.86);
    v.addColorStop(0, css(l.sky.cloud, 1));
    v.addColorStop(0.5, css(mix(l.sky.cloud, l.sky.shade, 0.4), 1));
    v.addColorStop(1, css(l.sky.shade, 1));
    c.fillStyle = v;
    c.fillRect(0, 0, w, h);
    for (const p of puffs) ball(p.x + p.rad * 0.25, p.y + p.rad * 0.5, p.rad * 0.9, l.sky.shade, 0.3, 0.2);
    for (const p of puffs) ball(p.x - p.rad * 0.12, p.y - p.rad * 0.42, p.rad * 0.85, l.sky.cloud, 0.75, 0.25);
    c.globalCompositeOperation = 'destination-out';
    const cut = c.createLinearGradient(0, h * 0.7, 0, h * 0.86);
    cut.addColorStop(0, 'rgb(0 0 0 / 0)');
    cut.addColorStop(1, 'rgb(0 0 0 / 1)');
    c.fillStyle = cut;
    c.fillRect(0, h * 0.7, w, h * 0.3);
  });
}

// ---------- деревья ----------
/** Ель: ярусы лап с неровным краем, освещённая сторона светлее; зимой на лапах снег. */
function fir(c: C2, r: Rand, x: number, y: number, h: number, color: Rgb, snow: number): void {
  const tiers = Math.max(4, Math.min(9, Math.round(h / 5)));
  c.fillStyle = css(tone(color, -0.35));
  c.fillRect(x - h * 0.02, y - h * 0.12, h * 0.04, h * 0.12);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const top = y - h * (1 - t * 0.9);
    const bottom = top + h * (0.2 + 0.06 * t);
    const half = h * (0.05 + 0.2 * (t + 0.12)) * (0.9 + 0.2 * r());
    for (const side of [-1, 1]) {
      c.fillStyle = css(tone(color, side < 0 ? 0.08 : -0.14));
      c.beginPath();
      c.moveTo(x, top);
      c.quadraticCurveTo(x + side * half * 0.35, top + (bottom - top) * 0.55, x + side * half, bottom);
      c.lineTo(x + side * half * 0.62, bottom - h * 0.025);
      c.lineTo(x + side * half * 0.36, bottom + h * 0.012);
      c.lineTo(x, bottom - h * 0.02);
      c.fill();
    }
    if (snow > 0) {
      c.strokeStyle = `rgb(255 255 255 / ${snow})`;
      c.lineWidth = Math.max(0.6, h * 0.028);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x - half * 0.86, bottom - h * 0.02);
      c.quadraticCurveTo(x - half * 0.3, top + (bottom - top) * 0.6, x, top + h * 0.03);
      c.quadraticCurveTo(x + half * 0.25, top + (bottom - top) * 0.55, x + half * 0.6, bottom - h * 0.05);
      c.stroke();
    }
  }
}

/** Лиственное дерево вдали: ствол и крона из клубов — тень снизу, свет сверху слева. */
function leafy(c: C2, r: Rand, x: number, y: number, h: number, color: Rgb, bare: boolean): void {
  c.strokeStyle = css(tone(color, -0.45));
  c.lineWidth = Math.max(0.6, h * 0.05);
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x, y - h * 0.5);
  c.stroke();
  const n = 9;
  for (const pass of [0, 1, 2]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r();
      const d = h * 0.2 * Math.sqrt(r());
      const px = x + Math.cos(a) * d - pass * h * 0.04;
      const py = y - h * 0.6 + Math.sin(a) * d * 1.15 - pass * h * 0.06;
      c.fillStyle = css(tone(color, [-0.22, 0, 0.2][pass]!), bare ? 0.28 : pass ? 0.75 : 1);
      c.beginPath();
      c.arc(px, py, h * [0.19, 0.15, 0.08][pass]! * (0.8 + 0.5 * r()), 0, 7);
      c.fill();
    }
  }
}

/** Опушка: деревья вдоль линии base, дальние — мельче и бледнее. */
function wood(c: C2, r: Rand, l: Look, o: { from: number; to: number; base: (x: number) => number; size: number; haze: number }): void {
  const land = LAND[l.season];
  const winter = l.season === 'winter';
  for (let x = o.from; x < o.to; x += o.size * (0.22 + 0.34 * r())) {
    const isFir = r() < land.fir;
    const base = isFir && l.season !== 'winter' ? mix(pick(r, land.wood), hex('#2f5a3f'), 0.65) : pick(r, land.wood);
    const color = lit(tone(base, (r() - 0.5) * 0.16), l, o.haze);
    const h = o.size * (0.75 + 0.6 * r());
    if (isFir) fir(c, r, x, o.base(x) + o.size * 0.08, h * 1.15, color, winter ? 0.6 * (1 - o.haze) * (1 - l.night * 0.6) : 0);
    else leafy(c, r, x, o.base(x) + o.size * 0.08, h, color, winter);
  }
}

// ---------- земля ----------
interface Slope {
  from: number;
  to: number;
  top: (x: number) => number;
  bottom: number;
}
function slopePath(c: C2, s: Slope): void {
  c.beginPath();
  c.moveTo(s.from, s.bottom);
  for (let x = s.from; x <= s.to; x += 4) c.lineTo(x, s.top(x));
  c.lineTo(s.to, s.top(s.to));
  c.lineTo(s.to, s.bottom);
  c.closePath();
}

/** Склон: свет сверху, тень снизу и мелкая «шерсть» травы или снега вдоль уклона. */
function slope(c: C2, r: Rand, s: Slope, light: Rgb, dark: Rgb, strokes: number, snow: boolean): void {
  let min = Infinity;
  for (let x = s.from; x <= s.to; x += 8) min = Math.min(min, s.top(x));
  const g = c.createLinearGradient(0, min, 0, s.bottom);
  g.addColorStop(0, css(light));
  g.addColorStop(1, css(dark));
  c.save();
  slopePath(c, s);
  c.fillStyle = g;
  c.fill();
  c.clip();
  for (let i = 0; i < strokes; i++) {
    const x = s.from + r() * (s.to - s.from);
    const t = r() ** 1.3;
    const y = s.top(x) + t * (s.bottom - s.top(x));
    const len = (3 + 12 * r()) * (0.5 + t);
    const tilt = (s.top(x + 6) - s.top(x)) / 6;
    c.strokeStyle = r() < 0.5 ? css(tone(light, 0.16), snow ? 0.5 : 0.28) : css(tone(dark, snow ? -0.06 : -0.16), snow ? 0.22 : 0.26);
    c.lineWidth = (snow ? 1.4 : 0.8) * (0.6 + t);
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + len / 2, y + (tilt * len) / 2 - (snow ? 0.6 : 1.2), x + len, y + tilt * len);
    c.stroke();
  }
  c.restore();
}

/** Берега реки: далёкая излучина у леса и широкая вода на переднем плане слева. */
export function riverPath(c: C2, f: Frame): void {
  const { w, h, gy } = f;
  const y = (k: number) => gy + k * h;
  c.beginPath();
  c.moveTo(w * 0.7, y(0.022));
  c.bezierCurveTo(w * 0.52, y(0.026), w * 0.4, y(0.045), w * 0.49, y(0.075));
  c.bezierCurveTo(w * 0.57, y(0.1), w * 0.3, y(0.1), -2, y(0.135));
  c.lineTo(-2, y(0.27));
  c.bezierCurveTo(w * 0.34, y(0.27), w * 0.72, y(0.17), w * 0.565, y(0.082));
  c.bezierCurveTo(w * 0.5, y(0.05), w * 0.58, y(0.036), w * 0.7, y(0.022));
  c.closePath();
}

function river(c: C2, f: Frame, l: Look, r: Rand): void {
  const { w, h, gy } = f;
  const ice = l.season === 'winter';
  // мокрый или заснеженный берег
  c.save();
  riverPath(c, f);
  c.strokeStyle = css(lit(ice ? hex('#dbe7f4') : hex('#6f7a45'), l, 0.12), 0.9);
  c.lineWidth = 3 * f.s;
  c.stroke();
  c.clip();
  const g = c.createLinearGradient(0, gy, 0, gy + h * 0.27);
  if (ice) {
    g.addColorStop(0, css(mix(lit(hex('#cfe0ef'), l), l.sky.low, 0.5)));
    g.addColorStop(1, css(mix(lit(hex('#9dbad6'), l), l.sky.mid, 0.4)));
  } else {
    g.addColorStop(0, css(mix(l.sky.edge, l.sky.low, 0.5)));
    g.addColorStop(0.45, css(mix(l.sky.low, l.sky.mid, 0.55)));
    g.addColorStop(1, css(mix(l.sky.mid, l.sky.top, 0.7)));
  }
  c.fillStyle = g;
  c.fillRect(0, gy, w, h);
  // отражение леса: тёмные столбики, размытые к низу
  const land = LAND[l.season];
  for (let x = 0; x < w * 0.72; x += 2 + 4 * r()) {
    const top = gy + h * (0.022 + 0.12 * Math.max(0, 1 - x / (w * 0.6)));
    const len = h * (0.03 + 0.06 * r());
    const s = c.createLinearGradient(0, top, 0, top + len);
    const color = lit(tone(pick(r, land.wood), -0.2), l, 0.3);
    s.addColorStop(0, css(color, ice ? 0.16 : 0.42));
    s.addColorStop(1, css(color, 0));
    c.fillStyle = s;
    c.fillRect(x, top, 3 + 5 * r(), len);
  }
  if (ice) {
    // позёмка и трещинки на льду
    for (let i = 0; i < 46; i++) {
      const y = gy + h * (0.03 + 0.24 * r());
      c.fillStyle = css(lit([255, 255, 255], l), 0.16 + 0.3 * r());
      c.beginPath();
      c.ellipse(r() * w * 0.7, y, (10 + 46 * r()) * f.s, (0.7 + 2.2 * r()) * f.s, 0, 0, 7);
      c.fill();
    }
  }
  c.restore();
}

/** Хата: бревенчатые стены, белые наличники, голубые ставни, труба; вечером в окнах свет. */
function house(c: C2, r: Rand, x: number, y: number, k: number, l: Look): void {
  const snow = l.season === 'winter';
  const p = (list: ReadonlyArray<readonly [number, number]>) => {
    c.beginPath();
    list.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
    c.closePath();
  };
  const at = (h: string, k2 = 0) => css(lit(tone(hex(h), k2), l, 0.06));
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  // тень на земле
  const sh = c.createRadialGradient(16, 1, 0, 16, 1, 46);
  sh.addColorStop(0, 'rgb(20 30 40 / 0.3)');
  sh.addColorStop(1, 'rgb(20 30 40 / 0)');
  c.fillStyle = sh;
  c.save();
  c.scale(1, 0.14);
  c.fillRect(-40, -40, 120, 90);
  c.restore();
  // торец и длинная стена
  const wall = c.createLinearGradient(0, -22, 0, 0);
  wall.addColorStop(0, at('#a9713f'));
  wall.addColorStop(1, at('#7b4c2a'));
  p([[0, 0], [46, -1.5], [46, -20], [0, -21.5]]);
  c.fillStyle = wall;
  c.fill();
  const side = c.createLinearGradient(-19, 0, 0, 0);
  side.addColorStop(0, at('#c78f55'));
  side.addColorStop(1, at('#a8703f'));
  p([[0, 0], [-19, -1.2], [-19, -20.5], [-9.5, -38], [0, -21.5]]);
  c.fillStyle = side;
  c.fill();
  // брёвна: тёмная щель и светлая спинка
  for (let i = 1; i < 8; i++) {
    const yy = -i * 2.65;
    c.strokeStyle = 'rgb(45 24 10 / 0.42)';
    c.lineWidth = 0.5;
    c.beginPath();
    c.moveTo(0, yy);
    c.lineTo(46, yy * 0.93 - 1.4);
    c.moveTo(0, yy);
    c.lineTo(-19, yy * 0.96 - 1.1);
    c.stroke();
    c.strokeStyle = 'rgb(255 226 180 / 0.2)';
    c.beginPath();
    c.moveTo(0, yy + 0.9);
    c.lineTo(46, yy * 0.93 - 0.5);
    c.moveTo(0, yy + 0.9);
    c.lineTo(-19, yy * 0.96 - 0.2);
    c.stroke();
  }
  // фронтон — доски и солнце-резьба
  c.strokeStyle = 'rgb(45 24 10 / 0.3)';
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    const bx = -19 + 19 * t;
    c.beginPath();
    c.moveTo(bx, -20.7);
    c.lineTo(bx, -20.7 - 16.4 * (1 - Math.abs(t - 0.5) * 2));
    c.stroke();
  }
  // окна: наличник, стекло, переплёт, ставни
  const win = (wx: number, wy: number, ww: number, wh: number) => {
    c.fillStyle = at('#3f7fbd');
    c.fillRect(wx - ww * 0.62, wy, ww * 0.5, wh);
    c.fillRect(wx + ww * 1.12, wy, ww * 0.5, wh);
    c.fillStyle = at('#ffffff');
    c.fillRect(wx - 1, wy - 1.5, ww + 2, wh + 2.8);
    const glass = c.createLinearGradient(0, wy, 0, wy + wh);
    glass.addColorStop(0, css(mix(hex('#35506b'), hex('#ffe9a3'), l.night)));
    glass.addColorStop(1, css(mix(hex('#6f8ea8'), hex('#ffb648'), l.night)));
    c.fillStyle = glass;
    c.fillRect(wx, wy, ww, wh);
    c.fillStyle = at('#ffffff');
    c.fillRect(wx + ww / 2 - 0.35, wy, 0.7, wh);
    c.fillRect(wx, wy + wh * 0.38, ww, 0.7);
  };
  win(8, -14.6, 6, 7.6);
  win(20.5, -14.9, 6, 7.6);
  win(33, -15.2, 6, 7.6);
  win(-12.2, -14.6, 5, 7.2);
  // крыша
  const roof = c.createLinearGradient(0, -39, 0, -17);
  roof.addColorStop(0, at(snow ? '#ffffff' : '#a3937b'));
  roof.addColorStop(1, at(snow ? '#d4e2f1' : '#6f6152'));
  p([[-9.8, -39], [38.5, -37], [50, -18], [-2.6, -20]]);
  c.fillStyle = roof;
  c.fill();
  if (!snow) {
    for (let i = 0; i < 70; i++) {
      const t = r();
      const u = r();
      const xx = -9.8 + 7.2 * t + u * (48.3 + 4.3 * t);
      const yy = -39 + 19 * t + u * 2;
      c.strokeStyle = r() < 0.5 ? 'rgb(255 244 214 / 0.26)' : 'rgb(40 28 16 / 0.3)';
      c.lineWidth = 0.55;
      c.beginPath();
      c.moveTo(xx, yy);
      c.lineTo(xx + 0.9, yy + 2.6);
      c.stroke();
    }
  }
  // причелины — светлые доски по краю крыши
  c.strokeStyle = at(snow ? '#ffffff' : '#d8c19a');
  c.lineWidth = snow ? 2.2 : 1.3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-21.5, -17.8);
  c.lineTo(-9.8, -39);
  c.lineTo(-2.6, -20);
  c.stroke();
  if (snow) {
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-2.6, -19.6);
    c.lineTo(50, -17.6);
    c.stroke();
  }
  // труба
  c.fillStyle = at('#a5563c');
  c.fillRect(24, -45, 5.4, 9);
  c.fillStyle = at('#7d3d2a');
  c.fillRect(27.6, -45, 1.8, 9);
  c.fillStyle = at(snow ? '#ffffff' : '#c9775a');
  c.fillRect(23.4, -46.2, 6.6, snow ? 2 : 1.4);
  // свет из окон на стене и на снегу
  if (l.night > 0.15) {
    c.globalCompositeOperation = 'lighter';
    for (const [gx, gy, rad] of [[11, -11, 15], [23.5, -11, 15], [36, -11, 15], [-9.7, -11, 13]] as const) {
      const g = c.createRadialGradient(gx, gy, 0, gx, gy, rad);
      g.addColorStop(0, `rgb(255 176 74 / ${0.5 * l.night})`);
      g.addColorStop(1, 'rgb(255 150 50 / 0)');
      c.fillStyle = g;
      c.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    }
  }
  c.restore();
}

/** Плетень или штакетник вдоль дорожки; зимой на кольях шапки снега. */
function fence(c: C2, r: Rand, from: number, to: number, y: (x: number) => number, h: number, l: Look): void {
  const snow = l.season === 'winter';
  c.lineCap = 'round';
  c.strokeStyle = css(lit(hex('#8a7358'), l, 0.08));
  c.lineWidth = h * 0.13;
  for (const t of [0.4, 0.75]) {
    c.beginPath();
    c.moveTo(from, y(from) - h * t);
    c.lineTo(to, y(to) - h * t);
    c.stroke();
  }
  for (let x = from; x <= to; x += h * 0.42) {
    const top = y(x) - h * (0.95 + 0.14 * r());
    c.strokeStyle = css(lit(tone(hex('#a08a6c'), (r() - 0.5) * 0.25), l, 0.06));
    c.lineWidth = h * 0.17;
    c.beginPath();
    c.moveTo(x, y(x));
    c.lineTo(x + (r() - 0.5) * h * 0.06, top);
    c.stroke();
    if (snow) {
      c.fillStyle = css(lit([255, 255, 255], l));
      c.beginPath();
      c.arc(x, top, h * 0.13, 0, 7);
      c.fill();
    }
  }
}

/** Гнездо на столбе. С конца марта до августа в нём стоят буслы, остальное время оно пустое. */
function nest(c: C2, r: Rand, x: number, y: number, k: number, l: Look): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.strokeStyle = css(lit(hex('#77685a'), l, 0.08));
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, -46);
  c.stroke();
  for (let i = 0; i < 80; i++) {
    const a = r() * Math.PI;
    const d = 9 * Math.sqrt(r());
    const px = Math.cos(a) * d * 1.15;
    const py = -46 - Math.sin(a) * d * 0.62;
    c.strokeStyle = css(lit(tone(pick(r, colors('#6b5842', '#8a7355', '#57462f', '#a08860')), (r() - 0.5) * 0.2), l, 0.05));
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(px - 3 - 2 * r(), py + (r() - 0.5) * 2.4);
    c.lineTo(px + 3 + 2 * r(), py + (r() - 0.5) * 2.4);
    c.stroke();
  }
  if (l.season === 'winter') {
    c.fillStyle = css(lit([255, 255, 255], l));
    c.beginPath();
    c.ellipse(0, -51.4, 9.5, 2.6, 0, Math.PI, 0);
    c.fill();
  }
  if (l.season === 'spring' || l.season === 'summer') {
    for (const [sx, dir, s] of [[-2.5, 1, 1], [4, -1, 0.9]] as const) {
      c.save();
      c.translate(sx, -51);
      c.scale(dir * s, s);
      c.strokeStyle = css(lit(hex('#d4472e'), l));
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(-0.6, 0);
      c.lineTo(-0.4, -6);
      c.moveTo(0.9, 0);
      c.lineTo(0.7, -6);
      c.stroke();
      c.fillStyle = css(lit([252, 252, 250], l));
      c.beginPath();
      c.ellipse(0, -8, 4.6, 2.6, -0.35, 0, 7);
      c.fill();
      c.fillStyle = css(lit([32, 34, 40], l));
      c.beginPath();
      c.ellipse(-3.2, -7, 3, 1.3, -0.45, 0, 7);
      c.fill();
      c.strokeStyle = css(lit([252, 252, 250], l));
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(3, -9.4);
      c.quadraticCurveTo(4.8, -12, 4, -14.6);
      c.stroke();
      c.fillStyle = css(lit([252, 252, 250], l));
      c.beginPath();
      c.arc(4.2, -15, 1.35, 0, 7);
      c.fill();
      c.strokeStyle = css(lit(hex('#d4472e'), l));
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(5.2, -15);
      c.lineTo(9.6, -13.8);
      c.stroke();
      c.restore();
    }
  }
  c.restore();
}

export interface Spots {
  /** Верх трубы — отсюда идёт дым. */
  chimney: { x: number; y: number };
  /** Верхний край переднего луга. */
  near: (x: number) => number;
  hill: (x: number) => number;
}

/** Всё от горизонта до переднего луга — один слой: лес, поле, река, пригорок с хатой, гнездо и забор. */
export function paintLand(c: C2, f: Frame, l: Look): Spots {
  const { w, h, gy, s } = f;
  const land = LAND[l.season];
  const r = rng(1918);
  const snow = l.season === 'winter';
  // дымка над горизонтом
  const mist = c.createLinearGradient(0, gy - h * 0.12, 0, gy + 4);
  mist.addColorStop(0, css(l.sky.haze, 0));
  mist.addColorStop(1, css(l.sky.haze, 0.75));
  c.fillStyle = mist;
  c.fillRect(0, gy - h * 0.12, w, h * 0.12 + 4);
  // дальняя гряда и два плана леса
  const ridge = wave(r, 5 * s, 90 * s);
  slopePath(c, { from: 0, to: w, top: (x) => gy - 9 * s + ridge(x), bottom: gy + 8 });
  c.fillStyle = css(lit(land.ridge, l, 0.72));
  c.fill();
  const back = wave(r, 3 * s, 70 * s);
  wood(c, r, l, { from: -6, to: w + 6, base: (x) => gy + 1 + back(x) * 0.6, size: 12 * s, haze: 0.56 });
  const field = wave(r, 3 * s, 120 * s);
  const fieldTop = (x: number) => gy + 2 * s + field(x);
  slope(c, r, { from: 0, to: w, top: fieldTop, bottom: h * 0.92 }, lit(land.field[0]!, l, 0.24), lit(mix(land.field[1]!, land.near[0]!, 0.5), l, 0.04), 420, snow);
  if (l.season === 'summer') {
    // цветущий лён — голубая полоса за рекой
    const blue = lit(hex('#7fa3dd'), l, 0.12);
    const flax = c.createLinearGradient(0, 0, w * 0.44, 0);
    flax.addColorStop(0, css(blue, 0.9));
    flax.addColorStop(0.7, css(blue, 0.7));
    flax.addColorStop(1, css(blue, 0));
    c.fillStyle = flax;
    c.beginPath();
    c.moveTo(0, gy + h * 0.038);
    c.quadraticCurveTo(w * 0.2, gy + h * 0.034, w * 0.44, gy + h * 0.036);
    c.quadraticCurveTo(w * 0.2, gy + h * 0.05, 0, gy + h * 0.075);
    c.fill();
  }
  wood(c, r, l, { from: -8, to: w * 0.3, base: (x) => fieldTop(x) + 3 * s, size: 19 * s, haze: 0.34 });
  river(c, f, l, r);
  // пригорок справа: на нём хата
  const bump = wave(r, 2.6 * s, 60 * s);
  const hill = (x: number) => {
    const t = Math.max(0, Math.min(1, (x / w - 0.4) / 0.38));
    const up = t * t * (3 - 2 * t);
    return gy + h * (0.31 - 0.29 * up) + bump(x) * up;
  };
  wood(c, r, l, { from: w * 0.78, to: w + 14, base: (x) => hill(x) + 2, size: 27 * s, haze: 0.18 });
  slope(c, r, { from: w * 0.4, to: w, top: hill, bottom: h * 0.95 }, lit(land.hill[0]!, l, 0.08), lit(land.hill[1]!, l, 0.02), 520, snow);
  const k = 1.18 * s;
  const hx = w * 0.735;
  const hy = hill(hx + 12 * k) + 5 * s;
  nest(c, r, w * 0.615, hill(w * 0.615) + 4 * s, 0.95 * s, l);
  house(c, r, hx, hy, k, l);
  fence(c, r, hx + 54 * k, w * 0.985, (x) => hill(x) + 8 * s, 9.5 * s, l);
  // дорожка от дома
  c.save();
  slopePath(c, { from: w * 0.4, to: w, top: hill, bottom: h });
  c.clip();
  const path = c.createLinearGradient(0, hy, 0, h * 0.9);
  const sand = lit(snow ? hex('#dfe9f5') : hex('#d9c08a'), l, 0.06);
  path.addColorStop(0, css(sand, 0.85));
  path.addColorStop(1, css(sand, 0.35));
  c.fillStyle = path;
  c.beginPath();
  c.moveTo(hx + 12 * k, hy - 1);
  c.bezierCurveTo(hx + 6 * k, hy + h * 0.06, hx + 30 * k, hy + h * 0.1, hx - 26 * k, h * 0.96);
  c.lineTo(hx + 18 * k, h * 0.96);
  c.bezierCurveTo(hx + 52 * k, hy + h * 0.12, hx + 18 * k, hy + h * 0.06, hx + 15.4 * k, hy - 1);
  c.fill();
  c.restore();
  // передний луг
  const edge = wave(r, 3 * s, 110 * s);
  const near = (x: number) => h * 0.835 + edge(x);
  slope(c, r, { from: 0, to: w, top: near, bottom: h }, lit(land.near[0]!, l), lit(land.near[1]!, l), 420, snow);
  return { chimney: { x: hx + 26.7 * k, y: hy - 46 * k }, near, hill };
}

// ---------- берёза ----------
export interface Birch {
  trunk: HTMLCanvasElement;
  crown: HTMLCanvasElement[];
  w: number;
  h: number;
}

/** Берёза у правого края: белый ствол с чёрточками, пониклые ветви; крона — два слоя, чтобы качались вразнобой. */
export function paintBirch(f: Frame, l: Look, size: number): Birch {
  const w = size * 0.95;
  const h = size * 1.04;
  const land = LAND[l.season];
  const winter = l.season === 'winter';
  const r = rng(77);
  const bx = w * 0.52;
  const at = (t: number) => ({ x: bx + Math.sin(t * 2.6) * size * 0.035 - t * size * 0.05, y: h - t * size * 0.96 });
  const width = (t: number) => size * (0.023 * (1 - t) ** 0.85 + 0.003);
  const branches = Array.from({ length: 24 }, (_, i) => {
    const t = 0.3 + (i / 24) * 0.68;
    const dir = i % 2 ? 1 : -1;
    const len = size * (0.37 - 0.27 * t) * (0.75 + 0.5 * r());
    const p = at(t);
    return { t, dir, len, x: p.x, y: p.y, ex: p.x + dir * len, ey: p.y - len * (0.45 + 0.4 * r()) };
  });
  const bark = lit(hex('#4a4038'), l);
  const trunk = layer(f, w, h, (c) => {
    c.lineCap = 'round';
    for (const b of branches) {
      c.strokeStyle = css(bark, 0.95);
      // ветка сужается к концу: три отрезка разной толщины
      for (const [end, k] of [[1, 0.16], [0.66, 0.27], [0.33, 0.42]] as const) {
        c.lineWidth = Math.max(0.5, width(b.t) * k);
        const qx = b.x + b.dir * b.len * 0.4 * end;
        const qy = b.y - (b.y - b.ey) * 0.95 * end;
        const u = end;
        const px = (1 - u) ** 2 * b.x + 2 * (1 - u) * u * (b.x + b.dir * b.len * 0.4) + u * u * b.ex;
        const py = (1 - u) ** 2 * b.y + 2 * (1 - u) * u * (b.y - (b.y - b.ey) * 0.95) + u * u * b.ey;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.quadraticCurveTo(qx, qy, px, py);
        c.stroke();
      }
    }
    const steps = 60;
    for (let i = 0; i < steps; i++) {
      const a = at(i / steps);
      const b = at((i + 1) / steps);
      const wa = width(i / steps);
      const g = c.createLinearGradient(a.x - wa, 0, a.x + wa, 0);
      g.addColorStop(0, css(lit(hex('#e9e6df'), l)));
      g.addColorStop(0.35, css(lit(hex('#ffffff'), l)));
      g.addColorStop(1, css(lit(hex('#a7a39f'), l)));
      c.fillStyle = g;
      c.fillRect(a.x - wa, b.y - 0.6, wa * 2, a.y - b.y + 1.2);
    }
    for (let i = 0; i < 34; i++) {
      const t = r() * 0.86;
      const p = at(t);
      const wt = width(t);
      const side = r() < 0.5 ? -1 : 1;
      c.fillStyle = css(lit(hex('#2c2622'), l), 0.85);
      c.beginPath();
      c.ellipse(p.x + side * wt * (0.25 + 0.4 * r()), p.y, wt * (0.3 + 0.4 * r()), Math.max(0.5, wt * (0.07 + 0.12 * r())), 0, 0, 7);
      c.fill();
    }
  });
  const crown = [0, 1].map((part) =>
    layer(f, w, h, (c) => {
      const q = rng(300 + part);
      c.lineCap = 'round';
      branches.forEach((b, i) => {
        if (i % 2 !== part) return;
        for (let j = 0; j < 10; j++) {
          const u = 0.16 + 0.84 * (j / 9);
          // точка на ветке
          const cx = b.x + b.dir * b.len * 0.4;
          const cy = b.y - (b.y - b.ey) * 0.95;
          const sx = (1 - u) ** 2 * b.x + 2 * (1 - u) * u * cx + u * u * b.ex;
          const sy = (1 - u) ** 2 * b.y + 2 * (1 - u) * u * cy + u * u * b.ey;
          const drop = size * (0.09 + 0.15 * q()) * (0.75 + 0.5 * (1 - b.t));
          const bend = b.dir * size * (0.015 + 0.03 * q());
          c.strokeStyle = winter ? css(lit(hex('#dfe9f4'), l), 0.85) : css(bark, 0.6);
          c.lineWidth = winter ? 0.9 : 0.6;
          c.beginPath();
          c.moveTo(sx, sy);
          c.quadraticCurveTo(sx + bend, sy + drop * 0.35, sx + bend * 1.2, sy + drop);
          c.stroke();
          const n = Math.round((winter ? 7 : 15) * (0.8 + 0.4 * q()));
          for (let m = 0; m < n; m++) {
            const v = m / n;
            const px = sx + bend * (2 * v * (1 - v) + 1.2 * v * v) + (q() - 0.5) * size * 0.032;
            const py = sy + drop * v + (q() - 0.5) * size * 0.012;
            if (winter) {
              // иней: короткие светлые иголочки
              c.strokeStyle = css(lit(pick(q, land.crown), l), 0.5 + 0.4 * q());
              c.lineWidth = 0.7;
              c.beginPath();
              c.moveTo(px, py);
              c.lineTo(px + (q() - 0.5) * 5, py + 1 + 3 * q());
              c.stroke();
              continue;
            }
            const sun = 0.18 * (1 - py / h) - 0.1 + 0.16 * (q() - 0.5) - (px > bx ? 0.05 : 0);
            c.fillStyle = css(lit(tone(pick(q, land.crown), sun), l), 0.94);
            c.beginPath();
            c.ellipse(px, py, size * (0.0068 + 0.0042 * q()), size * (0.0042 + 0.0024 * q()), 0.9 + q() * 1.6, 0, 7);
            c.fill();
          }
        }
      });
    }),
  );
  return { trunk, crown, w, h };
}

/** Ёлочка на переднем плане (зимой — под снегом). */
export function paintFir(f: Frame, l: Look, size: number): HTMLCanvasElement {
  return layer(f, size * 0.66, size * 1.06, (c) => {
    fir(c, rng(5), size * 0.33, size * 1.04, size, lit(hex('#2f6446'), l), l.season === 'winter' ? 0.9 * (1 - 0.55 * l.night) : 0);
  });
}
