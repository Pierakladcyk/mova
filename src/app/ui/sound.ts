/**
 * Звуки ответа — синтез Web Audio, без звуковых файлов (работает офлайн, ничего не скачивается).
 * Тембр — мягкая «маримба / колокольчик»: основной тон и несколько быстро затухающих обертонов,
 * плавная атака, приглушённые верхи и лёгкое «пространство» (две короткие задержки с обратной связью).
 * Плюс вибрация при ошибке.
 */
export type SoundKind = 'ok' | 'bad' | 'done' | 'combo' | 'award';

/** Громкость из настроек: тихо, обычно, громко. */
const LEVEL = { 1: 0.2, 2: 0.5, 3: 1 } as const;
let level = LEVEL[2] as number;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;

export function setVolume(v: 1 | 2 | 3): void {
  level = LEVEL[v];
  if (out) out.gain.value = level;
}

/** Общий выход: громкость → мягкий компрессор → динамики; параллельно — лёгкое эхо. */
function audio(): { ac: AudioContext; bus: GainNode } {
  ctx ??= new AudioContext();
  if (!out) {
    const ac = ctx;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    out = ac.createGain();
    out.gain.value = level;
    out.connect(comp);
    // «пространство»: две задержки, обратная связь через фильтр — без металлического призвука
    const d1 = ac.createDelay(0.5);
    const d2 = ac.createDelay(0.5);
    d1.delayTime.value = 0.083;
    d2.delayTime.value = 0.131;
    const damp = ac.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    const feedback = ac.createGain();
    feedback.gain.value = 0.3;
    const wet = ac.createGain();
    wet.gain.value = 0.18;
    out.connect(d1);
    out.connect(d2);
    d1.connect(damp);
    d2.connect(damp);
    damp.connect(feedback);
    feedback.connect(d1);
    feedback.connect(d2);
    damp.connect(wet);
    wet.connect(comp);
    comp.connect(ac.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ac: ctx, bus: out };
}

/** Обертоны: [множитель частоты, громкость, длительность затухания в долях ноты]. */
type Partials = Array<[number, number, number]>;
/** Тёплая «маримба»: октава и дуодецима быстро гаснут, остаётся мягкий основной тон. */
const MARIMBA: Partials = [
  [1, 1, 1],
  [2, 0.22, 0.42],
  [3, 0.07, 0.22],
  [4.02, 0.03, 0.12],
];
/** «Дерево»: глухой короткий звук для ошибки — без резких верхов. */
const WOOD: Partials = [
  [1, 1, 1],
  [2.76, 0.12, 0.3],
  [5.4, 0.03, 0.12],
];
/** «Колокольчик» для итогов: чуть ярче и дольше звенит. */
const BELL: Partials = [
  [1, 1, 1],
  [2, 0.3, 0.6],
  [3.01, 0.12, 0.35],
  [4.2, 0.05, 0.2],
];

function note(freq: number, at: number, dur: number, vol: number, partials: Partials, bright = 5): void {
  const { ac, bus } = audio();
  const filt = ac.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = Math.min(9000, freq * bright);
  filt.Q.value = 0.4;
  const g = ac.createGain();
  g.gain.value = vol;
  filt.connect(g).connect(bus);
  for (const [ratio, amp, part] of partials) {
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * ratio;
    const pg = ac.createGain();
    const end = at + dur * part;
    pg.gain.setValueAtTime(0.0001, at);
    pg.gain.exponentialRampToValueAtTime(amp, at + 0.008);
    pg.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(pg).connect(filt);
    o.start(at);
    o.stop(end + 0.05);
  }
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * ok — «дзинь-дзинь» вверх (соль — до); combo — то же с третьей нотой (серия правильных ответов);
 * bad — мягкое «у-у» вниз, тихо и низко; done — восходящее арпеджио до-мажора и аккорд;
 * award — короткий перезвон для наград: тихо, чтобы не спорить со звуком итогов.
 */
export function playSound(kind: SoundKind): void {
  try {
    const { ac } = audio();
    const t = ac.currentTime + 0.01;
    if (kind === 'ok' || kind === 'combo') {
      note(hz(79), t, 0.5, 0.22, MARIMBA); // G5
      note(hz(84), t + 0.085, 0.75, 0.24, MARIMBA); // C6
      if (kind === 'combo') note(hz(88), t + 0.17, 0.9, 0.16, BELL, 4); // E6
    } else if (kind === 'bad') {
      note(hz(64), t, 0.34, 0.2, WOOD, 3); // E4
      note(hz(60), t + 0.12, 0.5, 0.2, WOOD, 3); // C4
    } else if (kind === 'award') {
      [79, 83, 86, 91].forEach((m, i) => note(hz(m), t + i * 0.07, 0.8, 0.12, BELL, 3)); // G5 B5 D6 G6
    } else {
      [72, 76, 79, 84].forEach((m, i) => note(hz(m), t + i * 0.1, 0.9, 0.2, BELL, 4)); // C5 E5 G5 C6
      [60, 64, 67].forEach((m) => note(hz(m), t + 0.42, 1.6, 0.1, MARIMBA, 3)); // мягкий аккорд снизу
    }
  } catch {
    // звук недоступен — ничего страшного
  }
}

export function vibrate(): void {
  try {
    // браузер разрешает вибрацию только после касания страницы — иначе пишет ошибку в консоль
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return;
    navigator.vibrate?.(120);
  } catch {
    // нет вибрации
  }
}
