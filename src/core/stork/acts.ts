/** Что делает бусел: повадки белого аиста. Голова живёт своей жизнью — резкий поворот, пауза, моргание; тело
 *  переступает, перья встряхиваются, хвост виляет. Большие дела (клёкот, чистка перьев, взмахи) занимают всю птицу.
 *  Порядок случайный, поэтому движения не повторяются по кругу. */
import { Bird, NECKS, type Act, type Channel, type Mood, type NeckName } from './rig.ts';

type Aim = Partial<Record<Channel, number>>;
interface Look {
  to: Aim;
  /** сколько смотреть, секунд */
  hold: [number, number];
  weight: number;
}
/** Обычная поза каждого настроения. */
const REST: Record<Mood, NeckName> = { calm: 'calm', happy: 'happy', sad: 'sad', think: 'think', celebrate: 'happy' };
const AHEAD: Aim = { tilt: 0, yaw: 0, hx: 0, hy: 0 };
const LOOKS: Record<Mood, Look[]> = {
  calm: [
    { to: AHEAD, hold: [1.2, 3], weight: 3 },
    { to: { tilt: 5, yaw: 46, hx: -10, hy: 4 }, hold: [1, 2.6], weight: 4 },
    { to: { tilt: -17, yaw: 14, hx: -14, hy: -8 }, hold: [0.8, 1.8], weight: 2 },
    { to: { tilt: 30, yaw: 22, hx: 20, hy: 22 }, hold: [0.7, 1.6], weight: 2 },
    { to: { tilt: -4, yaw: -34, hx: 14, hy: -4 }, hold: [0.7, 1.5], weight: 1 },
  ],
  happy: [
    { to: AHEAD, hold: [0.9, 2.2], weight: 3 },
    { to: { tilt: 6, yaw: 44, hx: -10, hy: 4 }, hold: [1.1, 2.6], weight: 4 },
    { to: { tilt: -16, yaw: 10, hx: -16, hy: -10 }, hold: [0.8, 1.7], weight: 2 },
    { to: { tilt: 24, yaw: 26, hx: 18, hy: 20 }, hold: [0.8, 1.6], weight: 2 },
    { to: { tilt: -7, yaw: -30, hx: 12, hy: -14 }, hold: [0.6, 1.3], weight: 1 },
  ],
  sad: [
    { to: AHEAD, hold: [2.2, 4.2], weight: 4 },
    { to: { tilt: -26, yaw: 44, hx: -16, hy: -34 }, hold: [1.3, 2.4], weight: 3 },
    { to: { tilt: 14, yaw: 12, hx: 6, hy: 20 }, hold: [1.6, 3], weight: 3 },
  ],
  think: [
    { to: AHEAD, hold: [1.4, 2.8], weight: 3 },
    { to: { tilt: -14, yaw: 30, hx: -18, hy: -8 }, hold: [1.4, 3], weight: 3 },
    { to: { tilt: 12, yaw: 48, hx: 4, hy: 8 }, hold: [1, 2.2], weight: 3 },
    { to: { tilt: 26, yaw: -20, hx: 22, hy: 14 }, hold: [0.9, 1.8], weight: 2 },
  ],
  celebrate: [
    { to: AHEAD, hold: [0.5, 1], weight: 1 },
    { to: { tilt: 2, yaw: 40, hx: -8, hy: 0 }, hold: [0.7, 1.3], weight: 2 },
  ],
};

function choose<T extends { weight: number }>(b: Bird, list: T[], last?: T): T {
  const all = list.filter((x) => x !== last);
  let k = b.rnd() * all.reduce((n, x) => n + x.weight, 0);
  return all.find((x) => (k -= x.weight) <= 0) ?? all[0]!;
}

