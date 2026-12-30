/**
 * Дополнительные виды заданий: теория («чаму так», «правіла → прыклад», «раскладзі па групах»),
 * орфография («выберы правільнае напісанне», «знайдзі і выпраў памылку»), формы (ввод, таблица, образование
 * слов), предложения (перевод в обе стороны, запятые, схема), фонетика и словарные задания.
 * Данные — public/data/practice.json: составлены вручную и проверены сборкой (src/pipeline/practice.ts).
 * Каждая функция возвращает задание или null, если из этих данных его честно составить нельзя.
 */
import type { Bi, Bt, CourseWord, CommaItem, DeriveItem, FormItem, GapItem, MatchItem, PartsItem, PracticeData, QuizItem, SchemeItem, SectionData, SortItem, SoundItem, TableItem } from './types.ts';
import { isVowel } from '../text/normalize.ts';
import { LETTER, formCard, gapCard, isPhrase, isPunctGap, isSpacingGap, pick, ruleCard, sameMeaning, shuffle, vowelCount, wordCard, type ChoiceOption, type Task, type Tile } from './generate.ts';

export type Rand = () => number;

/** Часть текста с ударениями. */
export function sliceBt(b: Bt, from: number, to: number): Bt {
  return { t: b.t.slice(from, to), s: b.s.filter((i) => i >= from && i < to).map((i) => i - from) };
}
const word = (b: Bt): Bt => ({ t: b.t, s: b.s });

// ---------- теория ----------
/** «Чаму так?»: пример с выделенным местом → какое правило здесь действует. */
export function whyTask(rule: string, d: PracticeData, r: Rand, id: string): Task | null {
  const p = d.rules[rule];
  if (!p || !p.ex.length || p.why.length < 2) return null;
  const ex = pick(p.ex, r);
  const opts = shuffle([rule, ...shuffle(p.why, r).slice(0, 3)], r);
  return {
    kind: 'drill',
    drill: 'why',
    id,
    card: ruleCard(rule),
    rule,
    prompt: 'task.why',
    target: ex.v,
    ...(ex.at ? { mark: ex.at } : {}),
    options: opts.map((o) => ({ bi: d.rules[o]!.t })),
    answer: opts.indexOf(rule),
    forceStress: true,
    ...(ex.ru ? { ru: ex.ru } : {}),
  };
}

/** «Правіла → прыклад»: название правила → какой пример на него. */
export function exampleTask(rule: string, d: PracticeData, r: Rand, id: string): Task | null {
  const p = d.rules[rule];
  if (!p || !p.ex.length) return null;
  const own = pick(p.ex, r);
  const seen = new Set([own.v.t]);
  const foreign = shuffle(p.not, r).flatMap((o) => {
    const e = pick(d.rules[o]!.ex, r);
    if (seen.has(e.v.t)) return [];
    seen.add(e.v.t);
    return [e];
  });
  if (foreign.length < 2) return null;
  const opts = shuffle([own, ...foreign.slice(0, 3)], r);
  return {
    kind: 'drill',
    drill: 'example',
    id,
    card: ruleCard(rule),
    rule,
    prompt: 'task.example',
    title: p.t,
    options: opts.map((e): ChoiceOption => ({ be: e.v, stress: true, ...(e.at ? { mark: e.at } : {}) })),
    answer: opts.indexOf(own),
  };
}

export function quizTask(q: QuizItem, r: Rand, id: string): Task {
  const order = shuffle(q.options.map((_, i) => i), r);
  return { kind: 'drill', drill: 'quiz', id, card: ruleCard(q.rule), rule: q.rule, prompt: '', q: q.q, options: order.map((i) => ({ bi: q.options[i]! })), answer: order.indexOf(0) };
}

const SORT_MAX = 8;
/** «Раскладзі па групах»: до 8 слов, из каждой группы хотя бы два. */
export function sortTask(item: SortItem, r: Rand, id: string): Task {
  const idx = item.items.map((_, i) => i);
  const must = item.cols.flatMap((_, c) => shuffle(idx.filter((i) => item.items[i]!.c === c), r).slice(0, 2));
  const rest = shuffle(idx.filter((i) => !must.includes(i)), r).slice(0, Math.max(0, SORT_MAX - must.length));
  return { kind: 'sort', id, card: ruleCard(item.rule), rule: item.rule, item, show: shuffle([...must, ...rest], r) };
}

