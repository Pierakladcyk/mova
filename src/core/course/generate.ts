/**
 * Задания: их типы и основные виды (слово, вставка, форма, перенос, разбор, упражнения по правилам).
 * Дополнительные виды — practice.ts, составление занятий (урок, повторение, контрольная) — compose.ts.
 * Всё детерминировано от seed — одинаковый seed даёт то же задание.
 * Упражнения по правилам строятся самим правилом (статус generated_by_rule), их ответ однозначен.
 */
import type { Bi, Bt, CourseWord, GapItem, SplitItem, FormItem, ParseItem, ParseAsk, ReadingText, SentencePart, SortItem, TableItem, DrillKind } from './types.ts';
import { isVowel } from '../text/normalize.ts';
import { parseMarked } from './marked.ts';

export interface ChoiceOption {
  be?: Bt;
  ru?: string;
  /** Для упражнений: ключ строки интерфейса и параметры. */
  key?: string;
  params?: Record<string, string>;
  /** Для упражнений: буква или число. */
  text?: string;
  /** Показывать ударение всегда (омограф). */
  stress?: boolean;
  /** Текст на языке задания (название правила, ответ на вопрос). */
  bi?: Bi;
  /** Выделенное место в be. */
  mark?: [number, number];
}

/** Дополнительные виды с выбором ответа — тот же экран, что у упражнений по правилам. */
export type PickKind = 'why' | 'example' | 'quiz' | 'spell' | 'sound' | 'odd' | 'emoji' | 'cloze' | 'digits' | 'sign' | 'replace' | 'read';

/** Где нажимаем: на букву слова (склады, часткі, галосны перад націскам) или на слово предложения (коскі, памылкі). */
export type TapsMode = 'syll' | 'parts' | 'prefix' | 'compound' | 'pretonic' | 'comma' | 'proof';

/** Плитка: беларусское слово (с ударением) или русское. */
export interface Tile {
  be?: Bt;
  ru?: string;
}

interface Base {
  id: string;
  /** Карточка интервальных повторений, которую тренирует задание. */
  card?: string;
  rule?: string;
}

export type Task =
  | (Base & { kind: 'intro'; word: CourseWord })
  /** Текст для чтения: без оценки, как знакомство со словом. */
  | (Base & { kind: 'read'; text: ReadingText })
  | (Base & { kind: 'choice'; mode: 'be-ru' | 'ru-be'; word: CourseWord; options: ChoiceOption[]; answer: number })
  | (Base & { kind: 'input'; word: CourseWord; accepted: string[] })
  | (Base & { kind: 'pairs'; words: CourseWord[] })
  | (Base & { kind: 'build'; word: CourseWord; tiles: Bt[]; answer: string[] })
  | (Base & { kind: 'gap'; gap: GapItem; options: string[]; answer: number })
  | (Base & { kind: 'stress'; word: CourseWord; answer: number })
  | (Base & {
      kind: 'drill';
      drill: DrillKind | 'split' | 'form' | 'parse' | PickKind;
      /** Ключ строки интерфейса; у вопросов из данных вместо неё — q. */
      prompt: string;
      q?: Bi;
      /** Вопрос по тексту: сам текст можно открыть ещё раз. */
      passage?: ReadingText;
      params?: Record<string, string>;
      /** Крупная строка на языке задания: название правила, название знака. */
      title?: Bi;
      /** Картинка (эмодзи) или число. */
      sign?: string;
      /** Без перевода задание неоднозначно — показываем его всегда. */
      showRu?: boolean;
      /** Пояснение к ответу: «астатнія — ежа». */
      note?: Bi;
      target?: Bt;
      /** Выделенные символы в target.t: [начало, конец). */
      mark?: [number, number];
      options: ChoiceOption[];
      answer: number;
      /** Правильный ответ для разбора (с ударением), если он отличается от варианта. */
      expected?: Bt;
      /** Перевод слова (по настройке перевода). */
      ru?: string;
      /** Пропуск в target: [начало, конец) — туда подставляется выбранный вариант. */
      gap?: [number, number];
      /** Подсказка под заданием (исходное слово). */
      hint?: Bt;
      /** Показывать ударение в задании всегда (омограф: вада́ — ва́да). */
      forceStress?: boolean;
    })
  /** Нажимаем на буквы или слова. answer — номера клеток; для «склады» и «часткі» — буквы, с которых начинается новая часть. */
  | (Base & { kind: 'taps'; mode: TapsMode; cells: Bt[]; can: boolean[]; answer: number[]; /** Правило для каждой клетки answer («знайдзі ўсе памылкі»). */ rules?: string[]; expected: Bt; ru?: string; n?: number })
  /** Собрать по порядку: перевод предложения, сказ по схеме, слово из частей. */
  | (Base & { kind: 'order'; mode: 'be' | 'ru' | 'scheme' | 'parts'; source: Tile; tiles: Tile[]; answer: string[]; expected: Tile; slots?: SentencePart[] })
  | (Base & { kind: 'sort'; item: SortItem; show: number[] })
  | (Base & { kind: 'match'; prompt?: string; q?: Bi; pairs: Array<[Bt, Bt]> })
  | (Base & { kind: 'table'; item: TableItem; blanks: number[]; tiles: Bt[] })
  /** Вписать форму или слово. */
  | (Base & { kind: 'type'; mode: 'form' | 'derive'; prompt: string; q?: Bi; target: Bt; gap?: [number, number]; hint?: Bt; model?: [Bt, Bt]; accepted: string[]; expected: Bt; ru?: string })
  /** Найти слово с ошибкой и исправить его. */
  | (Base & { kind: 'fix'; cells: Bt[]; wrong: number; accepted: string[]; expected: Bt; ru?: string });

