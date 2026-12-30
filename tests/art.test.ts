/** Картинки: в проекте лежит только то, что рисует его собственный код (npm run art).
 *  Чужая картинка — это права, метаданные и невидимые метки, поэтому лишний файл останавливает проверку. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Canvas } from '../tools/draw/engine.ts';
import { drawIcon, drawTexts, iconPaths } from '../tools/draw/files.ts';
import { setWord } from '../tools/draw/letters.ts';

const ROOT = join(import.meta.dirname, '..');
const PICTURE = /\.(png|jpe?g|jfif|webp|avif|gif|bmp|tiff?|heic|heif|ico|icns|psd|svg)$/i;
/** Программы, собранное приложение, исходники словаря и папка для публикации (она копируется отсюда). */
const SKIP = new Set(['node_modules', '.tools', '.git', 'dist', 'na-github']);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    if (SKIP.has(f.name)) return [];
    const path = join(dir, f.name);
    return f.isDirectory() ? walk(path) : [relative(ROOT, path).replaceAll('\\', '/')];
  });

/** PNG → точки RGBA (только тот вид PNG, который пишет tools/draw/engine.ts). */
function readPng(file: string): { w: number; h: number; px: Buffer; chunks: string[] } {
  const buf = readFileSync(file);
  const chunks: string[] = [];
  const data: Buffer[] = [];
  let [w, h, bpp] = [0, 0, 4];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    chunks.push(type);
    if (type === 'IHDR') [w, h, bpp] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9] === 6 ? 4 : 3];
    if (type === 'IDAT') data.push(body);
    p += len + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      const l = i >= bpp ? out[at - bpp]! : 0;
      const u = y ? out[at - stride]! : 0;
      const ul = y && i >= bpp ? out[at - stride - bpp]! : 0;
      const e = l + u - ul;
      const [a, b, c] = [Math.abs(e - l), Math.abs(e - u), Math.abs(e - ul)];
      const add = [0, l, u, (l + u) >> 1, a <= b && a <= c ? l : b <= c ? u : ul][filter]!;
      out[at] = raw[y * (stride + 1) + 1 + i]! + add;
    }
  }
  const px = Buffer.alloc(w * h * 4, 255);
  for (let i = 0; i < w * h; i++) out.copy(px, i * 4, i * bpp, i * bpp + bpp);
  return { w, h, px, chunks };
}

/** Тот же рисунок: числа могут расходиться на единицу последнего знака — разные версии Node считают синусы чуть по-разному. */
const NUMBER = /-?\d*\.?\d+/g;
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const shape = (s: string) => s.replace(NUMBER, '#').replace(/\s+/g, '');
  const [x, y] = [a.match(NUMBER) ?? [], b.match(NUMBER) ?? []];
  return shape(a) === shape(b) && x.every((v, i) => Math.abs(Number(v) - Number(y[i])) < 0.21);
}

describe('картинки', () => {
  const texts = drawTexts();
  const icons = iconPaths();

  it('в проекте только те, что рисует код', () => {
    const drawn = [...Object.keys(texts).filter((f) => PICTURE.test(f)), ...Object.keys(icons)].sort();
    const found = walk(ROOT).filter((f) => PICTURE.test(f));
    expect(found.filter((f) => !f.startsWith('docs/')).sort()).toEqual(drawn);
    // docs на GitHub — готовое приложение: в нём точные копии тех же картинок
    const ours = new Set(drawn.map((f) => readFileSync(join(ROOT, f), 'latin1')));
    expect(found.filter((f) => f.startsWith('docs/') && !ours.has(readFileSync(join(ROOT, f), 'latin1')))).toEqual([]);
  });

  it('узоры совпадают с кодом', () => {
    for (const [path, body] of Object.entries(texts)) {
      expect(existsSync(join(ROOT, path)), path).toBe(true);
      expect(same(readFileSync(join(ROOT, path), 'utf8'), body), `${path}: запустите npm run art`).toBe(true);
    }
    const svg = Object.values(texts)[0]!;
    expect(same(svg, svg.replace('<path', '<path id="x"')), 'лишний признак должен быть замечен').toBe(false);
    expect(same(svg, svg.replace(/ d="M(\d+)/, (_, n) => ` d="M${Number(n) + 5}`)), 'сдвиг должен быть замечен').toBe(false);
  });

  it('в SVG одни фигуры: ни текста, ни ссылок, ни вложенных картинок', () => {
    for (const [path, body] of Object.entries(texts)) {
      if (!path.endsWith('.svg')) continue;
      const tags = new Set([...body.matchAll(/<([a-zA-Z]+)/g)].map((m) => m[1]));
      const allowed = new Set(['svg', 'defs', 'g', 'path', 'rect', 'circle', 'pattern', 'clipPath', 'linearGradient', 'radialGradient', 'stop']);
      expect([...tags].filter((t) => !allowed.has(t!)), path).toEqual([]);
      expect(/href|data:|<!--|<\?/.test(body), path).toBe(false);
    }
  });

  it.each(Object.entries(icons))('%s совпадает с кодом, лишних данных в файле нет', (path, name) => {
    const file = readPng(join(ROOT, path));
    expect([...new Set(file.chunks)]).toEqual(['IHDR', 'IDAT', 'IEND']);
    const drawn = drawIcon(name).pixels();
    expect(file.w * file.h * 4).toBe(drawn.length);
    let worst = 0;
    for (let i = 0; i < drawn.length; i++) worst = Math.max(worst, Math.abs(drawn[i]! - file.px[i]!));
    expect(worst, 'запустите npm run art').toBeLessThanOrEqual(2);
  });

  it('углы щита и букв острые, а буквы слова ровные и стоят на одной линии', () => {
    const corner = (sharp: boolean) => new Canvas(20, 20).draw([{ d: 'M5 5L15 5L15 15L5 15Z', stroke: '#000000', width: 4, sharp }]).pixels()[(3 * 20 + 3) * 4 + 3]!;
    expect(corner(true)).toBe(255);
    expect(corner(false)).toBeLessThan(200);
    for (const text of ['МОВА', 'ТАРАШКЕВІЦА']) {
      let edge = -Infinity;
      for (const { d, m } of setWord(text, 20, (x, w) => [1, 0, 0, 1, x - w / 2, 0])) {
        const xs = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((q) => Number(q[1]) + m[4]);
        expect(m[5]).toBe(0);
        // соседние буквы не налезают друг на друга
        expect(Math.min(...xs), text).toBeGreaterThan(edge);
        edge = Math.max(...xs);
      }
    }
  });
});