const PAIRS_MAX = 5;
export function matchTask(m: MatchItem, r: Rand, id: string): Task {
  return { kind: 'match', id, ...(m.rule ? { card: ruleCard(m.rule), rule: m.rule } : {}), q: m.q, pairs: shuffle(m.pairs, r).slice(0, PAIRS_MAX) };
}

/** Знак → название и название → знак (§ 110). */
export function signTask(rule: string, d: PracticeData, r: Rand, id: string): Task | null {
  const own = d.signs.find((s) => s.rule === rule);
  if (!own) return null;
  const opts = shuffle([own, ...shuffle(d.signs.filter((s) => s !== own), r).slice(0, 3)], r);
  const back = r() < 0.5;
  return {
    kind: 'drill',
    drill: 'sign',
    id,
    card: ruleCard(rule),
    rule,
    prompt: back ? 'task.signBack' : 'task.sign',
    ...(back ? { title: own.name } : { sign: own.sign }),
    options: opts.map((s) => (back ? { text: s.sign } : { bi: s.name })),
    answer: opts.indexOf(own),
  };
}

// ---------- орфография ----------
const isLetterGap = (g: GapItem) => !isPunctGap(g.options) && !isSpacingGap(g.options);

/** «Выберы правільнае напісанне»: слово целиком в каждом варианте; без ударений — иначе правильный выдаёт себя знаком. */
export function spellTask(g: GapItem, r: Rand, id: string): Task | null {
  if (g.kind !== 'word' || !isLetterGap(g) || g.text.t.includes(' ')) return null;
  const order = shuffle(g.options.map((_, i) => i), r);
  const variant = (i: number) => g.text.t.slice(0, g.at[0]) + g.options[i]! + g.text.t.slice(g.at[1]);
  return {
    kind: 'drill',
    drill: 'spell',
    id,
    card: gapCard(g),
    rule: g.rule,
    prompt: 'task.spell',
    options: order.map((i) => ({ text: variant(i) })),
    answer: order.indexOf(g.answer),
    expected: g.text,
    ...(g.ru ? { ru: g.ru } : {}),
  };
}

/** «Знайдзі памылку і выпраў яе»: предложение с одним неверным словом (вставка или форма). Ударений нет: их отсутствие выдало бы ошибку. */
export function fixTask(src: { gap: GapItem } | { form: FormItem }, r: Rand, id: string): Task | null {
  const g = 'gap' in src ? src.gap : undefined;
  const f = 'form' in src ? src.form : undefined;
  const text = g ? g.text : f!.ctx;
  const at = g ? g.at : f!.at;
  if (!text || !at || (g && (g.kind !== 'sentence' || !isLetterGap(g)))) return null;
  const ru = g ? g.ru : f!.ru;
  if (!ru) return null;
  const good = text.t.slice(at[0], at[1]).toLowerCase();
  let s = at[0];
  let e = at[1];
  while (s > 0 && LETTER.test(text.t[s - 1]!)) s--;
  while (e < text.t.length && LETTER.test(text.t[e]!)) e++;
  const right = text.t.slice(s, e);
  if (/\s/.test(right) || !right) return null;
  // ошибка в предложении должна быть одна. «Хай ён гуляюць ў парку» — это уже две: после согласной пишут «у»;
  // «ён прыйшла б» и «яны прыйшлі бы» — тоже. Поэтому перед такими словами неверная форма кончается так же, как верная
  const next = /^\s+([\p{L}’]+)/u.exec(text.t.slice(e))?.[1]?.toLowerCase() ?? '';
  const tied = /^[уў]/.test(next) || ['б', 'бы', 'ж', 'жа'].includes(next);
  const vowelEnd = (w: string) => isVowel(w[w.length - 1]!);
  // «менск» вместо «Менск» так не спрашиваем: ввод проверяется без учёта регистра
  const wrongs = (g ? g.options.filter((_, i) => i !== g.answer) : f!.options.slice(1)).filter(
    (o) => o && o.toLowerCase() !== good && (!tied || vowelEnd(o + text.t.slice(at[1], e)) === vowelEnd(right)),
  );
  if (!wrongs.length) return null;
  const bad = pick(wrongs, r);
  const broken = text.t.slice(0, at[0]) + bad + text.t.slice(at[1]);
  const cells = broken.split(' ');
  let pos = 0;
  let wrong = -1;
  cells.forEach((c, i) => {
    if (s >= pos && s < pos + c.length + 1 && wrong < 0) wrong = i;
    pos += c.length + 1;
  });
  if (wrong < 0 || cells.length < 3) return null;
  return {
    kind: 'fix',
    id,
    card: g ? gapCard(g) : formCard(f!),
    rule: g ? g.rule : f!.rule,
    cells: cells.map((t) => ({ t, s: [] })),
    wrong,
    accepted: [right, ...(f?.also ?? [])],
    expected: text,
    ru,
  };
}