/** Знакомство со словом и текст для чтения — без ответа и оценки. */
export const isGraded = (t: Task): boolean => t.kind !== 'intro' && t.kind !== 'read';

export const MAX_GRADED = 22;
/** Сколько мест в уроке минимум отдаётся упражнениям по правилам и повторению старого. */
export const MIN_EXTRAS = 7;

// ---------- случайность ----------
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(arr: T[], r: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
export const pick = <T>(arr: readonly T[], r: () => number): T => arr[Math.floor(r() * arr.length)]!;

// ---------- вспомогательное ----------
export const wordCard = (w: CourseWord) => `w:${w.id}`;
export const gapCard = (g: GapItem) => `o:${g.id}`;
export const isPhrase = (w: CourseWord) => w.be.t.includes(' ');
export const vowelCount = (s: string) => [...s].filter(isVowel).length;

/** Разбивает фразу на слова, сохраняя ударения. */
export function splitBt(b: Bt): Bt[] {
  const out: Bt[] = [];
  for (const m of b.t.matchAll(/[^\s]+/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    out.push({ t: m[0], s: b.s.filter((i) => i >= start && i < end).map((i) => i - start) });
  }
  return out;
}

/** Общий перевод (ха́та и дом — оба «дом») или проверенный синоним: такие слова не бывают неверными вариантами друг для друга. */
export const sameMeaning = (a: CourseWord, b: CourseWord): boolean => a.ru.some((t) => b.ru.includes(t)) || !!a.syn?.includes(b.be.t) || !!b.syn?.includes(a.be.t);

function distractors(target: CourseWord, pool: CourseWord[], n: number, r: () => number, key: (w: CourseWord) => string): CourseWord[] {
  const seen = new Set([key(target), ...target.alt]);
  pool = pool.filter((w) => !sameMeaning(w, target));
  const same = shuffle(pool.filter((w) => w.lesson === target.lesson && w.id !== target.id), r);
  const other = shuffle(pool.filter((w) => w.lesson !== target.lesson && w.id !== target.id), r);
  const out: CourseWord[] = [];
  for (const w of [...same, ...other]) {
    const k = key(w);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
    if (out.length === n) break;
  }
  return out;
}

export function choiceTask(w: CourseWord, mode: 'be-ru' | 'ru-be', pool: CourseWord[], r: () => number, id: string): Task {
  const key = mode === 'be-ru' ? (x: CourseWord) => x.ru[0]! : (x: CourseWord) => x.id;
  const opts = shuffle([w, ...distractors(w, pool, 3, r, key)], r);
  return {
    kind: 'choice',
    id,
    mode,
    word: w,
    card: wordCard(w),
    options: opts.map((o) => (mode === 'be-ru' ? { ru: o.ru[0]! } : { be: o.be, ...(o.homograph ? { stress: true } : {}) })),
    answer: opts.indexOf(w),
  };
}

export function inputTask(w: CourseWord, id: string): Task {
  // синонимы с тем же переводом тоже верны: «дом» на подсказку «дом» (основное слово — ха́та)
  return { kind: 'input', id, word: w, card: wordCard(w), accepted: [w.be.t, ...w.alt, ...(w.syn ?? [])] };
}

/** «Двойники» по § 94: во фразе с «ня» среди плиток будет и «не» (и наоборот), с «бяз» — «без». */
const TWINS: Record<string, string> = { не: 'ня', ня: 'не', без: 'бяз', бяз: 'без' };

export function buildTask(w: CourseWord, pool: CourseWord[], r: () => number, id: string): Task {
  const own = splitBt(w.be);
  const ownSet = new Set(own.map((b) => b.t.toLowerCase()));
  // «двойники»: не/ня, без/бяз (§ 94) и у/ў в начале слова (§ 101): «яна ўстае» — среди плиток и «устае»
  const neTwins = own.flatMap((b) => (TWINS[b.t.toLowerCase()] ? [{ t: TWINS[b.t.toLowerCase()]!, s: [] as number[] }] : []));
  const uTwins = own.flatMap((b) => (/^[уў]./i.test(b.t) ? [{ t: (b.t[0]!.toLowerCase() === 'у' ? 'ў' : 'у') + b.t.slice(1), s: b.s }] : []));
  const twins = [...neTwins, ...uTwins];
  const twinRule = neTwins.length ? 'ORTH-09' : uTwins.length ? 'ORTH-27' : undefined;
  // лишние плитки — сначала «двойники», потом слова того же урока, потом остальные
  const tokens = (ws: CourseWord[]) => shuffle(ws.filter((p) => p.id !== w.id).flatMap((p) => splitBt(p.be)), r);
  const extra = [...twins, ...tokens(pool.filter((p) => p.lesson === w.lesson)), ...tokens(pool.filter((p) => p.lesson !== w.lesson))].filter((b) => {
    const k = b.t.toLowerCase();
    if (ownSet.has(k)) return false;
    ownSet.add(k);
    return true;
  });
  return {
    kind: 'build',
    id,
    word: w,
    card: wordCard(w),
    tiles: shuffle([...own, ...extra.slice(0, 2)], r),
    answer: own.map((b) => b.t),
    // ошибка в такой фразе — это ошибка по § 94 или § 101: в разборе будет ссылка на правило
    ...(twinRule ? { rule: twinRule } : {}),
  };
}

export type BuildVerdict = 'exact' | 'order' | 'synonym' | 'wrong';
/**
 * Фраза, собранная из плиток. «Дзень добры» и «ёсць у мяне» — та же фраза в другом порядке, «кропка з коскай» — то же
 * другими словами: проверенные варианты записаны в data/curated/course-synonyms.json. Остальное неверно: «дзень
 * нараджэння» и «калі ласка» переставить нельзя.
 */
export function checkBuild(got: readonly string[], w: CourseWord): BuildVerdict {
  const typed = got.join(' ').toLowerCase();
  if (typed === w.be.t.toLowerCase()) return 'exact';
  if (![...w.alt, ...(w.syn ?? [])].some((s) => s.toLowerCase() === typed)) return 'wrong';
  // «я ўстаю» — «устаю я»: слова те же, а ў в начале пишется как у
  const bag = (s: string) => s.toLowerCase().split(' ').map((x) => x.replace(/^ў/, 'у')).sort().join(' ');
  return bag(typed) === bag(w.be.t) ? 'order' : 'synonym';
}

/**
 * Вставка «разам, асобна ці праз злучок» (§ 102, 103): варианты — только '' (разам), ' ' (асобна), '-' (праз злучок).
 * Ученик выбирает написание целиком: «уперад» или «у перад».
 */
export const SPACING_OPTIONS: readonly string[] = ['', ' ', '-'];
export const isSpacingGap = (options: readonly string[]): boolean => options.length > 1 && options.every((o) => SPACING_OPTIONS.includes(o));
export const LETTER = /[\p{L}’]/u;
/** Слова вокруг пропуска: [начало первого, конец последнего) в text. */
export function spacingSpan(text: string, at: readonly [number, number]): [number, number] {
  let s = at[0];
  while (s > 0 && LETTER.test(text[s - 1]!)) s--;
  let e = at[1];
  while (e < text.length && LETTER.test(text[e]!)) e++;
  return [s, e];
}
/** Как выглядит написание с вариантом o: «уперад», «у перад», «у-перад». */
export function spacingVariant(text: string, at: readonly [number, number], o: string): string {
  const [s, e] = spacingSpan(text, at);
  return text.slice(s, at[0]) + o + text.slice(at[1], e);
}
/** То же с ударениями: индексы ударений из текста сдвигаются вслед за вариантом («упе́рад» — «у пе́рад»). */
export function spacingVariantBt(text: Bt, at: readonly [number, number], o: string): Bt {
  const [s, e] = spacingSpan(text.t, at);
  const delta = o.length - (at[1] - at[0]);
  return { t: spacingVariant(text.t, at, o), s: text.s.filter((i) => i >= s && i < e).map((i) => (i >= at[1] ? i + delta : i) - s) };
}

/**
 * Вставка знака препинания (§ 110): варианты — знаки и '' (без знака). Ученик выбирает знак для места
 * в предложении; перевод показывается только после ответа (в русском переводе тот же знак — подсказка).
 */
export const PUNCT_OPTIONS: readonly string[] = ['', ',', '.', ';', ':', '—', '?', '!'];
export const isPunctGap = (options: readonly string[]): boolean =>
  options.length > 1 && options.some((o) => o !== '') && options.every((o) => PUNCT_OPTIONS.includes(o));

export function gapTask(g: GapItem, r: () => number, id: string): Task {
  const order = shuffle(g.options.map((_, i) => i), r);
  return { kind: 'gap', id, gap: g, card: gapCard(g), rule: g.rule, options: order.map((i) => g.options[i]!), answer: order.indexOf(g.answer) };
}

/** Карточка правила: теория, таблицы, образование слов. */
export const ruleCard = (rule: string) => `r:${rule}`;
export const splitCard = (s: SplitItem) => `o:${s.id}`;

/** Перенос: выбрать правильное деление слова. */
export function splitTask(s: SplitItem, r: () => number, id: string): Task {
  const order = shuffle(s.options.map((_, i) => i), r);
  return {
    kind: 'drill',
    drill: 'split',
    id,
    card: splitCard(s),
    rule: s.rule,
    prompt: 'task.split',
    target: s.word,
    options: order.map((i) => ({ text: s.options[i]! })),
    answer: order.indexOf(s.answer),
  };
}

export const formCard = (f: FormItem) => `o:${f.id}`;

/**
 * «Выбери форму»: стол → сталы́. Варианты без ударения (иначе правильный выдаёт себя знаком),
 * правильная форма с ударением показывается в разборе.
 */
export function formTask(f: FormItem, r: () => number, id: string): Task {
  const order = shuffle(f.options.map((_, i) => i), r);
  const inCtx = f.ctx && f.at;
  return {
    kind: 'drill',
    drill: 'form',
    id,
    card: formCard(f),
    rule: f.rule,
    // в предложении: «Выберы патрэбную форму» + пропуск и подсказка; без него — «Як будзе ў множным ліку?»
    prompt: inCtx ? 'form.ctx' : `form.${f.tag}`,
    target: inCtx ? f.ctx! : f.base,
    ...(inCtx ? { gap: f.at!, hint: f.base } : {}),
    options: order.map((i) => ({ text: f.options[i]! })),
    answer: order.indexOf(f.answer),
    expected: inCtx ? f.ctx! : f.form,
    ...(f.stressBase ? { forceStress: true } : {}),
    ...(f.ru ? { ru: f.ru } : {}),
    ...(f.needRu ? { showRu: true } : {}),
  };
}

/** Часціны сказа — в порядке учебника (§ 105–106): асноўныя, потым даданыя. */
export const PART_ORDER: readonly SentencePart[] = ['subj', 'pred', 'attr', 'obj', 'adv'];
/** Варианты ответа для каждого вопроса разбора — всегда в одном порядке (§ 105–107). */
export const PARSE_CHOICES: Record<ParseAsk, readonly string[]> = {
  part: PART_ORDER,
  size: ['short', 'ext'],
  subject: ['has', 'implied', 'none'],
};
export const parseCard = (p: ParseItem) => `o:${p.id}`;

/** Разбор предложения: выделенные слова (или весь сказ) и вопрос; варианты не перемешиваются. */
export function parseTask(p: ParseItem, id: string): Task {
  return {
    kind: 'drill',
    drill: 'parse',
    id,
    card: parseCard(p),
    rule: p.rule,
    prompt: `drill.${p.ask}`,
    target: p.text,
    ...(p.at ? { mark: p.at } : {}),
    options: p.choices.map((c) => ({ key: `drill.${p.ask}.${c}` })),
    answer: p.choices.indexOf(p.answer),
    ...(p.ru ? { ru: p.ru } : {}),
  };
}

/** Задание «где ударение» — только для одиночных слов без омографов и без «ё». */
export function canStress(w: CourseWord): boolean {
  return !isPhrase(w) && (!w.stressAmb || w.homograph) && !w.stressManual && w.be.s.length === 1 && vowelCount(w.be.t) >= 2 && !/ё/i.test(w.be.t);
}

// ---------- упражнения по правилам ----------
const VOWELS = ['а', 'о', 'у', 'э', 'ы', 'і'];
const CONSONANTS = ['б', 'в', 'г', 'д', 'ж', 'з', 'к', 'л', 'м', 'н', 'п', 'р', 'с', 'т', 'ф', 'х', 'ц', 'ч', 'ш'];
const NOT_BE = ['и', 'щ', 'ъ'];
const BE_ONLY = ['ў', 'і', 'ґ', 'э', 'ы', 'ё', 'й', 'ь'];
const JOT_VOWEL: Record<string, string> = { я: 'а', е: 'э', ё: 'о', ю: 'у' };
/**
 * Сколько звуков у я, е, ё, ю на месте i: два — в начале слова, после гласной, ў, й, ь, апострофа и дефиса
 * (я́ма, твая́, здаро́ўе, сям’я́); после согласной — мягкость и один гласный (лён).
 */
export function hasJot(t: string, i: number): boolean {
  const prev = i > 0 ? t[i - 1]!.toLowerCase() : '';
  return prev === '' || isVowel(prev) || 'ўйь’- '.includes(prev);
}
/** «дз», «дж» на стыке приставки и корня — два звука (ад-зна́ка). Слова проверяет сборка курса; второе — перевод. */
export const DIGRAPH_TWO: ReadonlyArray<readonly [string, string]> = [
  ['адзна+ка', 'отметка'],
  ['адзна+чыць', 'отметить'],
  ['падзе+мны', 'подземный'],
  ['надзвыча+йны', 'чрезвычайный'],
  ['аджы+ць', 'ожить'],
];

// ---------- согласные: твёрдые и мягкие, группы (§ 3, 5, 6) ----------
const CONS_ALL = 'бвгґджзклмнпрстфхцчш';
const SOFT_NEXT = 'яеёюіь';
const HARD_NEXT = 'аоуыэ’';
const ALWAYS_HARD = 'ржчш';

/**
 * Согласные, твёрдость или мягкость которых однозначно видна из написания: перед гласной, «ь»,
 * апострофом или в конце слова. Перед другим согласным не спрашиваем (там бывает смягчение
 * без знака), «дз» и «дж» тоже (это может быть один звук или стык приставки).
 */
export function consonantSites(t: string): Array<{ i: number; ch: string; soft: boolean }> {
  const low = t.toLowerCase();
  const out: Array<{ i: number; ch: string; soft: boolean }> = [];
  for (let i = 0; i < low.length; i++) {
    const ch = low[i]!;
    if (!CONS_ALL.includes(ch)) continue;
    if (ch === 'д' && (low[i + 1] === 'з' || low[i + 1] === 'ж')) continue;
    if ((ch === 'з' || ch === 'ж') && low[i - 1] === 'д') continue;
    const next = low[i + 1] ?? '';
    const soft = next === '' || /[\s,.!?—-]/.test(next) ? false : SOFT_NEXT.includes(next) ? true : HARD_NEXT.includes(next) ? false : null;
    if (soft !== null) out.push({ i, ch, soft });
  }
  return out;
}

/** § 5: сычачыя (сёння — сьвісьцячыя), шыпячыя, плаўныя, насавыя. */
export const MANNER: Record<string, 'sib' | 'hush' | 'liquid' | 'nasal'> = { з: 'sib', с: 'sib', ц: 'sib', ж: 'hush', ш: 'hush', ч: 'hush', р: 'liquid', л: 'liquid', н: 'nasal', м: 'nasal' };
/** § 6: губныя, язычныя, гартанныя («т — язычны» — пример в задачке того же параграфа). */
export const PLACE: Record<string, 'lab' | 'ling' | 'gutt'> = {
  б: 'lab', в: 'lab', м: 'lab', п: 'lab', ф: 'lab',
  д: 'ling', т: 'ling', ж: 'ling', ч: 'ling', ш: 'ling', з: 'ling', с: 'ling', ц: 'ling', р: 'ling', л: 'ling', н: 'ling',
  г: 'gutt', ґ: 'gutt', к: 'gutt', х: 'gutt',
};
/** Отдельные буквы-согласные слова, кроме частей «дз» и «дж». */
function letterSites(t: string, map: Record<string, string>): Array<{ i: number; ch: string }> {
  const low = t.toLowerCase();
  const out: Array<{ i: number; ch: string }> = [];
  for (let i = 0; i < low.length; i++) {
    const ch = low[i]!;
    if (!map[ch]) continue;
    if (ch === 'д' && (low[i + 1] === 'з' || low[i + 1] === 'ж')) continue;
    if ((ch === 'з' || ch === 'ж') && low[i - 1] === 'д') continue;
    out.push({ i, ch });
  }
  return out;
}

/** § 54: асоба займеньня — першая (я, мы), другая (ты, вы), трэцяя (ён, яна, яно, яны). */
export const PERSON: Record<string, 1 | 2 | 3> = { я: 1, мы: 1, ты: 2, вы: 2, ён: 3, яна: 3, яно: 3, яны: 3 };
/** § 4: звонкія і глухія (р, л, м, н — звонкія без пары; в, ф у табліцы няма — не пытаем). */
const VOICED = 'бдґгзжрлмн';
const VOICELESS = 'пткхсшцч';
/** Согласные перед гласной: тут они звучат так, как пишутся (без оглушения и озвончения). */
export function voicingSites(t: string): Array<{ i: number; ch: string; voiced: boolean }> {
  const low = t.toLowerCase();
  const out: Array<{ i: number; ch: string; voiced: boolean }> = [];
  for (let i = 0; i < low.length; i++) {
    const ch = low[i]!;
    if (!VOICED.includes(ch) && !VOICELESS.includes(ch)) continue;
    if (ch === 'д' && (low[i + 1] === 'з' || low[i + 1] === 'ж')) continue;
    if ((ch === 'з' || ch === 'ж') && low[i - 1] === 'д') continue;
    const next = low[i + 1];
    if (!next || !'аоуыэяеёюі'.includes(next)) continue;
    out.push({ i, ch, voiced: VOICED.includes(ch) });
  }
  return out;
}
/** § 82: разрады прыслоўяў — у парадку падручніка (месца, часу, прычыны, спосабу дзеяння). */
export const ADVQ_ORDER = ['place', 'time', 'cause', 'manner'] as const;
export const POS_ORDER = ['noun', 'adj', 'num', 'pron', 'verb', 'adv', 'prep', 'conj', 'intj'] as const;
/** § 17: пытаньні склонаў (клічны — без пытаньня, «пры кліканьні»). */
export const CASE_QUESTIONS: Array<[string, string]> = [
  ['N', 'хто? што?'],
  ['G', 'каго+? чаго+?'],
  ['D', 'каму+? чаму+?'],
  ['A', 'каго+? што?'],
  ['I', 'кім? чым?'],
  ['L', 'пры кім? пры чым?'],
];

function numberOptions(n: number): ChoiceOption[] {
  const set = new Set<number>([n]);
  for (const d of [-1, 1, 2, -2]) if (set.size < 3 && n + d >= 1) set.add(n + d);
  return [...set].sort((a, b) => a - b).map((x) => ({ text: String(x) }));
}

function drillOnce(kind: DrillKind, words: CourseWord[], r: () => number, id: string): Task | null {
  const single = words.filter((w) => !isPhrase(w));
  if (kind === 'vowel') {
    const v = pick(VOWELS, r);
    const opts = shuffle([v, ...shuffle(CONSONANTS, r).slice(0, 3)], r);
    return { kind: 'drill', drill: kind, id, rule: 'PHON-04', prompt: 'drill.vowel', options: opts.map((t) => ({ text: t })), answer: opts.indexOf(v) };
  } else if (kind === 'alphabet') {
    const x = pick(NOT_BE, r);
    const opts = shuffle([x, ...shuffle(BE_ONLY, r).slice(0, 3)], r);
    return { kind: 'drill', drill: kind, id, rule: 'GRAPH-01', prompt: 'drill.alphabet', options: opts.map((t) => ({ text: t })), answer: opts.indexOf(x) };
  } else if (kind === 'syllables') {
    const w = pick(single.length ? single : words, r);
    const n = vowelCount(w.be.t);
    const opts = numberOptions(n);
    return { kind: 'drill', drill: kind, id, rule: 'PHON-05', prompt: 'drill.syllables', target: w.be, options: opts, answer: opts.findIndex((o) => o.text === String(n)) };
  } else if (kind === 'semivowel') {
    const cands = single.filter((w) => (w.be.t.match(/[ўй]/g) ?? []).length === 1);
    if (!cands.length) return null;
    const w = pick(cands, r);
    const sv = w.be.t.match(/[ўй]/)![0];
    const others = shuffle([...new Set([...w.be.t.toLowerCase()].filter((c) => c !== sv && /[\p{L}]/u.test(c)))], r).slice(0, 2);
    const opts = shuffle([sv, ...others], r);
    return { kind: 'drill', drill: kind, id, rule: 'PHON-07', prompt: 'drill.semivowel', target: w.be, options: opts.map((t) => ({ text: t })), answer: opts.indexOf(sv) };
  } else if (kind === 'jot') {
    const sites: Array<{ w: CourseWord; i: number }> = [];
    for (const w of single) [...w.be.t].forEach((c, i) => JOT_VOWEL[c.toLowerCase()] && sites.push({ w, i }));
    if (!sites.length) return null;
    const { w, i } = pick(sites, r);
    const ch = w.be.t[i]!.toLowerCase();
    const prev = i > 0 ? w.be.t[i - 1]!.toLowerCase() : '';
    const jot = hasJot(w.be.t, i);
    const rule = !jot ? 'GRAPH-02' : prev === 'ь' ? 'GRAPH-05' : prev === '’' ? 'GRAPH-06' : 'GRAPH-03';
    const v = JOT_VOWEL[ch]!;
    const opts: ChoiceOption[] = [
      { key: 'drill.jot.soft', params: { v } },
      { key: 'drill.jot.two', params: { v } },
    ];
    return { kind: 'drill', drill: kind, id, rule, prompt: 'drill.jot', target: w.be, mark: [i, i + 1], options: opts, answer: jot ? 1 : 0 };
  } else if (kind === 'digraph') {
    const cands = single.filter((w) => w.digraph);
    if (!cands.length) return null;
    const opts: ChoiceOption[] = [{ key: 'drill.digraph.one' }, { key: 'drill.digraph.two' }];
    // каждое третье — слово, где «д» относится к приставке: иначе верным всегда был бы один и тот же ответ
    const two = r() < 1 / 3;
    const [src, ru] = pick(DIGRAPH_TWO, r);
    const be = two ? parseMarked(src, 'be').bt : pick(cands, r).be;
    const i = be.t.search(/д[зж]/i);
    // состав слова (ад-зна́ка) — подсказка: в первом разделе о приставках ещё не говорили
    const hint: Bt = { t: `${be.t.slice(0, i + 1)}-${be.t.slice(i + 1)}`, s: be.s.map((x) => (x > i ? x + 1 : x)) };
    return { kind: 'drill', drill: kind, id, rule: 'GRAPH-07', prompt: 'drill.digraph', target: be, mark: [i, i + 2], options: opts, answer: two ? 1 : 0, ...(two ? { hint, ru } : {}) };
  } else if (kind === 'hardsoft') {
    const sites = single.flatMap((w) => consonantSites(w.be.t).map((s) => ({ w, ...s })));
    if (!sites.length) return null;
    // в уроке про р, ж, ч, ш — чаще именно они
    const hardOnes = sites.filter((s) => ALWAYS_HARD.includes(s.ch));
    const s = hardOnes.length && r() < 0.4 ? pick(hardOnes, r) : pick(sites, r);
    const rule = ALWAYS_HARD.includes(s.ch) ? 'PHON-10' : s.ch === 'ц' && s.soft ? 'PHON-11' : 'PHON-09';
    const opts: ChoiceOption[] = [{ key: 'drill.hard' }, { key: 'drill.soft' }];
    return { kind: 'drill', drill: kind, id, rule, prompt: 'drill.hardsoft', target: s.w.be, mark: [s.i, s.i + 1], options: opts, answer: s.soft ? 1 : 0 };
  } else if (kind === 'manner' || kind === 'place') {
    const map: Record<string, string> = kind === 'manner' ? MANNER : PLACE;
    const keys = kind === 'manner' ? ['sib', 'hush', 'liquid', 'nasal'] : ['lab', 'ling', 'gutt'];
    const sites = single.flatMap((w) => letterSites(w.be.t, map).map((s) => ({ w, ...s })));
    if (!sites.length) return null;
    const s = pick(sites, r);
    const opts: ChoiceOption[] = keys.map((k) => ({ key: `drill.${kind}.${k}` }));
    return { kind: 'drill', drill: kind, id, rule: kind === 'manner' ? 'PHON-13' : 'PHON-14', prompt: `drill.${kind}`, target: s.w.be, mark: [s.i, s.i + 1], options: opts, answer: keys.indexOf(map[s.ch]!) };
  } else if (kind === 'person') {
    const cands = words.filter((w) => PERSON[w.id.toLowerCase()]);
    if (!cands.length) return null;
    const w = pick(cands, r);
    const opts: ChoiceOption[] = [{ key: 'drill.person.1' }, { key: 'drill.person.2' }, { key: 'drill.person.3' }];
    return { kind: 'drill', drill: kind, id, rule: 'PRON-02', prompt: 'drill.person', target: w.be, options: opts, answer: PERSON[w.id.toLowerCase()]! - 1 };
  } else if (kind === 'voicing') {
    const sites = single.flatMap((w) => voicingSites(w.be.t).map((s) => ({ w, ...s })));
    if (!sites.length) return null;
    const s = pick(sites, r);
    const opts: ChoiceOption[] = [{ key: 'drill.voiced' }, { key: 'drill.voiceless' }];
    return { kind: 'drill', drill: kind, id, rule: 'PHON-12', prompt: 'drill.voicing', target: s.w.be, mark: [s.i, s.i + 1], options: opts, answer: s.voiced ? 0 : 1 };
  } else if (kind === 'case') {
    // правильный склон + три других, в порядке учебника
    const [code, q] = pick(CASE_QUESTIONS, r);
    const others: string[] = shuffle(CASE_QUESTIONS.map(([c]) => c).filter((c) => c !== code), r).slice(0, 3);
    const keys = CASE_QUESTIONS.map(([c]) => c).filter((c) => c === code || others.includes(c));
    return { kind: 'drill', drill: kind, id, rule: 'NOUN-03', prompt: 'drill.case', target: parseMarked(q, 'be').bt, options: keys.map((c) => ({ key: `drill.case.${c}` })), answer: keys.indexOf(code) };
  } else if (kind === 'conj') {
    const cands = words.filter((w) => w.conj);
    if (!cands.length) return null;
    const w = pick(cands, r);
    const opts: ChoiceOption[] = [{ key: 'drill.conj.1' }, { key: 'drill.conj.2' }];
    return { kind: 'drill', drill: kind, id, rule: 'VERB-07', prompt: 'drill.conj', target: w.conj!.ty, hint: w.be, options: opts, answer: w.conj!.n - 1 };
  } else if (kind === 'pos') {
    const cands = words.filter((w) => w.pos);
    if (!cands.length) return null;
    const w = pick(cands, r);
    // правильная часть речи + три другие, в постоянном порядке (как в учебнике)
    const others: string[] = shuffle([...POS_ORDER].filter((p) => p !== w.pos), r).slice(0, 3);
    const keys: string[] = [...POS_ORDER].filter((p) => p === w.pos || others.includes(p));
    return { kind: 'drill', drill: kind, id, rule: 'POS-01', prompt: 'drill.pos', target: w.be, options: keys.map((p) => ({ key: `drill.pos.${p}` })), answer: keys.indexOf(w.pos!), ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
  } else if (kind === 'advq') {
    const cands = words.filter((w) => w.advq);
    if (!cands.length) return null;
    const w = pick(cands, r);
    // усе чатыры разрады, заўсёды ў адным парадку (як у § 82)
    return { kind: 'drill', drill: kind, id, rule: 'ADV-01', prompt: 'drill.advq', target: w.be, options: ADVQ_ORDER.map((q) => ({ key: `drill.advq.${q}` })), answer: ADVQ_ORDER.indexOf(w.advq!), ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
  } else if (kind === 'number') {
    const cands = words.filter((w) => w.number);
    if (!cands.length) return null;
    const w = pick(cands, r);
    const opts: ChoiceOption[] = [{ key: 'drill.number.sg' }, { key: 'drill.number.pl' }, { key: 'drill.number.both' }];
    return { kind: 'drill', drill: kind, id, rule: 'NOUN-06', prompt: 'drill.number', target: w.be, options: opts, answer: ['sg', 'pl', 'both'].indexOf(w.number!), ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
  } else if (kind === 'stress') {
    const cands = words.filter(canStress);
    if (!cands.length) return null;
    const w = pick(cands, r);
    return { kind: 'stress', id, word: w, card: wordCard(w), answer: w.be.s[0]! };
  } else if (kind === 'gender') {
    const cands = words.filter((w) => w.gender && w.gender !== 'c');
    if (!cands.length) return null;
    const w = pick(cands, r);
    const opts: ChoiceOption[] = [{ key: 'drill.gender.m' }, { key: 'drill.gender.f' }, { key: 'drill.gender.n' }];
    return { kind: 'drill', drill: kind, id, rule: 'NOUN-07', prompt: 'drill.gender', target: w.be, options: opts, answer: ['m', 'f', 'n'].indexOf(w.gender!) };
  }
  return null;
}

/** Несколько упражнений одного вида. Один и тот же вопрос дважды не ставим: лучше упражнений будет меньше. */
export function drillTasks(kind: DrillKind, words: CourseWord[], count: number, r: () => number, idBase: string): Task[] {
  const out: Task[] = [];
  const seen = new Set<string>();
  for (let tries = 0; out.length < count && tries < count * 8; tries++) {
    const t = drillOnce(kind, words, r, `${idBase}:${kind}:${out.length}`);
    if (!t) continue;
    const right = t.kind === 'drill' ? t.options[t.answer]! : undefined;
    const key = t.kind === 'stress' ? t.word.id : t.kind === 'drill' ? `${t.target?.t ?? ''}|${t.mark?.join() ?? ''}|${right?.text ?? right?.key ?? ''}` : t.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}


/** Какое упражнение тренирует правило (для «Слабых мест»). */
export const RULE_DRILL: Record<string, DrillKind> = {
  'PHON-04': 'vowel',
  'PHON-06': 'vowel',
  'GRAPH-01': 'alphabet',
  'PHON-05': 'syllables',
  'PHON-07': 'semivowel',
  'GRAPH-02': 'jot',
  'GRAPH-03': 'jot',
  'GRAPH-05': 'jot',
  'GRAPH-06': 'jot',
  'GRAPH-07': 'digraph',
  'NOUN-01': 'gender',
  'NOUN-07': 'gender',
  'NOUN-06': 'number',
  'PHON-09': 'hardsoft',
  'PHON-10': 'hardsoft',
  'PHON-11': 'hardsoft',
  'PHON-13': 'manner',
  'PHON-14': 'place',
  'PRON-02': 'person',
  'PHON-12': 'voicing',
  'POS-01': 'pos',
  'ADV-01': 'advq',
  'ADV-05': 'advq',
  'VERB-07': 'conj',
  'NOUN-03': 'case',
  'NOUN-02': 'case',
};
