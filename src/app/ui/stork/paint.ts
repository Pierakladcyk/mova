/** Рисует кадр бусла на холсте. Части, которые не меняются (крыло, туловище, цветок), рисуются один раз и потом только
 *  поворачиваются и сдвигаются — поэтому живая птица почти не нагружает устройство. */
import { ID, isGroup, mul, type Group, type Item, type Matrix, type Paint } from '../../../core/draw/shapes.ts';

type Ctx = CanvasRenderingContext2D;
interface Ready {
  el: HTMLCanvasElement;
  /** левый верхний угол и точек на единицу рисунка */
  x: number;
  y: number;
  k: number;
}
/** Готовые части: для каждой — по одной картинке на каждый размер птицы. */
const ready = new WeakMap<Item[], Map<number, Ready>>();

function color(c: Ctx, p: Paint): string | CanvasGradient {
  if (typeof p === 'string') return p;
  const g = p.kind === 'linear' ? c.createLinearGradient(...p.from, ...p.to) : c.createRadialGradient(...p.at, 0, ...p.at, p.r);
  for (const [at, hex, a = 1] of p.stops) g.addColorStop(at, a === 1 ? hex : hex + Math.round(a * 255).toString(16).padStart(2, '0'));
  return g;
}

/** Границы фигур с запасом на обводку. */
function bounds(items: Item[], m: Matrix = ID, box = [Infinity, Infinity, -Infinity, -Infinity]): number[] {
  for (const x of items) {
    if (isGroup(x)) {
      bounds(x.items, x.transform ? mul(m, x.transform) : m, box);
      continue;
    }
    const v = x.d.match(/-?\d+(?:\.\d+)?/g) ?? [];
    const pad = x.stroke ? (x.width ?? 1) / 2 : 0;
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [a, b] = [Number(v[i]), Number(v[i + 1])];
      const [px, py] = [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5]];
      box[0] = Math.min(box[0]!, px - pad);
      box[1] = Math.min(box[1]!, py - pad);
      box[2] = Math.max(box[2]!, px + pad);
      box[3] = Math.max(box[3]!, py + pad);
    }
  }
  return box;
}

function make(items: Item[], k: number): Ready {
  const [x0, y0, x1, y1] = bounds(items) as [number, number, number, number];
  const el = document.createElement('canvas');
  el.width = Math.ceil((x1 - x0) * k) + 2;
  el.height = Math.ceil((y1 - y0) * k) + 2;
  const c = el.getContext('2d');
  const at: Ready = { el, x: x0 - 1 / k, y: y0 - 1 / k, k };
  if (c) {
    c.lineCap = c.lineJoin = 'round';
    c.setTransform(k, 0, 0, k, -at.x * k, -at.y * k);
    paint(c, items, 0);
  }
  return at;
}

function draw(c: Ctx, g: Group, k: number): void {
  let sizes = ready.get(g.items);
  if (!sizes) ready.set(g.items, (sizes = new Map()));
  let r = sizes.get(k);
  if (!r) sizes.set(k, (r = make(g.items, k)));
  c.drawImage(r.el, r.x, r.y, r.el.width / r.k, r.el.height / r.k);
}

/** k — точек на единицу рисунка для готовых частей; 0 — рисовать всё заново. */
export function paint(c: Ctx, items: readonly Item[], k: number): void {
  for (const x of items) {
    if (isGroup(x)) {
      c.save();
      if (x.transform) c.transform(...x.transform);
      if (x.clip) c.clip(new Path2D(x.clip));
      if (x.opacity !== undefined) c.globalAlpha *= x.opacity;
      if (x.still && k) draw(c, x, k);
      else paint(c, x.items, k);
      c.restore();
      continue;
    }
    const path = new Path2D(x.d);
    const alpha = c.globalAlpha;
    if (x.opacity !== undefined) c.globalAlpha = alpha * x.opacity;
    if (x.fill) {
      c.fillStyle = color(c, x.fill);
      c.fill(path);
    }
    if (x.stroke) {
      c.strokeStyle = color(c, x.stroke);
      c.lineWidth = x.width ?? 1;
      c.stroke(path);
    }
    c.globalAlpha = alpha;
  }
}