/** Запятые в предложении: нажать слово, после которого нужна запятая. */
export function commaTask(c: CommaItem, id: string): Task {
  const cells: Bt[] = [];
  const answer: number[] = [];
  for (const m of c.text.t.matchAll(/\S+/g)) {
    const from = m.index;
    const comma = m[0].endsWith(',');
    if (comma) answer.push(cells.length);
    cells.push(sliceBt(c.text, from, from + m[0].length - (comma ? 1 : 0)));
  }
  return { kind: 'taps', mode: 'comma', id, card: ruleCard(c.rule), rule: c.rule, cells, can: cells.map((_, i) => i < cells.length - 1), answer, expected: c.text, ru: c.ru };
}

// ---------- формы и образование слов ----------
/** Ввод формы. Перевод обязателен: без него к предложению подошли бы и другие времена. */
export function typeFormTask(f: FormItem, id: string): Task | null {
  if (f.noType || (f.ctx && (!f.at || !f.ru))) return null;
  const inCtx = !!f.ctx;
  return {
    kind: 'type',
    mode: 'form',
    id,
    card: formCard(f),
    rule: f.rule,
    prompt: inCtx ? 'task.typeForm' : `form.${f.tag}`,
    target: inCtx ? f.ctx! : f.base,
    ...(inCtx ? { gap: f.at!, hint: f.base } : {}),
    accepted: [f.form.t, ...(f.also ?? [])],
    expected: inCtx ? f.ctx! : f.form,
    ...(f.ru ? { ru: f.ru } : {}),
  };
}

export function deriveTask(d: DeriveItem, r: Rand, id: string): Task {
  const x = pick(d.items, r);
  return { kind: 'type', mode: 'derive', id, card: ruleCard(d.rule), rule: d.rule, prompt: '', q: d.q, model: d.model, target: x.from, accepted: x.accepted, expected: x.to };
}

/** «Запоўні табліцу»: три пустые клетки, формы — на плитках. */
export function tableTask(t: TableItem, r: Rand, id: string): Task | null {
  const seen = new Set<string>();
  const cand = shuffle(t.rows.map((_, i) => i), r).filter((i) => {
    const f = t.rows[i]!.v.t;
    if (f === t.base.t || seen.has(f)) return false;
    seen.add(f);
    return true;
  });
  if (cand.length < 2) return null;
  const blanks = cand.slice(0, 3).sort((a, b) => a - b);
  return { kind: 'table', id, card: ruleCard(t.rule), rule: t.rule, item: t, blanks, tiles: shuffle(blanks.map((i) => t.rows[i]!.v), r) };
}

const PART_MODE = { all: 'parts', prefix: 'prefix', compound: 'compound' } as const;
/** Состав слова: нажать букву, с которой начинается новая часть. */
export function partsTask(p: PartsItem, id: string): Task {
  const cells = [...p.word.t].map((_, i) => sliceBt(p.word, i, i + 1));
  return { kind: 'taps', mode: PART_MODE[p.ask], id, card: ruleCard(p.rule), rule: p.rule, cells, can: cells.map((_, i) => i > 0), answer: p.cuts, expected: hyphenate(p.word, p.cuts), ru: p.ru, n: p.cuts.length + 1 };
}

/** «Складзі слова з частак». */
export function wordBuildTask(p: PartsItem, r: Rand, id: string): Task | null {
  if (p.ask !== 'all' || p.cuts.length < 2) return null;
  const bounds = [0, ...p.cuts, p.word.t.length];
  const parts = bounds.slice(0, -1).map((from, i) => p.word.t.slice(from, bounds[i + 1]));
  const tiles = shuffle([...parts, ...p.extra.filter((x) => !parts.includes(x))], r);
  return { kind: 'order', mode: 'parts', id, card: ruleCard(p.rule), rule: p.rule, source: { ru: p.ru }, tiles: tiles.map((t) => ({ be: { t, s: [] } })), answer: parts, expected: { be: p.word } };
}

/** Слово с дефисами на границах: стал-а, ха-та. */
export function hyphenate(b: Bt, cuts: number[]): Bt {
  const t = [...b.t].map((c, i) => (cuts.includes(i) ? `-${c}` : c)).join('');
  return { t, s: b.s.map((i) => i + cuts.filter((c) => c <= i).length) };
}

