/**
 * Пейзаж для баннера: всё, что движется. Облака плывут, река поблёскивает, трава и берёза качаются на ветру,
 * над трубой вьётся дым. Зимой идёт снег, весной летят лепестки, летом — пух, а ночью светлячки, осенью — листья
 * и клин журавлей. Каждый кадр рисуется заново поверх готовых слоёв (paint.ts); без анимаций рисуется один кадр.
 */
import { rng } from '../../../core/course/generate.ts';
import { css, hex, mix, type Look, type Rgb } from '../../../core/scene/look.ts';
import { LAND, layer, lit, paintBirch, paintCloud, paintFir, paintLand, paintSky, riverPath, type C2, type Frame } from './paint.ts';

export interface Scene {
  draw: (c: C2, time: number) => void;
}

interface Blade {
  x: number;
  y: number;
  h: number;
  lean: number;
  w: number;
  color: string;
  phase: number;
  flower?: { kind: 'cornflower' | 'daisy' | 'poppy' | 'dandelion' | 'reed'; size: number };
}

/** Порыв ветра: медленная волна, которая бежит слева направо, и мелкая дрожь. */
const wind = (x: number, t: number): number => 0.55 * Math.sin(t * 0.9 - x * 0.012) + 0.3 * Math.sin(t * 1.7 - x * 0.03 + 1.3) + 0.15 * Math.sin(t * 3.1 + x * 0.05);

function flower(c: C2, x: number, y: number, kind: Exclude<NonNullable<Blade['flower']>['kind'], 'reed'>, size: number, l: Look, tilt: number): void {
  const petals = (n: number, len: number, wide: number, color: Rgb, center: Rgb, core: number) => {
    c.fillStyle = css(lit(color, l));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + tilt;
      c.beginPath();
      c.ellipse(x + Math.cos(a) * len * 0.55, y + Math.sin(a) * len * 0.4, len * 0.52, wide, a * 0.9, 0, 7);
      c.fill();
    }
    c.fillStyle = css(lit(center, l));
    c.beginPath();
    c.ellipse(x, y, core, core * 0.8, 0, 0, 7);
    c.fill();
  };
  if (kind === 'cornflower') petals(9, size, size * 0.2, hex('#3f6fe0'), hex('#5a3fa8'), size * 0.26);
  else if (kind === 'daisy') petals(11, size, size * 0.15, hex('#ffffff'), hex('#f5bd1f'), size * 0.32);
  else if (kind === 'poppy') petals(5, size * 0.95, size * 0.46, hex('#e0372f'), hex('#2c1a22'), size * 0.24);
  else petals(14, size * 0.8, size * 0.16, hex('#ffd23a'), hex('#f0a81a'), size * 0.3);
}