// ---------- голова ----------
/** Взгляд: быстрый поворот — и голова замирает. Часто птица моргает именно на повороте. */
function* gaze(b: Bird): Act {
  let last: Look | undefined;
  const slow = b.mood === 'sad';
  yield b.between(0.2, 0.9);
  for (;;) {
    const look = choose(b, LOOKS[b.mood], last);
    last = look;
    if (slow) b.go(look.to, b.between(4.5, 6.5), 1);
    else b.go(look.to, b.between(17, 25), 0.82);
    if (b.chance(0.6)) b.blink();
    const hold = b.between(...look.hold);
    yield hold * 0.6;
    // маленький доворот, будто что-то заметил
    if (!slow && b.chance(0.4)) b.go({ tilt: (look.to.tilt ?? 0) + b.between(-7, 7), hy: (look.to.hy ?? 0) + b.between(-5, 5) }, 24, 0.8);
    else if (b.chance(0.35)) b.blink();
    yield hold * 0.4;
  }
}
/** Вернуть голову и шею в обычную позу. */
function home(b: Bird, w = 7): void {
  b.bend(REST[b.mood], w);
  b.go(AHEAD, 9, 0.9);
}

// ---------- тело ----------
/** Переносит вес с ноги на ногу: разгруженная нога чуть сгибается. */
function* shift(b: Bird): Act {
  const right = b.s.bx.to <= 0;
  b.go({ bx: right ? b.between(8, 13) : b.between(-13, -8), br: right ? 0.8 : -1 }, 4.2, 1);
  yield 1.1;
}
/** Поднимает лапу, держит и ставит чуть дальше или обратно — как аист на лугу. */
function* paw(b: Bird): Act {
  const near = b.chance(0.5);
  const [x, l] = near ? (['nx', 'nl'] as const) : (['fx', 'fl'] as const);
  // сначала вес — на другую ногу
  b.go({ bx: near ? -13 : 12, br: near ? -1.2 : 1 }, 6, 1);
  yield 0.42;
  b.go({ [l]: 1 }, 8.5, 0.9);
  yield b.between(0.5, 1.5);
  b.go({ [x]: b.s[x].to ? 0 : b.between(8, 15) }, 9, 1);
  yield 0.16;
  b.go({ [l]: 0 }, 11, 1);
  yield 0.36;
  b.go({ bx: b.between(-4, 4), br: 0 }, 5, 1);
  yield 0.5;
}
function* tail(b: Bird): Act {
  b.tailWag(b.between(0.8, 1.2));
  yield 0.9;
}
/** Поправляет крыло: приподнимает и укладывает обратно. */
function* wingFix(b: Bird): Act {
  b.go({ wing: b.between(6, 9), fluff: 0.35 }, 13, 0.7);
  yield 0.2;
  b.go({ wing: 0, fluff: 0 }, 12, 0.3);
  yield 0.7;
}
/** Стоит на одной ноге. */
function* oneLeg(b: Bird): Act {
  b.go({ bx: 15, br: -0.6 }, 5, 1);
  yield 0.6;
  b.go({ ft: 1 }, 5.5, 1);
  yield b.between(5, 9);
  b.go({ ft: 0 }, 6, 1);
  yield 0.9;
  b.go({ bx: 0, br: 0 }, 4.5, 1);
  yield 0.6;
}