// ---------- предложения ----------
export interface Sentence {
  id: string;
  lesson: string;
  be: Bt;
  ru: string;
  /** Слова, которые сюда не подходят (неверные формы) — лишние плитки. */
  wrong: string[];
}

const INNER = /[,;:—–…()«»"-]/;
/** Предложения курса с переводом: без знаков внутри, 3–7 слов, без повторов. */
export function sentencesOf(s: SectionData): Sentence[] {
  const all: Sentence[] = [
    ...s.forms.flatMap((f) => (f.ctx && f.ru ? [{ id: f.id, lesson: f.lesson, be: f.ctx, ru: f.ru, wrong: f.options.slice(1) }] : [])),
    ...s.gaps.flatMap((g) => (g.kind === 'sentence' && g.ru && isLetterGap(g) ? [{ id: g.id, lesson: g.lesson, be: g.text, ru: g.ru, wrong: [] }] : [])),
    ...(s.parses ?? []).flatMap((p) => (p.ru ? [{ id: p.id, lesson: p.lesson, be: p.text, ru: p.ru, wrong: [] }] : [])),
  ];
  const seen = new Set<string>();
  return all.filter((x) => {
    const n = x.be.t.split(' ').length;
    const words = x.be.t.toLowerCase().replace(/[.?!]+$/, '').split(' ');
    const ok = n >= 3 && n <= 7 && !INNER.test(x.be.t) && !INNER.test(x.ru) && x.ru.split(' ').length <= 8 && !/[.?!].+/.test(x.be.t.slice(0, -1)) && new Set(words).size === words.length && !seen.has(x.be.t);
    seen.add(x.be.t);
    return ok;
  });
}

const FINAL = /[.?!]+$/;
/** Слова предложения для плиток: без конечного знака, первое — с маленькой буквы, если это не имя. */
export function tokensOf(b: Bt, names: Set<string>): Bt[] {
  const text = { t: b.t.replace(FINAL, ''), s: b.s };
  return [...text.t.matchAll(/\S+/g)].map((m, i) => {
    const w = sliceBt(b, m.index, m.index + m[0].length);
    return i === 0 && !names.has(w.t) ? { t: w.t[0]!.toLowerCase() + w.t.slice(1), s: w.s } : w;
  });
}

const TWIN: Record<string, string> = { не: 'ня', ня: 'не', без: 'бяз', бяз: 'без', у: 'ў', ў: 'у' };

/** Перевод предложения: на беларусский (плитки беларусские) или на русский. avoid — слова, которые тоже подошли бы. */
export function orderTask(x: Sentence, to: 'be' | 'ru', others: Sentence[], names: Set<string>, r: Rand, id: string, avoid?: PracticeData['avoid']): Task | null {
  const own = tokensOf(x.be, names);
  const ru = tokensOf({ t: x.ru, s: [] }, names).map((b) => b.t);
  if (to === 'be') {
    const have = new Set([...own.map((b) => b.t.toLowerCase()), ...(avoid?.[x.id]?.be ?? [])]);
    const twins = own.flatMap((b) => (TWIN[b.t.toLowerCase()] ? [{ t: TWIN[b.t.toLowerCase()]!, s: [] as number[] }] : []));
    const wrong = shuffle(x.wrong, r).map((t) => ({ t: t.toLowerCase(), s: [] as number[] }));
    const foreign = shuffle(others.filter((o) => o.id !== x.id), r).flatMap((o) => tokensOf(o.be, names).slice(-1));
    const extra = [...twins, ...wrong, ...foreign].filter((b) => {
      const k = b.t.toLowerCase();
      if (have.has(k)) return false;
      have.add(k);
      return true;
    });
    // лишние плитки без ударения рядом со словами с ударением выдали бы себя — все плитки без знака
    const tiles = shuffle([...own, ...extra.slice(0, 2)], r).map((b): Tile => ({ be: { t: b.t, s: [] } }));
    return { kind: 'order', mode: 'be', id, source: { ru: x.ru }, tiles, answer: own.map((b) => b.t), expected: { be: x.be } };
  }
  const have = new Set(ru.map((w) => w.toLowerCase()));
  if (have.size !== ru.length || ru.length < 2) return null;
  for (const w of avoid?.[x.id]?.ru ?? []) have.add(w);
  const foreign = shuffle(others.filter((o) => o.id !== x.id), r).flatMap((o) => tokensOf({ t: o.ru, s: [] }, names).slice(-1)).map((b) => b.t).filter((w) => {
    if (have.has(w.toLowerCase())) return false;
    have.add(w.toLowerCase());
    return true;
  });
  return { kind: 'order', mode: 'ru', id, source: { be: x.be }, tiles: shuffle([...ru, ...foreign.slice(0, 2)], r).map((t): Tile => ({ ru: t })), answer: ru, expected: { ru: x.ru } };
}

/** Слова, которые нельзя оторвать от следующего: предлоги и «не». */
const BOUND = new Set(['у', 'ў', 'на', 'з', 'са', 'за', 'да', 'ад', 'па', 'пад', 'над', 'пры', 'без', 'бяз', 'не', 'ня', 'каля', 'ля', 'праз', 'цераз', 'перад', 'дзеля', 'для', 'аб', 'пра', 'паміж', 'і', 'а', 'але', 'што', 'калі', 'бо', 'каб',
  'в', 'во', 'к', 'ко', 'с', 'со', 'из', 'от', 'до', 'по', 'под', 'об', 'о', 'при', 'про', 'через', 'после', 'около', 'возле', 'у', 'и', 'но', 'что', 'если', 'пасля', 'ни', 'ні']);
/** Частицы, которые нельзя оторвать от предыдущего слова. */
const BOUND_PREV = new Set(['бы', 'б', 'жа', 'ж', 'же', 'ли']);
const uForm = (w: string) => w.replace(/^ў(?=$|[^аоуыэяеёюі])/i, 'у');

export type OrderVerdict = 'exact' | 'other' | 'wrong';
/**
 * Порядок слов в беларусском и русском свободный: те же слова в другом порядке — тоже верный перевод,
 * если предлог и «не» остались при своём слове, а «у» и «ў» стоят по правилу (после гласной — «ў»).
 */
export function checkOrder(got: string[], answer: string[], free: boolean): OrderVerdict {
  const g = got.map((w) => w.toLowerCase());
  const a = answer.map((w) => w.toLowerCase());
  if (g.join(' ') === a.join(' ')) return 'exact';
  if (!free || g.length !== a.length) return 'wrong';
  const norm = (list: string[]) => list.map(uForm);
  const gn = norm(g);
  const an = norm(a);
  if ([...gn].sort().join(' ') !== [...an].sort().join(' ')) return 'wrong';
  for (let i = 0; i < an.length; i++) {
    const j = gn.indexOf(an[i]!);
    if (BOUND.has(an[i]!) && gn[j + 1] !== an[i + 1]) return 'wrong';
    if (BOUND_PREV.has(an[i]!) && gn[j - 1] !== an[i - 1]) return 'wrong';
  }
  // «у» в начале и после согласной, «ў» после гласной — только у слов, где есть этот выбор
  for (let i = 0; i < g.length; i++) {
    const w = g[i]!;
    const alternates = w === 'у' || w === 'ў' || w.startsWith('ў') || a.some((x) => x !== w && x.startsWith('ў') && uForm(x) === w);
    if (!alternates) continue;
    const prev = g[i - 1];
    const wantShort = !!prev && isVowel(prev[prev.length - 1]!);
    if (wantShort !== w.startsWith('ў')) return 'wrong';
  }
  return 'other';
}

/** Сказ по схеме: дзейнік + сказнік + дапаўненне… */
export function schemeTask(s: SchemeItem, r: Rand, id: string): Task {
  const tiles = shuffle([...s.parts.map((p) => p.v), ...s.extra], r).map((b): Tile => ({ be: lowerFirst(b, s.parts[0]!.v) }));
  const own = s.parts.map((p) => lowerFirst(p.v, s.parts[0]!.v));
  const text = own.map((b) => b.t).join(' ');
  const expected: Bt = { t: '', s: [] };
  for (const b of s.parts.map((p) => p.v)) {
    if (expected.t) expected.t += ' ';
    expected.s.push(...b.s.map((i) => i + expected.t.length));
    expected.t += b.t;
  }
  expected.t += '.';
  return { kind: 'order', mode: 'scheme', id, card: ruleCard(s.rule), rule: s.rule, source: { ru: s.ru }, tiles, answer: own.map((b) => b.t), expected: text ? { be: expected } : {}, slots: s.parts.map((p) => p.p) };
}
/** Первое слово сказа — с маленькой буквы, чтобы плитка не выдавала место. */
const lowerFirst = (b: Bt, first: Bt): Bt => (b === first ? { t: b.t[0]!.toLowerCase() + b.t.slice(1), s: b.s } : b);

// ---------- фонетика ----------
const CONS = 'бвгґджзклмнпрстфхцчш';
/**
 * Границы складов — только если они однозначны: один согласный (или «дз», «дж» — один звук) между гласными
 * отходит к следующему складу, «ў» и «й» остаются в предыдущем. Стечения согласных делят по-разному
 * (ся-стра и сяс-тра) — такие слова не берём.
 */
export function syllableCuts(t: string, digraph = false): number[] | null {
  const low = t.toLowerCase();
  if (/[’\s-]/.test(low)) return null;
  const v = [...low].flatMap((c, i) => (isVowel(c) ? [i] : []));
  if (v.length < 2) return null;
  const cuts: number[] = [];
  for (let k = 0; k + 1 < v.length; k++) {
    const mid = low.slice(v[k]! + 1, v[k + 1]);
    if (mid.length === 0 || (mid.length === 1 && CONS.includes(mid)) || (digraph && /^д[зж]$/.test(mid))) cuts.push(v[k]! + 1);
    else if (mid.length === 2 && 'ўй'.includes(mid[0]!) && CONS.includes(mid[1]!)) cuts.push(v[k]! + 2);
    else return null;
  }
  return cuts;
}

export function syllTask(w: CourseWord, id: string): Task | null {
  const cuts = isPhrase(w) ? null : syllableCuts(w.be.t, w.digraph);
  if (!cuts) return null;
  const cells = [...w.be.t].map((_, i) => sliceBt(w.be, i, i + 1));
  return { kind: 'taps', mode: 'syll', id, card: ruleCard('PHON-01'), rule: 'PHON-01', cells, can: cells.map((_, i) => i > 0), answer: cuts, expected: hyphenate(w.be, cuts), n: cuts.length + 1, ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
}

/** § 13: аканье сильнее всего в слоге перед ударением — найти этот гласный. */
export function pretonicTask(w: CourseWord, id: string): Task | null {
  if (isPhrase(w) || w.be.s.length !== 1 || /[ё-]/i.test(w.be.t) || w.stressManual) return null;
  const v = [...w.be.t].flatMap((c, i) => (isVowel(c) ? [i] : []));
  const k = v.indexOf(w.be.s[0]!);
  if (k < 1 || v.length < 3 || !/[ая]/i.test(w.be.t[v[k - 1]!]!)) return null;
  const cells = [...w.be.t].map((_, i) => sliceBt(w.be, i, i + 1));
  return { kind: 'taps', mode: 'pretonic', id, card: ruleCard('PHON-16'), rule: 'PHON-16', cells, can: cells.map((c) => isVowel(c.t)), answer: [v[k - 1]!], expected: w.be, ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
}

/** «Як чытаецца — як пішацца». */
export function soundTask(s: SoundItem, r: Rand, id: string): Task {
  const back = s.spell.length >= 2 && r() < 0.5;
  const right = back ? s.word.t : s.say;
  const opts = shuffle([right, ...(back ? s.spell : s.wrong).slice(0, 3)], r);
  return {
    kind: 'drill',
    drill: 'sound',
    id,
    card: ruleCard(s.rule),
    rule: s.rule,
    prompt: back ? 'task.soundSpell' : 'task.sound',
    ...(back ? { sign: `[${s.say}]` } : { target: s.word }),
    options: opts.map((t) => ({ text: back ? t : `[${t}]` })),
    answer: opts.indexOf(right),
    ...(back ? { expected: s.word } : {}),
  };
}

// ---------- числа ----------
/** Число словами: 1–1999 (§ 47–48). */
export function numberWords(n: number, nums: Record<string, Bt>): Bt | null {
  const parts: string[] = [];
  let x = n;
  if (n < 1 || n > 1999) return null;
  if (x >= 1000) (parts.push('1000'), (x -= 1000));
  if (x >= 100) (parts.push(String(Math.floor(x / 100) * 100)), (x %= 100));
  if (x > 20) (parts.push(String(Math.floor(x / 10) * 10)), (x %= 10));
  if (x > 0) parts.push(String(x));
  const out: Bt = { t: '', s: [] };
  for (const p of parts) {
    const w = nums[p];
    if (!w) return null;
    if (out.t) out.t += ' ';
    out.s.push(...w.s.map((i) => i + out.t.length));
    out.t += w.t;
  }
  return out;
}

export function digitsTask(d: PracticeData, max: number, rule: string, r: Rand, id: string): Task | null {
  const n = 21 + Math.floor(r() * (max - 20));
  const s = String(n);
  // похожие числа: переставленные и соседние цифры
  const near = shuffle([Number([...s].reverse().join('')), n + 10, n - 10, n + 1, n - 1, ...(n > 100 ? [n + 100, n - 100] : [])], r).filter((x) => x !== n && x > 0 && x <= Math.max(max, 99) && String(x).length === s.length);
  const opts = shuffle([n, ...[...new Set(near)].slice(0, 3)], r);
  const words = opts.map((x) => numberWords(x, d.numbers));
  if (opts.length < 3 || words.some((w) => !w)) return null;
  const back = r() < 0.5;
  return {
    kind: 'drill',
    drill: 'digits',
    id,
    card: ruleCard(rule),
    rule,
    prompt: back ? 'task.digitsBack' : 'task.digits',
    ...(back ? { target: numberWords(n, d.numbers)! } : { sign: s }),
    options: opts.map((x, i) => (back ? { text: String(x) } : { be: words[i]! })),
    answer: opts.indexOf(n),
  };
}

// ---------- местоимения ----------
const PRONOUNS: Array<{ k: string; be: Bt }> = [
  { k: 'm', be: { t: 'ён', s: [] } },
  { k: 'f', be: { t: 'яна', s: [2] } },
  { k: 'n', be: { t: 'яно', s: [2] } },
  { k: 'pl', be: { t: 'яны', s: [2] } },
];
/** § 53: займя стаіць замест імя: сястра → яна. */
export function replaceTask(w: CourseWord, id: string): Task | null {
  if (isPhrase(w) || w.gender === 'c') return null;
  const key = w.number === 'pl' ? 'pl' : w.gender;
  const answer = PRONOUNS.findIndex((p) => p.k === key);
  if (answer < 0 || !w.number || !w.gender && key !== 'pl') return null;
  return { kind: 'drill', drill: 'replace', id, card: ruleCard('PRON-01'), rule: 'PRON-01', prompt: 'task.replace', target: w.be, options: PRONOUNS.map((p) => ({ be: p.be })), answer, ...(w.ru[0] ? { ru: w.ru[0] } : {}) };
}

// ---------- лексика ----------
/** «Лішняе слова»: три слова одной темы и одно из темы, которая с ней не пересекается. */
export function oddTask(known: Map<string, CourseWord>, d: PracticeData, r: Rand, id: string): Task | null {
  const themes = d.themes.map((t) => ({ t, words: t.words.filter((w) => known.has(w)) }));
  const main = shuffle(themes.filter((x) => x.words.length >= 3), r);
  for (const a of main) {
    const far = themes.filter((b) => b.t.id !== a.t.id && !b.t.near.includes(a.t.id) && !a.t.near.includes(b.t.id));
    const foreign = far.flatMap((b) => b.words).filter((w) => !a.t.words.includes(w));
    if (!foreign.length) continue;
    const odd = known.get(pick(foreign, r))!;
    const opts = shuffle([odd, ...shuffle(a.words, r).slice(0, 3).map((w) => known.get(w)!)], r);
    return { kind: 'drill', drill: 'odd', id, card: wordCard(odd), prompt: 'task.odd', options: opts.map((w) => ({ be: w.be })), answer: opts.indexOf(odd), note: a.t.name };
  }
  return null;
}

/** «Лішняе слова» по корню: три однокоренных и одно чужое (§ 91). */
export function oddRootTask(d: PracticeData, r: Rand, id: string): Task | null {
  const a = pick(d.families, r);
  const b = pick(d.families.filter((f) => f !== a), r);
  const odd = pick(b, r);
  const opts = shuffle([odd, ...shuffle(a, r).slice(0, 3)], r);
  return { kind: 'drill', drill: 'odd', id, card: ruleCard('WF-01'), rule: 'WF-01', prompt: 'task.oddRoot', options: opts.map((w) => ({ be: word(w) })), answer: opts.indexOf(odd) };
}

/** Картинка → слово. Неверные — слова других тем, тоже с картинками. */
export function emojiTask(w: CourseWord, words: Map<string, CourseWord>, d: PracticeData, r: Rand, id: string): Task | null {
  const pic = d.emoji[w.id];
  if (!pic) return null;
  const themesOf = (x: string) => d.themes.filter((t) => t.words.includes(x));
  const own = themesOf(w.id);
  if (!own.length) return null;
  const close = new Set(own.flatMap((t) => [t.id, ...t.near]));
  const foreign = shuffle(Object.keys(d.emoji).filter((x) => words.has(x) && x !== w.id), r).filter((x) => {
    const th = themesOf(x);
    return th.length > 0 && !th.some((t) => close.has(t.id));
  });
  if (foreign.length < 3) return null;
  const opts = shuffle([w, ...foreign.slice(0, 3).map((x) => words.get(x)!)], r);
  return { kind: 'drill', drill: 'emoji', id, card: wordCard(w), prompt: 'task.emoji', sign: pic, options: opts.map((o) => ({ be: o.be, ...(o.homograph ? { stress: true } : {}) })), answer: opts.indexOf(w) };
}

/** Слово в контексте: пропуск в предложении с переводом. Неверные варианты — той же части речи (у имён — по возможности того же рода). */
export function clozeTask(w: CourseWord, sentences: Sentence[], pool: CourseWord[], d: PracticeData, r: Rand, id: string): Task | null {
  const cls = d.classes[w.id];
  if (isPhrase(w) || !cls) return null;
  const low = w.be.t.toLowerCase();
  const hits = sentences.flatMap((x) => {
    const m = [...x.be.t.matchAll(/[\p{L}’]+/gu)].filter((y) => y[0].toLowerCase() === low);
    return m.length === 1 ? [{ x, at: [m[0]!.index, m[0]!.index + low.length] as [number, number] }] : [];
  });
  if (!hits.length) return null;
  const { x, at } = pick(hits, r);
  const part = cls.split(':')[0]!;
  const others = shuffle(pool.filter((p) => p.id !== w.id && !isPhrase(p) && !sameMeaning(p, w) && d.classes[p.id]?.split(':')[0] === part), r);
  // ударения здесь не показываем: му́ка и мука́ выглядели бы двумя одинаковыми вариантами
  const seen = new Set([low]);
  const same = [...others.filter((p) => d.classes[p.id] === cls), ...others.filter((p) => d.classes[p.id] !== cls)].filter((p) => {
    const k = p.be.t.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (same.length < 3) return null;
  const opts = shuffle([w, ...same.slice(0, 3)], r);
  const cap = at[0] === 0;
  const show = (t: string) => (cap ? t[0]!.toUpperCase() + t.slice(1) : t);
  return {
    kind: 'drill',
    drill: 'cloze',
    id,
    card: wordCard(w),
    prompt: 'task.cloze',
    target: x.be,
    gap: at,
    ru: x.ru,
    showRu: true,
    options: opts.map((o) => ({ text: show(o.be.t) })),
    answer: opts.indexOf(w),
    expected: x.be,
  };
}

/** Антонимы: пары слов, которые ученик уже знает; похожие по корню пары вместе не ставим (рана–позна и ранні–позні). */
export function antonymTask(known: Map<string, CourseWord>, d: PracticeData, r: Rand, id: string): Task | null {
  const stems = new Set<string>();
  const pairs: Array<[Bt, Bt]> = [];
  for (const [a, b] of shuffle(d.antonyms, r)) {
    const x = known.get(a);
    const y = known.get(b);
    if (!x || !y) continue;
    const keys = [a, b].map((w) => w.slice(0, 3));
    if (keys.some((k) => stems.has(k))) continue;
    keys.forEach((k) => stems.add(k));
    pairs.push(r() < 0.5 ? [x.be, y.be] : [y.be, x.be]);
    if (pairs.length === PAIRS_MAX) break;
  }
  return pairs.length >= 3 ? { kind: 'match', id, prompt: 'task.antonyms', pairs } : null;
}

/** Синонимы: у слова в данных указано другое слово курса с тем же значением. */
export function synonymPairs(words: Iterable<CourseWord>): Array<[string, string]> {
  const byId = new Map([...words].map((w) => [w.id, w]));
  const out: Array<[string, string]> = [];
  for (const w of byId.values()) for (const s of w.syn ?? []) if (byId.has(s) && w.id < s) out.push([w.id, s]);
  return out;
}

/** Подходит ли слову задание «дзе склад перад націскам». */
export const canPretonic = (w: CourseWord) => pretonicTask(w, 'x') !== null;
export const canSyll = (w: CourseWord) => !isPhrase(w) && vowelCount(w.be.t) >= 2 && syllableCuts(w.be.t, w.digraph) !== null;

export type { Bi };