export function buildScene(f: Frame, l: Look): Scene {
  const { w, h, gy, s, dpr } = f;
  const r = rng(2026);
  const land = LAND[l.season];
  const winter = l.season === 'winter';

  const sky = layer(f, w, h, (c) => paintSky(c, f, l));
  let spots!: ReturnType<typeof paintLand>;
  const ground = layer(f, w, h, (c) => {
    spots = paintLand(c, f, l);
  });
  const clouds = Array.from({ length: Math.max(4, Math.round(w / 150)) }, (_, i) => {
    const ch = (34 + 44 * r()) * s;
    const cw = ch * (2.5 + 1.3 * r());
    return { img: paintCloud(f, l, rng(40 + i), cw, ch), w: cw, h: ch, x: ((i + 0.7 * r()) / Math.max(4, Math.round(w / 150))) * (w + 240), y: gy * (0.03 + 0.5 * r()), v: (2.2 + 3.4 * r()) * (ch / 60), a: 0.62 + 0.3 * r() };
  });
  const size = Math.min(h * 0.8, w * 0.62, 260);
  const birch = paintBirch(f, l, size);
  const birchX = w - birch.w * 0.66;
  const birchY = Math.min(h * 0.93, spots.hill(w * 0.95) + h * 0.27) - birch.h;
  const firSize = Math.min(h * 0.3, 74 * s);
  const tree = winter ? paintFir(f, l, firSize) : null;
  const firX = w * 0.885 - firSize * 0.33;

  const stars = l.night > 0.2 ? Array.from({ length: Math.round(w / 7) }, () => ({ x: r() * w, y: r() ** 1.4 * gy * 0.9, m: 0.45 + 0.95 * r() ** 3, p: r() * 6.3, v: 0.6 + 1.6 * r() })) : [];

  // трава: дальние травинки ниже и рисуются раньше ближних
  const blades: Blade[] = [];
  const count = Math.round(w * (winter ? 0.05 : 0.62));
  for (let i = 0; i < count; i++) {
    const x = r() * (w + 10) - 5;
    const y = spots.near(x) + r() ** 1.1 * (h - spots.near(x)) + 2;
    const depth = (y - h * 0.82) / (h * 0.18);
    blades.push({ x, y, h: (winter ? 15 : 9) * s * (0.7 + 0.75 * r()) * (0.75 + 0.6 * depth), lean: (r() - 0.45) * 0.5, w: 0.9 + 0.8 * r(), color: css(lit(mix(land.blade[Math.floor(r() * land.blade.length)]!, land.near[1]!, 0.25 * r()), l)), phase: r() * 6.3 });
  }
  const flowers: Record<Look['season'], ReadonlyArray<NonNullable<Blade['flower']>['kind']>> = {
    winter: [], spring: ['dandelion', 'dandelion', 'daisy'], summer: ['cornflower', 'cornflower', 'cornflower', 'daisy', 'poppy'], autumn: ['daisy'],
  };
  const kinds = flowers[l.season];
  if (kinds.length) {
    for (let i = 0; i < Math.round(w * (l.season === 'autumn' ? 0.012 : 0.05)); i++) {
      const x = r() * w;
      const y = spots.near(x) + r() * (h - spots.near(x)) * 0.8 + 3;
      const depth = (y - h * 0.82) / (h * 0.18);
      blades.push({ x, y, h: (13 + 9 * r()) * s * (0.8 + 0.4 * depth), lean: (r() - 0.5) * 0.4, w: 0.9, color: css(lit(land.blade[0]!, l)), phase: r() * 6.3, flower: { kind: kinds[Math.floor(r() * kinds.length)]!, size: (2.5 + 1.3 * r()) * s * (0.85 + 0.4 * depth) } });
    }
  }
  // камыш у воды слева
  for (let i = 0; i < Math.round(20 * s); i++) {
    const x = w * 0.02 + r() ** 1.6 * w * 0.3;
    const reed = i % 3 === 0;
    blades.push({ x, y: spots.near(x) + 3 + 4 * r(), h: (26 + 20 * r()) * s, lean: (r() - 0.5) * 0.3, w: 1.1, color: css(lit(winter || l.season === 'autumn' ? hex('#a8925c') : land.blade[0]!, l)), phase: r() * 6.3, ...(reed ? { flower: { kind: 'reed' as const, size: 4.4 * s } } : {}) });
  }
  blades.sort((a, b) => a.y - b.y);

  const glints = Array.from({ length: winter ? 0 : 46 }, () => ({ x: r() * w * 0.62, k: r(), len: 6 + 22 * r(), p: r() * 6.3, v: 0.6 + r() }));
  const frost = Array.from({ length: winter ? 42 : 0 }, () => ({ x: r() * w, y: h * 0.84 + r() * h * 0.15, p: r() * 6.3 }));
  const flakes = Array.from({ length: winter ? Math.round(w / 5) : 0 }, () => ({ x: r() * w, y: r() * h, z: 0.35 + 0.65 * r() ** 1.6, p: r() * 6.3 }));
  const leaves = Array.from({ length: l.season === 'autumn' ? 16 : l.season === 'spring' ? 12 : 0 }, () => ({ x: r() * w * 1.1, t: r(), v: 0.05 + 0.05 * r(), p: r() * 6.3, c: lit(l.season === 'spring' ? hex(r() < 0.5 ? '#fff1f4' : '#ffd9e2') : land.crown[Math.floor(r() * land.crown.length)]!, l), k: 0.7 + 0.6 * r() }));
  const fluff = Array.from({ length: l.season === 'summer' ? 14 : 0 }, () => ({ x: r() * w, y: h * (0.45 + 0.5 * r()), p: r() * 6.3, v: 0.5 + r() }));
  const smokeOn = l.season === 'winter' || l.season === 'autumn' || l.night > 0.3;

  const drawBlade = (c: C2, b: Blade, t: number) => {
    const bend = (b.lean + (wind(b.x, t) + 0.25 * Math.sin(t * 2.1 + b.phase)) * 0.26) * b.h;
    const tx = b.x + bend;
    const ty = b.y - b.h * (1 - Math.min(0.2, (bend * bend) / (b.h * b.h * 5)));
    c.strokeStyle = b.color;
    c.lineWidth = b.w;
    c.beginPath();
    c.moveTo(b.x, b.y);
    c.quadraticCurveTo(b.x + bend * 0.18, b.y - b.h * 0.6, tx, ty);
    c.stroke();
    if (b.flower?.kind === 'reed') {
      // камыш: бархатный початок вдоль верха стебля, над ним тонкий кончик
      const dx = b.x + bend * 0.5 - tx;
      const dy = b.y - b.h * 0.7 - ty;
      const d = Math.hypot(dx, dy) || 1;
      const at = (k: number) => [tx + (dx / d) * k, ty + (dy / d) * k] as const;
      c.strokeStyle = css(lit(hex(winter ? '#7a5a3a' : '#6a4526'), l));
      c.lineWidth = b.flower.size * 0.55;
      c.beginPath();
      c.moveTo(...at(b.flower.size * 0.8));
      c.lineTo(...at(b.flower.size * 2.7));
      c.stroke();
    } else if (b.flower) flower(c, tx, ty, b.flower.kind, b.flower.size, l, b.phase + bend * 0.02);
    else if (winter) {
      c.fillStyle = css(lit([255, 255, 255], l));
      c.beginPath();
      c.arc(tx, ty, 1.7 * s, 0, 7);
      c.fill();
    }
  };

  /** Птица в полёте: два крыла-дуги; у бусла концы крыльев чёрные. */
  const bird = (c: C2, x: number, y: number, k: number, flap: number, stork: boolean) => {
    const up = Math.sin(flap) * 0.55 + 0.12;
    const white = css(lit([250, 250, 248], l));
    const dark = css(mix(lit([40, 44, 52], l), l.sky.mid, stork ? 0 : 0.35));
    c.lineCap = 'round';
    for (const d of [-1, 1]) {
      const ex = x + d * 9 * k;
      const ey = y - up * 7 * k;
      const mx = x + d * 4.4 * k;
      const my = y - up * 7.4 * k - 1.2 * k;
      c.strokeStyle = stork ? white : dark;
      c.lineWidth = (stork ? 2 : 1.3) * k;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(mx, my, (mx + ex) / 2, (my + ey) / 2 + 0.4 * k);
      c.stroke();
      c.strokeStyle = dark;
      c.lineWidth = (stork ? 1.7 : 1.1) * k;
      c.beginPath();
      c.moveTo((mx + ex) / 2, (my + ey) / 2 + 0.4 * k);
      c.lineTo(ex, ey + 0.8 * k);
      c.stroke();
    }
    c.strokeStyle = stork ? white : dark;
    c.lineWidth = 1.7 * k;
    c.beginPath();
    c.moveTo(x - 3.4 * k, y + 0.5 * k);
    c.lineTo(x + 4.6 * k, y - 0.3 * k);
    c.stroke();
    if (stork) {
      c.strokeStyle = css(lit(hex('#d4472e'), l));
      c.lineWidth = 0.8 * k;
      c.beginPath();
      c.moveTo(x + 5 * k, y - 0.3 * k);
      c.lineTo(x + 8 * k, y + 0.1 * k);
      c.moveTo(x - 3.6 * k, y + 0.7 * k);
      c.lineTo(x - 7 * k, y + 1.5 * k);
      c.stroke();
    }
  };

  const birds = (c: C2, t: number) => {
    if (l.night > 0.6) return;
    if (l.season === 'autumn') {
      // журавлиный клин улетает на юг
      const p = ((t + 9) % 48) / 34;
      if (p > 1) return;
      const x = -90 + p * (w + 200);
      const y = gy * (0.46 - 0.2 * p);
      for (let i = -4; i <= 4; i++) bird(c, x - Math.abs(i) * 12 * s, y + i * 6 * s, 0.42 * s, t * 5 + i, false);
      return;
    }
    if (winter) {
      const p = ((t + 6) % 40) / 26;
      if (p > 1) return;
      for (const [i, dy] of [[0, 0], [1, 9], [2, -7]] as const) bird(c, w + 40 - p * (w + 120) + i * 19 * s, gy * 0.5 + dy * s + Math.sin(t * 0.8 + i) * 4, 0.42 * s, t * 7 + i * 2, false);
      return;
    }
    // бусел кружит: парит, изредка взмахивая крыльями
    const p = ((t + 5) % 44) / 30;
    if (p > 1) return;
    const x = -40 + p * (w + 90);
    const y = gy * (0.52 - 0.22 * Math.sin(p * Math.PI)) + Math.sin(t * 0.7) * 5;
    const glide = Math.sin(t * 0.55) > 0.1;
    bird(c, x, y, 1.05 * s, glide ? 0.35 + 0.12 * Math.sin(t * 1.3) : t * 6, true);
  };

  const crown = (c: C2, img: HTMLCanvasElement, angle: number) => {
    // качается вокруг середины ствола
    c.save();
    c.translate(birchX + birch.w * 0.54, birchY + birch.h * 0.62);
    c.rotate(angle);
    c.drawImage(img, -birch.w * 0.54, -birch.h * 0.62, birch.w, birch.h);
    c.restore();
  };

  return {
    draw(c, time) {
      const t = time + 40; // чтобы первый кадр был уже «живым»: снег в воздухе, птица в пути
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.drawImage(sky, 0, 0, w, h);
      for (const st of stars) {
        c.fillStyle = `rgb(255 255 255 / ${(l.night * (0.45 + 0.4 * Math.sin(t * st.v + st.p)) * Math.min(1, st.m)).toFixed(3)})`;
        c.beginPath();
        c.arc(st.x, st.y, st.m, 0, 7);
        c.fill();
      }
      for (const k of clouds) {
        const span = w + k.w + 60;
        const x = ((k.x + t * k.v) % span) - k.w - 30;
        c.globalAlpha = k.a;
        c.drawImage(k.img, x, k.y, k.w, k.h);
      }
      c.globalAlpha = 1;
      birds(c, t);
      c.drawImage(ground, 0, 0, w, h);

      // блики на воде
      if (glints.length) {
        c.save();
        riverPath(c, f);
        c.clip();
        c.lineCap = 'round';
        for (const g of glints) {
          const a = Math.max(0, Math.sin(t * g.v + g.p));
          const y = gy + h * (0.03 + 0.23 * g.k);
          c.strokeStyle = css(mix(l.sky.edge, [255, 255, 255], 0.35 * (1 - l.night)), 0.5 * a * (0.35 + 0.65 * g.k));
          c.lineWidth = 0.6 + 1.1 * g.k;
          const x = g.x + Math.sin(t * 0.3 + g.p) * 6;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + g.len * (0.4 + g.k), y);
          c.stroke();
        }
        c.restore();
      }

      if (smokeOn) {
        for (let i = 0; i < 11; i++) {
          const p = ((t * 0.075 + i / 11) % 1 + 1) % 1;
          const x = spots.chimney.x + p * p * 34 * s + Math.sin(p * 7 + t * 0.6) * 3 * s * p;
          const y = spots.chimney.y - p * h * 0.24;
          const rad = (1.8 + 11 * p) * s;
          const g = c.createRadialGradient(x, y, 0, x, y, rad);
          const color = mix(l.sky.cloud, l.sky.shade, 0.35);
          const a = 0.42 * Math.min(1, p * 8) * (1 - p) ** 1.3;
          g.addColorStop(0, css(color, a));
          g.addColorStop(1, css(color, 0));
          c.fillStyle = g;
          c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      }

      const sway = wind(w * 0.9, t);
      crown(c, birch.crown[0]!, sway * 0.012);
      c.drawImage(birch.trunk, birchX, birchY, birch.w, birch.h);
      crown(c, birch.crown[1]!, wind(w * 0.9, t - 0.5) * 0.016);
      if (tree) c.drawImage(tree, firX, h * 0.925 - firSize, firSize * 0.66, firSize * 1.06);

      c.lineCap = 'round';
      for (const b of blades) drawBlade(c, b, t);

      for (const x of frost) {
        const a = Math.max(0, Math.sin(t * 1.4 + x.p)) ** 6 * (1 - 0.4 * l.night);
        if (a < 0.03) continue;
        c.fillStyle = `rgb(255 255 255 / ${a.toFixed(3)})`;
        c.beginPath();
        c.arc(x.x, x.y, 1.3, 0, 7);
        c.fill();
      }
      for (const x of leaves) {
        const p = (x.t + t * x.v) % 1;
        const px = ((x.x - p * w * 0.34 + Math.sin(t * 1.1 + x.p) * 16) % (w * 1.1) + w * 1.1) % (w * 1.1);
        const turn = Math.cos(t * 2.2 + x.p);
        c.save();
        c.translate(px, p * h);
        c.rotate(t * 0.8 + x.p);
        c.fillStyle = css(x.c, 0.95);
        c.beginPath();
        c.ellipse(0, 0, 3.6 * x.k * s, (0.6 + 1.6 * Math.abs(turn)) * x.k * s, 0, 0, 7);
        c.fill();
        c.restore();
      }
      if (fluff.length) {
        const fly = l.night > 0.45;
        for (const x of fluff) {
          const px = (((x.x + t * 7 * x.v) % (w + 20)) + w + 20) % (w + 20) - 10;
          const py = x.y + Math.sin(t * 0.8 * x.v + x.p) * 14;
          const glow = fly ? Math.max(0, Math.sin(t * 1.6 * x.v + x.p)) : 0.55;
          const rad = (fly ? 6 : 2.2) * s;
          const g = c.createRadialGradient(px, py, 0, px, py, rad);
          g.addColorStop(0, fly ? `rgb(236 255 150 / ${glow.toFixed(3)})` : 'rgb(255 255 255 / 0.8)');
          g.addColorStop(fly ? 0.25 : 0.5, fly ? `rgb(190 240 90 / ${(glow * 0.4).toFixed(3)})` : 'rgb(255 255 255 / 0.3)');
          g.addColorStop(1, 'rgb(255 255 255 / 0)');
          c.fillStyle = g;
          c.fillRect(px - rad, py - rad, rad * 2, rad * 2);
        }
      }
      for (const x of flakes) {
        const py = (x.y + t * 26 * x.z) % (h + 8) - 4;
        const px = (((x.x + Math.sin(t * 0.7 * x.z + x.p) * 14 + t * 6 * x.z) % (w + 8)) + w + 8) % (w + 8) - 4;
        c.fillStyle = `rgb(255 255 255 / ${(0.3 + 0.6 * x.z).toFixed(3)})`;
        c.beginPath();
        c.arc(px, py, (0.6 + 1.7 * x.z) * s, 0, 7);
        c.fill();
      }
    },
  };
}
