/** Бусел: что бы он ни делал, рисунок остаётся целым — ноги не скользят, шея не рвётся, крылья не выходят за холст. */
import { describe, expect, it } from 'vitest';
import { isGroup, mul, ID, type Item, type Matrix } from '../src/core/draw/shapes.ts';
import { bird, DO, poke, stillBird, wake } from '../src/core/stork/acts.ts';
import { BOX, frame, type Bird, type Mood } from '../src/core/stork/rig.ts';

const MOODS: Mood[] = ['calm', 'happy', 'sad', 'think', 'celebrate'];
const VIEW = { x0: -BOX.left, y0: -BOX.top, x1: BOX.w + BOX.right, y1: BOX.h + BOX.bottom };
/** Случайность с зерном: проверка всегда одинаковая. */
const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);

/** Все точки кадра: заодно видно, нет ли в путях испорченных чисел. */
function extent(items: readonly Item[], m: Matrix = ID, box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, bad: '' }) {
  for (const x of items) {
    if (isGroup(x)) {
      if (x.opacity === 0) continue;
      const t = x.transform ? mul(m, x.transform) : m;
      if (t.some((v) => !Number.isFinite(v))) box.bad = 'поворот части';
      extent(x.items, t, box);
      continue;
    }
    if (/NaN|Infinity|undefined/.test(x.d)) box.bad = x.d.slice(0, 60);
    const v = x.d.match(/-?\d+(?:\.\d+)?/g) ?? [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [a, b] = [Number(v[i]), Number(v[i + 1])];
      const [px, py] = [m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5]];
      box.x0 = Math.min(box.x0, px);
      box.y0 = Math.min(box.y0, py);
      box.x1 = Math.max(box.x1, px);
      box.y1 = Math.max(box.y1, py);
    }
  }
  return box;
}
function whole(b: Bird, when: string): void {
  const e = extent(frame(b));
  expect(e.bad, when).toBe('');
  expect(e.x0, `${when}: слева`).toBeGreaterThan(VIEW.x0);
  expect(e.y0, `${when}: сверху`).toBeGreaterThan(VIEW.y0);
  expect(e.x1, `${when}: справа`).toBeLessThan(VIEW.x1);
  expect(e.y1, `${when}: снизу`).toBeLessThan(VIEW.y1);
}
const numbers = (b: Bird): number[] => {
  const out: number[] = [];
  const take = (v: unknown): void => {
    if (typeof v === 'number') out.push(v);
    else if (Array.isArray(v)) v.forEach(take);
    else if (v && typeof v === 'object') Object.values(v).forEach(take);
  };
  take(b.pose());
  return out;
};

describe('бусел', () => {
  it.each(MOODS)('%s: десять минут жизни без рывков и поломок', (mood) => {
    const b = bird(mood, seeded(7));
    wake(b);
    let before = numbers(b);
    for (let i = 0; i < 600 * 60; i++) {
      b.step(1 / 60);
      const now = numbers(b);
      expect(now.every(Number.isFinite), `${mood}, ${i / 60} с`).toBe(true);
      // за один кадр ничто не прыгает: ни шея, ни крыло, ни нога
      let most = 0;
      for (let k = 0; k < now.length; k++) most = Math.max(most, Math.abs(now[k]! - before[k]!));
      expect(most, `${mood}, ${(i / 60).toFixed(2)} с: скачок`).toBeLessThan(40);
      before = now;
      if (i % 45 === 0) whole(b, `${mood}, ${(i / 60).toFixed(2)} с`);
    }
  });

  it.each(Object.keys(DO))('%s: каждое дело доводится до конца', (name) => {
    for (const mood of MOODS) {
      const b = bird(mood, seeded(3));
      const rest = numbers(b);
      b.alone(DO[name as keyof typeof DO](b));
      expect(b.busy).toBe(true);
      for (let i = 0; i < 60 * 14; i++) {
        b.step(1 / 60);
        if (i % 9 === 0) whole(b, `${name} (${mood}), ${(i / 60).toFixed(2)} с`);
      }
      expect(b.busy, `${name} (${mood}) не закончилось`).toBe(false);
      expect([b.shake, b.clatter, b.nibble, b.lift]).toEqual([0, 0, 0, 0]);
      expect(numbers(b).length).toBe(rest.length);
    }
  });

  it('отзывается на нажатие, а занятую птицу второе нажатие не сбивает', () => {
    for (const mood of MOODS) {
      const b = bird(mood, seeded(11));
      wake(b);
      for (let i = 0; i < 20; i++) b.step(1 / 60);
      const was = JSON.stringify(b.pose());
      poke(b);
      expect(b.busy, mood).toBe(true);
      for (let i = 0; i < 24; i++) b.step(1 / 60);
      expect(JSON.stringify(b.pose())).not.toBe(was);
      for (let i = 0; i < 200; i++) {
        if (i % 7 === 0) poke(b);
        b.step(1 / 60);
        if (i % 20 === 0) whole(b, mood);
      }
    }
  });

  it('без анимаций поза всегда одна и та же', () => {
    for (const mood of MOODS) {
      const [a, b] = [stillBird(mood), stillBird(mood)];
      expect(JSON.stringify(frame(a))).toBe(JSON.stringify(frame(b)));
      whole(a, mood);
    }
    expect(stillBird('happy').flower).toBe(true);
    expect(stillBird('calm').flower).toBe(false);
  });

  it('медленное устройство: большой шаг времени не ломает движение', () => {
    for (const mood of MOODS) {
      const b = bird(mood, seeded(5));
      wake(b);
      for (let i = 0; i < 1200; i++) {
        b.step(0.05);
        if (i % 10 === 0) whole(b, `${mood}, кадр ${i}`);
      }
    }
  });
});