// ---------- большие дела ----------
/** Встряхивает перья: распушился, задрожал от головы до хвоста, пригладился. */
function* ruffle(b: Bird): Act {
  b.go({ fluff: 1, hy: 16, tilt: 12, yaw: 0, by: 9 }, 8, 0.9);
  yield 0.34;
  b.blink();
  for (let i = 0; i <= 8; i++) {
    b.shake = Math.sin(((i + 1) / 10) * Math.PI);
    yield 0.075;
  }
  b.shake = 0;
  b.go({ fluff: 0, by: 0 }, 6, 0.8);
  home(b, 9);
  yield 0.22;
  b.tailWag(1);
  yield 0.8;
}
/** Чистит перья: клюв в пёрышках, мелко перебирает. */
function* preen(b: Bird, where: 'breast' | 'wing'): Act {
  const wing = where === 'wing';
  b.go({ ...AHEAD, yaw: wing ? 180 : 24 }, wing ? 11 : 12, 0.95);
  b.bend(where, 7.5);
  b.go({ fluff: 0.55, br: wing ? -1.5 : 2.4, wing: wing ? -4 : 0 }, 6, 0.9);
  yield 0.75;
  const bouts = b.chance(0.5) ? 3 : 2;
  for (let i = 0; i < bouts; i++) {
    b.nibble = 1;
    yield b.between(0.55, 1);
    b.nibble = 0;
    b.go({ hx: b.between(-16, 14), hy: b.between(-20, 14), tilt: b.between(-9, 9) }, 13, 0.9);
    if (b.chance(0.5)) b.blink();
    yield b.between(0.14, 0.3);
  }
  b.go({ yaw: 0 }, 13, 0.95);
  home(b, 7);
  b.go({ fluff: 0, br: 0, wing: 0 }, 6, 0.7);
  yield 0.8;
  b.blink();
  yield 0.3;
}
/** Клёкот: голова закидывается на спину, клюв часто щёлкает, потом поклон вперёд. Голоса у аиста нет — так он говорит. */
function* clatter(b: Bird, bow = 0.45): Act {
  const eye = b.eye;
  b.go(AHEAD, 14, 0.9);
  b.bend('tall', 10);
  yield 0.2;
  b.eye = 'laugh';
  b.clatter = 1;
  b.bend('back', 6.4, 'back', 0, 0.85);
  b.go({ br: -2.6, tail: 9, fluff: 0.5, wing: -4 }, 5, 0.9);
  yield b.between(1.35, 1.8);
  b.bend(REST[b.mood], 6.2, 'bow', bow, 0.85);
  b.go({ br: 3.4, tail: -4 }, 5.5, 0.9);
  yield 0.85;
  b.clatter = 0;
  b.eye = eye;
  home(b, 6.5);
  b.go({ br: 0, tail: 0, fluff: 0, wing: 0 }, 6, 0.7);
  yield 0.75;
}
/** Поклон с цветком: протягивает василёк и смотрит, взяли ли. */
function* offer(b: Bird): Act {
  b.go({ yaw: 18, tilt: -30, hx: 0, hy: 0 }, 6, 0.95);
  b.bend(REST[b.mood], 5.2, 'bow', 0.52);
  b.go({ br: 5, tail: 5 }, 4.6, 1);
  yield 1.25;
  b.go({ yaw: 40, tilt: -38 }, 20, 0.85);
  b.blink();
  yield 0.7;
  for (const y of [9, 0, 9, 0]) {
    b.go({ hy: y }, 17, 0.8);
    yield 0.16;
  }
  yield 0.35;
  home(b, 5.6);
  b.go({ br: 0, tail: 0 }, 5, 0.9);
  yield 0.9;
}
/** Взмахи: присел, раскрыл крылья, взмахнул n раз; hop — подпрыгивает. */
function* flap(b: Bird, n: number, hop: boolean): Act {
  const eye = b.eye;
  b.go({ ...AHEAD, tilt: 8, hy: 8 }, 14, 0.9);
  b.go({ by: 24, br: 5 }, 13, 0.95);
  yield 0.2;
  b.eye = 'laugh';
  b.go({ spread: 1, flap: 0, tail: 6 }, 12, 0.75);
  b.go({ by: 0, br: -2, tilt: -8, hy: -10 }, 12, 0.8);
  yield 0.3;
  for (let i = 0; i < n; i++) {
    if (hop && i % 2 === 0) {
      b.go({ by: 20 }, 17, 0.9);
      yield 0.12;
      b.jump(b.between(330, 390));
      b.go({ by: 0 }, 12, 0.6);
    }
    b.go({ flap: 1 }, 19, 0.9);
    yield 0.15;
    b.go({ flap: 0 }, 15, 0.85);
    yield 0.21;
  }
  yield 0.24;
  b.go({ spread: 0, flap: 0, tail: 0, br: 0 }, 8.5, 0.95);
  b.go(AHEAD, 10, 0.9);
  yield 0.5;
  b.eye = eye;
  b.go({ wing: 5 }, 14, 0.5);
  yield 0.1;
  b.go({ wing: 0 }, 11, 0.3);
  b.tailWag(1);
  yield 0.6;
}
/** Вздох: набрал воздуха, приподнялся, медленно опустил голову. */
function* sigh(b: Bird): Act {
  b.go({ fluff: 0.9, hy: -16, tilt: -6 }, 3.4, 1);
  yield 1.1;
  b.blink();
  b.go({ fluff: 0, hy: 16, tilt: 6, by: 5 }, 2.6, 1);
  yield 1.7;
  b.go({ hy: 0, tilt: 0, by: 0 }, 3, 1);
  yield 0.8;
}

// ---------- распорядок ----------
interface Deed {
  weight: number;
  act: (b: Bird) => Act;
  /** занимает и голову */
  whole?: boolean;
}
const deed = (weight: number, act: Deed['act'], whole = false): Deed => ({ weight, act, whole });
const DEEDS: Record<Mood, Deed[]> = {
  calm: [
    deed(4, shift), deed(3, paw), deed(2, tail), deed(2, wingFix), deed(2, oneLeg),
    deed(3, (b) => preen(b, 'breast'), true), deed(3, (b) => preen(b, 'wing'), true), deed(2, ruffle, true), deed(2, (b) => clatter(b), true),
  ],
  happy: [
    deed(4, shift), deed(4, paw), deed(2, tail), deed(2, wingFix), deed(3, ruffle, true), deed(3, offer, true), deed(2, (b) => flap(b, 3, false), true),
  ],
  sad: [deed(4, shift), deed(3, sigh, true), deed(2, paw), deed(1, wingFix)],
  think: [deed(3, wingFix), deed(3, tail), deed(2, ruffle, true)],
  celebrate: [deed(3, (b) => flap(b, 4, true), true), deed(3, (b) => clatter(b, 0.6), true), deed(1, tail), deed(1, paw)],
};
/** Пауза между делами, секунды. */
const PAUSE: Record<Mood, [number, number]> = { calm: [1.2, 3.2], happy: [1, 2.8], sad: [1.6, 3.6], think: [2, 4.5], celebrate: [0.35, 0.9] };

function* day(b: Bird, first?: Deed): Act {
  let next = first;
  let last: Deed | undefined;
  yield first ? 0.35 : b.between(0.6, 1.6);
  for (;;) {
    const d = next ?? choose(b, DEEDS[b.mood], last);
    next = undefined;
    last = d;
    if (d.whole) {
      b.alone(d.act(b));
      yield 0.01;
    } else yield* d.act(b);
    yield b.between(...PAUSE[b.mood]);
  }
}
/** Думает: стоит на одной ноге и слегка балансирует. */
function* balance(b: Bird): Act {
  for (;;) {
    b.go({ bx: b.between(11, 18), br: b.between(-1.6, 0.8) }, 3, 1);
    b.go({ ft: b.between(0.9, 1) }, 6, 1);
    yield b.between(1.4, 2.8);
  }
}

/** Бусел с нужным настроением, уже в своей позе. */
export function bird(mood: Mood, rnd?: () => number): Bird {
  const b = new Bird(mood, rnd);
  b.flower = mood === 'happy';
  b.eye = mood === 'calm' ? 'open' : mood === 'think' ? 'up' : mood === 'sad' ? 'sad' : 'happy';
  b.bend(REST[mood]);
  if (mood === 'think') b.go({ bx: 15, br: -0.5, ft: 1 });
  b.settle();
  return b;
}
/** Неподвижная птица: для устройств без анимаций. */
export function stillBird(mood: Mood): Bird {
  const b = bird(mood, () => 0.5);
  if (mood === 'celebrate') {
    b.eye = 'laugh';
    b.go({ spread: 1, tilt: -30, hy: 24, hx: 4 });
    b.settle();
  }
  return b;
}
export function wake(b: Bird): void {
  const first = b.mood === 'celebrate' ? DEEDS.celebrate[0] : undefined;
  b.run(gaze(b), day(b, first), ...(b.mood === 'think' ? [balance(b)] : []));
}
/** Нажали на птицу: отзывается сразу, если не занята. */
export function poke(b: Bird): void {
  if (b.busy) return;
  b.alone(b.mood === 'sad' ? sigh(b) : b.mood === 'think' ? ruffle(b) : b.flower || b.chance(0.4) ? flap(b, 3, true) : clatter(b));
}
export { NECKS };
/** Отдельные дела по имени — для проверок и просмотра. */
export const DO = { ruffle, offer, sigh, paw, oneLeg, wingFix, shift, tail, breast: (b: Bird) => preen(b, 'breast'), wing: (b: Bird) => preen(b, 'wing'), clatter: (b: Bird) => clatter(b), flap: (b: Bird) => flap(b, 3, false), hop: (b: Bird) => flap(b, 4, true) };
