/**
 * Сборка дополнительных заданий: data/curated/practice/*.json → public/data/practice.json.
 * Запускается из build-course.ts (npm run course) и пользуется его проверками: каждое беларусское слово —
 * по словарю, ударение — по грамматической базе, тарашкевица — линтером. Всё, что можно проверить по грамматической базе (род,
 * число, спряжение, формы таблиц), проверяется; остальное составлено вручную по объяснениям правил.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';
import { parseMarked } from '../core/course/marked.ts';
import { expectedNe, expectedBez } from '../core/lint/ne-nya.ts';
import { pronounce } from '../core/phon/pronounce.ts';
import { isVowel } from '../core/text/normalize.ts';
import { isPunctGap, isSpacingGap, spacingSpan } from '../core/course/generate.ts';
import type { Bi, Bt, PracticeData, RuleExample, RulePractice, SectionData, SentencePart } from '../core/course/types.ts';

export interface Lexeme {
  lemma: string;
  pos: string;
  ptag: string;
  gdbLemma?: string;
  lines?: number[];
  forms: Array<{ f: string; t: string; s: string; src: string }>;
}

export interface PracticeCtx {
  bt: (where: string, src: string, lang: 'be' | 'ru', manual?: Set<string>) => { bt: Bt; stressMap: Map<string, number> };
  err: (where: string, msg: string) => void;
  checkRu: (where: string, s: string) => void;
  rules: Set<string>;
  hasWord: (w: string) => boolean;
  lexemes: (lemma: string) => Lexeme[];
  /** Неверный вариант не может быть формой, которая есть только в учебнике 1918 г. */
  checkWrong: (where: string, word: string) => void;
  sections: SectionData[];
  /** Формы, которые есть только в учебнике 1918 г. */
  old: Set<string>;
  /** Часть речи слова по грамматической базе. */
  classOf: (word: string) => string | undefined;
}

type Pair = [string, string];
interface SrcSpots {
  ex: Record<string, string[]>;
  exOnly: string[];
  skip: string[];
  noExample: string[];
  clusters: string[][];
  solo: Record<string, { why?: string[]; ex?: string[] }>;
}
interface SrcSort { id: string; rule: string; q: Pair; cols: Pair[]; items: Array<[string, number]>; hideStress?: boolean; check?: string | string[] }
interface SrcQuiz { id: string; rule: string; q: Pair; options: Pair[] }
interface SrcMatch { id: string; rule?: string; q: Pair; pairs: Pair[] }
interface SrcWords {
  parts: Array<{ id: string; rule: string; ask: 'all' | 'prefix' | 'compound'; w: string; ru: string; extra?: string[] }>;
  families: string[][];
  derive: Array<{ id: string; rule: string; q: Pair; model: Pair; items: Pair[] }>;
  sounds: Array<{ id: string; rule: string; w: string; wrong: string[] }>;
  antonyms: Pair[];
}
interface SrcSentences {
  commas: Array<{ id: string; rule: string; be: string; ru: string }>;
  schemes: Array<{ id: string; rule: string; be: string; p: SentencePart[]; extra: string[]; ru: string }>;
}
/** gdb — начальная форма в грамматической базе, если она другая; use — какую из равноправных форм показать (тег → форма). */
interface SrcTables { sets: Record<string, string[]>; tables: Array<{ id: string; rule: string; lemma: string; gdb?: string; set: string; ru: string; use?: Record<string, string> }> }
interface SrcThemes { themes: Array<{ id: string; name: Pair; near: string[]; words: string[] }>; emoji: Record<string, string> }

export interface PracticeSources {
  /** Ударения слов, которых нет в грамматической базе (проверены вручную): слово → номер ударной гласной. */
  stress: Record<string, number>;
  titles: Record<string, Pair>;
  spots: SrcSpots;
  sorts: SrcSort[];
  quizzes: SrcQuiz[];
  matches: SrcMatch[];
  signs: Array<{ rule: string; sign: string; name: Pair }>;
  words: SrcWords;
  sentences: SrcSentences;
  tables: SrcTables;
  themes: SrcThemes;
  numbers: Record<string, string>;
}

export function readPractice(): PracticeSources {
  const get = <T>(f: string) => JSON.parse(readFileSync(resolve(P.curated, 'practice', f), 'utf8')) as T;
  const m = get<{ matches: SrcMatch[]; signs: PracticeSources['signs'] }>('matches.json');
  return {
    stress: get<{ words: Record<string, number> }>('stress.json').words,
    titles: get('titles.json'),
    spots: get('spots.json'),
    sorts: get<{ sorts: SrcSort[] }>('sorts.json').sorts,
    quizzes: get<{ quizzes: SrcQuiz[] }>('quizzes.json').quizzes,
    matches: m.matches,
    signs: m.signs,
    words: get('words.json'),
    sentences: get('sentences.json'),
    tables: get('tables.json'),
    themes: get('themes.json'),
    numbers: get<{ numbers: Record<string, string> }>('numbers.json').numbers,
  };
}

const plain = (s: string) => parseMarked(s, 'be').bt.t;

/** Леммы, которые понадобятся из грамматической базы (большой файл читается один раз). */
export function practiceLemmas(src: PracticeSources): string[] {
  return [...src.tables.tables.map((t) => t.gdb ?? plain(t.lemma)), ...src.sorts.filter((s) => s.check).flatMap((s) => s.items.map(([w]) => plain(w.replace(/[[\]]/g, ''))))];
}

/** Выделение «[…]» в беларусском тексте (не путать с «[[…]]»): текст без скобок и место выделения. */
export function spanOf(src: string): { src: string; at?: [number, number] } {
  const m = /(?<!\[)\[([^[\]]+)\](?!\])/.exec(src.replace(/\{\{[^}]*\}\}/g, (x) => '\u0001'.repeat(x.length)));
  if (!m) return { src };
  const open = m.index;
  const close = open + m[0].length - 1;
  const from = plain(src.slice(0, open)).length;
  return { src: src.slice(0, open) + src.slice(open + 1, close) + src.slice(close + 1), at: [from, from + plain(src.slice(open + 1, close)).length] };
}

const CASES: Record<string, Pair> = {
  N: ['назо+ўны', 'именительный'],
  G: ['ро+дны', 'родительный'],
  D: ['дава+льны', 'дательный'],
  A: ['вінава+льны', 'винительный'],
  I: ['тво+рны', 'творительный'],
  L: ['ме+сны', 'предложный (местный)'],
};
const PERSONS: Record<string, string> = { '1S': 'я', '2S': 'ты', '3S': 'ён', '1P': 'мы', '2P': 'вы', '3P': 'яны+' };
const GENDERS: Record<string, string> = { M: 'ён', F: 'яна+', N: 'яно+', P: 'яны+', X: 'яны+' };
/** Подпись строки таблицы по тегу грамматической базы. */
function rowLabel(set: string, tag: string): Pair {
  if (set === 'pers' || set === 'fut') return [PERSONS[tag.slice(1)]!, `[[${PERSONS[tag.slice(1)]!}]]`];
  if (set === 'past') return [GENDERS[tag[1]!]!, `[[${GENDERS[tag[1]!]!}]]`];
  if (set === 'nom') return [GENDERS[tag[0]!]!, `[[${GENDERS[tag[0]!]!}]]`];
  return CASES[tag.replace(/^[MFNP0]/, (c) => (tag.length === 3 ? '' : c))[0]!]!;
}

/** Проверка текста как в уроках; у слов из stress.json ударение должно стоять точно на указанной гласной. */
export function checkedBt(ctx: PracticeCtx, stress: Record<string, number>) {
  const manual = new Set(Object.keys(stress));
  return (where: string, text: string, lang: 'be' | 'ru') => {
    const r = ctx.bt(where, text, lang, manual);
    for (const [w, n] of r.stressMap) if (manual.has(w) && stress[w] !== n) ctx.err(where, `ударение «${w}» на ${n}-й гласной, а в stress.json: ${stress[w]}`);
    return r;
  };
}

export function buildPractice(src: PracticeSources, ctx: PracticeCtx): PracticeData {
  const { err, checkRu } = ctx;
  const bt = checkedBt(ctx, src.stress);
  const ids = new Set<string>();
  const uid = (where: string, id: string) => {
    if (ids.has(id)) err(where, `повтор id ${id}`);
    ids.add(id);
  };
  const okRule = (where: string, r: string) => {
    if (!ctx.rules.has(r)) err(where, `нет правила ${r}`);
  };
  const bi = (where: string, [be, ru]: Pair): Bi => {
    if (!be?.trim() || !ru?.trim()) err(where, 'нужны оба языка: беларусский и русский');
    return { be: bt(`${where}.be`, be ?? '', 'be').bt, ru: bt(`${where}.ru`, ru ?? '', 'ru').bt };
  };
  const words = new Map(ctx.sections.flatMap((s) => s.words).map((w) => [w.id, w]));

  // ---------- названия правил и примеры ----------
  const { spots } = src;
  const skip = new Set(spots.skip);
  const usedSkip = new Set<string>();
  const derived = new Map<string, RuleExample[]>();
  const add = (rule: string, id: string, e: RuleExample) => {
    if (skip.has(id)) {
      usedSkip.add(id);
      return;
    }
    derived.set(rule, [...(derived.get(rule) ?? []), e]);
  };
  for (const s of ctx.sections) {
    for (const g of s.gaps) {
      let at: [number, number] = [g.at[0], g.at[1]];
      if (isPunctGap(g.options) && g.options[0] === '') continue; // «без знака» — выделять нечего
      if (isSpacingGap(g.options)) at = spacingSpan(g.text.t, g.at);
      else if (at[0] === at[1]) at = [Math.max(0, at[0] - 1), Math.min(g.text.t.length, at[1] + 1)]; // пропущенной буквы нет: выделяем соседние
      add(g.rule, g.id, { v: g.text, at, ...(g.kind === 'sentence' && g.ru ? { ru: g.ru } : {}) });
    }
    for (const f of s.forms) {
      if (f.ctx && f.at) add(f.rule, f.id, { v: f.ctx, at: f.at, ...(f.ru ? { ru: f.ru } : {}) });
      else {
        const shift = f.base.t.length + 3;
        add(f.rule, f.id, { v: { t: `${f.base.t} — ${f.form.t}`, s: [...f.base.s, ...f.form.s.map((i) => i + shift)] }, at: [shift, shift + f.form.t.length] });
      }
    }
    for (const x of s.splits) {
      const t = x.options[x.answer]!;
      const pos = [...t].flatMap((ch, i) => (ch === '-' ? [] : [i]));
      add(x.rule, x.id, { v: { t, s: x.word.s.map((i) => pos[i]!) } });
    }
    for (const p of s.parses ?? []) if (p.ask === 'part' && p.at) add(p.rule, p.id, { v: p.text, at: p.at, ...(p.ru ? { ru: p.ru } : {}) });
  }
  for (const id of skip) if (!usedSkip.has(id)) err('spots.skip', `нет задания «${id}»`);

  const MAX_EX = 8;
  const rules: Record<string, RulePractice> = {};
  for (const id of ctx.rules) {
    const title = src.titles[id];
    if (!title) {
      err('titles', `нет названия правила ${id}`);
      continue;
    }
    const own = (spots.ex[id] ?? []).map((x, j): RuleExample => {
      const sp = spanOf(x);
      return { v: bt(`spots.ex.${id}[${j}]`, sp.src, 'be').bt, ...(sp.at ? { at: sp.at } : {}) };
    });
    const rest = spots.exOnly.includes(id) ? [] : (derived.get(id) ?? []);
    const seen = new Set<string>();
    const ex = [...own, ...rest].filter((e) => {
      const k = `${e.v.t}|${e.at?.join('-') ?? ''}|${e.v.s.join(',')}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    rules[id] = { t: bi(`titles.${id}`, title), ex: ex.slice(0, MAX_EX), why: [], not: [] };
  }
  for (const id of Object.keys(src.titles)) okRule('titles', id);
  for (const id of [...Object.keys(spots.ex), ...spots.exOnly, ...spots.noExample, ...spots.clusters.flat(), ...Object.keys(spots.solo)]) okRule('spots', id);
  const link = (id: string, key: 'why' | 'not', other: string) => {
    const r = rules[id];
    if (!r || id === other || !rules[other] || r[key].includes(other)) return;
    // чужой пример нужен только у правил, где примеры есть
    if (key === 'not' && !rules[other]!.ex.length) return;
    r[key].push(other);
  };
  for (const c of spots.clusters) for (const a of c) for (const b of c) if (a !== b) (link(a, 'why', b), link(a, 'not', b));
  for (const [id, s] of Object.entries(spots.solo)) {
    for (const o of s.why ?? []) (okRule(`spots.solo.${id}`, o), link(id, 'why', o));
    for (const o of s.ex ?? []) (okRule(`spots.solo.${id}`, o), link(id, 'not', o));
  }
  for (const [id, r] of Object.entries(rules)) {
    if (spots.noExample.includes(id)) continue;
    if (r.ex.length < 1) err(`spots.${id}`, 'нет ни одного примера');
    if (r.why.length < 2) err(`spots.${id}`, `мало чужих названий (${r.why.length}) — нужны clusters или solo.why`);
    if (r.not.length < 2) err(`spots.${id}`, `мало чужих примеров (${r.not.length}) — нужны clusters или solo.ex`);
  }

  // ---------- «раскладзі па групах» ----------
  const stressNo = (b: Bt) => (b.s.length ? [...b.t.slice(0, b.s[0]! + 1)].filter(isVowel).length : [...b.t.toLowerCase()].filter(isVowel).indexOf('ё') + 1 || 1);
  const checkSort = (where: string, check: string | string[], b: Bt, c: number) => {
    const w = b.t;
    const lx = ctx.lexemes(w);
    if (Array.isArray(check)) {
      const want = check[c]!;
      const kinds = new Set(lx.map((x) => x.pos));
      if (!kinds.has(want)) err(where, `«${w}» — не ${want} (в грамматической базе: ${[...kinds].join('/') || 'нет'})`);
      for (const o of new Set(check)) if (o !== want && kinds.has(o)) err(where, `«${w}» бывает и ${o} — столбец неоднозначен`);
    } else if (check === 'gender') {
      const gs = new Set(lx.filter((x) => x.pos === 'noun').map((x) => x.ptag[5]));
      if (gs.size !== 1 || !gs.has('MFN'[c])) err(where, `род «${w}»: в грамматической базе ${[...gs].join('/') || 'нет'}`);
    } else if (check === 'number') {
      const num = lx.filter((x) => x.pos === 'noun').map((x) => [x.forms.some((f) => /^[NGDAIL]S$/.test(f.t)), x.ptag[5] === 'P' || x.forms.some((f) => /^[NGDAIL]P$/.test(f.t))]);
      if (!num.length || !num.every(([s, p]) => (c === 0 ? s && !p : p && !s))) err(where, `число «${w}» по грамматической базе другое`);
    } else if (check === 'GS') {
      const gs = [...new Set(lx.filter((x) => x.pos === 'noun' && x.ptag[5] === 'M').flatMap((x) => x.forms.filter((f) => f.t === 'GS').map((f) => f.f)))];
      if (!gs.length || !gs.every((f) => (c === 0 ? /[ая]$/ : /[ую]$/).test(f))) err(where, `родны склон «${w}»: ${gs.join(', ') || 'нет в грамматической базе'}`);
    } else if (check === 'inf') {
      const inf = lx.some((x) => x.pos === 'verb');
      if (inf !== (c === 0)) err(where, `«${w}»: ${inf ? 'неопределённая форма' : 'не неопределённая форма'}`);
    } else if (check === 'conj') {
      const n = new Set(lx.filter((x) => x.pos === 'verb').map((x) => x.ptag.slice(-1)));
      if (n.size !== 1 || !n.has(String(c + 1))) err(where, `спряжение «${w}»: ${[...n].join('/') || 'нет'}`);
    } else if (check === 'ne' || check === 'bez') {
      const want = check === 'ne' ? expectedNe(w, stressNo(b)) : expectedBez(w, stressNo(b));
      const has = check === 'ne' ? ['не', 'ня'][c] : ['без', 'бяз'][c];
      if (want !== has) err(where, `перед «${w}» по § 94 — «${want}»`);
    } else err(where, `неизвестная проверка ${check}`);
  };
  const sorts = src.sorts.map((s) => {
    const where = `sorts.${s.id}`;
    uid(where, s.id);
    okRule(where, s.rule);
    if (s.cols.length < 2 || s.cols.length > 3) err(where, 'столбцов должно быть 2–3');
    const items = s.items.map(([text, c], j) => {
      const sp = spanOf(text);
      const b = bt(`${where}.items[${j}]`, sp.src, 'be').bt;
      if (!(c in s.cols)) err(where, `нет столбца ${c}`);
      if (s.check) checkSort(`${where} «${b.t}»`, s.check, b, c);
      return { v: b, ...(sp.at ? { at: sp.at } : {}), c };
    });
    s.cols.forEach((_, c) => items.filter((i) => i.c === c).length < 2 && err(where, `в столбце ${c} меньше двух слов`));
    if (new Set(items.map((i) => `${i.v.t}|${i.at?.join('-') ?? ''}`)).size !== items.length) err(where, 'слова повторяются');
    return { id: s.id, rule: s.rule, q: bi(`${where}.q`, s.q), cols: s.cols.map((c, j) => bi(`${where}.cols[${j}]`, c)), items, ...(s.hideStress ? { hideStress: true } : {}) };
  });

  // ---------- вопросы, пары, знаки ----------
  const quizzes = src.quizzes.map((q) => {
    const where = `quizzes.${q.id}`;
    uid(where, q.id);
    okRule(where, q.rule);
    if (q.options.length < 3) err(where, 'нужно хотя бы 3 варианта');
    const options = q.options.map((o, j) => bi(`${where}.options[${j}]`, o));
    if (new Set(options.map((o) => o.be.t)).size !== options.length) err(where, 'варианты повторяются');
    return { id: q.id, rule: q.rule, q: bi(`${where}.q`, q.q), options };
  });
  const matches = src.matches.map((m) => {
    const where = `matches.${m.id}`;
    uid(where, m.id);
    if (m.rule) okRule(where, m.rule);
    if (m.pairs.length < 4) err(where, 'нужно хотя бы 4 пары');
    const pairs = m.pairs.map(([a, b], j): [Bt, Bt] => [bt(`${where}[${j}].a`, a, 'be').bt, bt(`${where}[${j}].b`, b, 'be').bt]);
    for (const k of [0, 1] as const) if (new Set(pairs.map((p) => p[k].t)).size !== pairs.length) err(where, 'слово повторяется — пара неоднозначна');
    return { id: m.id, ...(m.rule ? { rule: m.rule } : {}), q: bi(`${where}.q`, m.q), pairs };
  });
  const signs = src.signs.map((s) => {
    okRule('signs', s.rule);
    return { rule: s.rule, sign: s.sign, name: bi(`signs.${s.rule}`, s.name) };
  });

  // ---------- таблицы форм ----------
  const tables = src.tables.tables.flatMap((t) => {
    const where = `tables.${t.id}`;
    uid(where, t.id);
    okRule(where, t.rule);
    checkRu(`${where}.ru`, t.ru);
    const base = bt(`${where}.lemma`, t.lemma, 'be').bt;
    const tags = src.tables.sets[t.set];
    if (!tags) {
      err(where, `нет набора тегов ${t.set}`);
      return [];
    }
    const want = stressNo(base);
    const lx = ctx.lexemes(t.gdb ?? base.t).filter((x) => tags.every((g) => x.forms.some((f) => f.t === g)) && (!x.gdbLemma?.includes('+') || [...x.gdbLemma.slice(0, x.gdbLemma.indexOf('+'))].filter(isVowel).length === want));
    if (!lx.length) {
      err(where, `в грамматической базе нет слова «${base.t}» со всеми формами ${tags.join(', ')}`);
      return [];
    }
    const rows = tags.map((tag) => {
      const all = lx[0]!.forms.filter((x) => x.t === tag);
      const chosen = t.use?.[tag];
      const f = (chosen ? all.find((x) => x.f === chosen) : (all.find((x) => x.src === 'gdb') ?? all[0])) ?? all[0]!;
      if (chosen && f.f !== chosen) err(where, `формы ${tag} «${chosen}» нет: ${all.map((x) => x.f).join(', ')}`);
      const vowels = [...f.f].flatMap((ch, i) => (isVowel(ch) ? [i] : []));
      const at = f.s ? vowels[Number(f.s) - 1] : undefined;
      if (vowels.length > 1 && at === undefined && !/ё/.test(f.f)) err(where, `у формы ${tag} «${f.f}» нет ударения`);
      if (!ctx.hasWord(f.f)) err(where, `формы «${f.f}» нет в словаре`);
      const label = rowLabel(t.set, tag);
      return { l: bi(`${where}.${tag}`, label), v: { t: f.f, s: vowels.length > 1 && at !== undefined && f.f[at] !== 'ё' ? [at] : [] } };
    });
    if (new Set(rows.map((r) => r.v.t)).size < 3) err(where, 'почти все формы одинаковые — таблица ничему не учит');
    return [{ id: t.id, rule: t.rule, base, ru: t.ru, rows }];
  });

  // ---------- предложения ----------
  const commas = src.sentences.commas.map((c) => {
    const where = `commas.${c.id}`;
    uid(where, c.id);
    okRule(where, c.rule);
    checkRu(`${where}.ru`, c.ru);
    const text = bt(where, c.be, 'be').bt;
    if (!text.t.includes(',')) err(where, 'в предложении нет запятой');
    if (/[;:—]/.test(text.t)) err(where, 'других знаков внутри предложения быть не должно');
    return { id: c.id, rule: c.rule, text, ru: c.ru };
  });
  const schemes = src.sentences.schemes.map((s) => {
    const where = `schemes.${s.id}`;
    uid(where, s.id);
    okRule(where, s.rule);
    checkRu(`${where}.ru`, s.ru);
    bt(where, s.be.split('|').join(' ') + '.', 'be'); // весь сказ: линтер, у/ў на стыке слов
    const parts = s.be.split('|').map((x, j) => ({ p: s.p[j]!, v: bt(`${where}[${j}]`, x, 'be').bt }));
    if (parts.length !== s.p.length) err(where, 'частей и часцін сказа должно быть поровну');
    const extra = s.extra.map((x, j) => bt(`${where}.extra[${j}]`, x, 'be').bt);
    return { id: s.id, rule: s.rule, parts, extra, ru: s.ru };
  });

  // ---------- состав и образование слов, произношение ----------
  const parts = src.words.parts.map((p) => {
    const where = `parts.${p.id}`;
    uid(where, p.id);
    okRule(where, p.rule);
    checkRu(`${where}.ru`, p.ru);
    const word = bt(where, p.w.split('|').join(''), 'be').bt;
    const cuts: number[] = [];
    let n = 0;
    for (const seg of p.w.split('|').slice(0, -1)) cuts.push((n += seg.replace(/\+/g, '').length));
    if (!cuts.length) err(where, 'нет границ «|»');
    if (p.ask !== 'all' && cuts.length !== 1) err(where, 'здесь нужна ровно одна граница');
    return { id: p.id, rule: p.rule, ask: p.ask, word, cuts, extra: p.extra ?? [], ru: p.ru };
  });
  const families = src.words.families.map((f, i) => {
    if (f.length < 3) err(`families[${i}]`, 'нужно хотя бы 3 слова');
    return f.map((w, j) => bt(`families[${i}][${j}]`, w, 'be').bt);
  });
  const derive = src.words.derive.map((d) => {
    const where = `derive.${d.id}`;
    uid(where, d.id);
    okRule(where, d.rule);
    const one = (w: string, s: string) => bt(`${where}.${w}`, s, 'be').bt;
    return {
      id: d.id,
      rule: d.rule,
      q: bi(`${where}.q`, d.q),
      model: [one('model[0]', d.model[0]), one('model[1]', d.model[1])] as [Bt, Bt],
      items: d.items.map(([from, to], j) => {
        const t = one(`items[${j}].to`, to);
        // детёныши: в словаре есть и форма на -ё (гусяня — гусянё)
        const alt = d.rule === 'NOUN-24' && t.t.endsWith('я') && ctx.hasWord(t.t.slice(0, -1) + 'ё') ? [t.t.slice(0, -1) + 'ё'] : [];
        return { from: one(`items[${j}].from`, from), to: t, accepted: [t.t, ...alt] };
      }),
    };
  });
  const sounds = src.words.sounds.map((s) => {
    const where = `sounds.${s.id}`;
    uid(where, s.id);
    okRule(where, s.rule);
    const word = bt(where, s.w, 'be').bt;
    const say = pronounce(word.t);
    if (say === word.t) err(where, 'слово звучит так же, как пишется');
    if (s.wrong.includes(say)) err(where, `[${say}] — это верное произношение`);
    if (new Set(s.wrong).size !== s.wrong.length || s.wrong.length < 2) err(where, 'нужно два разных неверных чтения');
    // неверное написание — только то, чего нет в словаре и в учебнике 1918 г.
    const spell = [...new Set([say, ...s.wrong])].filter((w) => w !== word.t && !ctx.hasWord(w));
    for (const w of spell) ctx.checkWrong(where, w);
    return { id: s.id, rule: s.rule, word, say, wrong: s.wrong, spell };
  });

  // ---------- слова курса: антонимы, темы, картинки ----------
  const known = (where: string, id: string) => {
    if (!words.has(id)) err(where, `слова «${id}» нет в курсе`);
  };
  for (const [a, b] of src.words.antonyms) (known('antonyms', a), known('antonyms', b));
  const themeIds = new Set(src.themes.themes.map((t) => t.id));
  const themes = src.themes.themes.map((t) => {
    const where = `themes.${t.id}`;
    for (const w of t.words) known(where, w);
    for (const n of t.near) if (!themeIds.has(n)) err(where, `нет темы ${n}`);
    if (new Set(t.words).size !== t.words.length) err(where, 'слова повторяются');
    return { id: t.id, name: bi(`${where}.name`, t.name), words: t.words, near: t.near };
  });
  for (const w of Object.keys(src.themes.emoji)) known('emoji', w);
  const pics = Object.values(src.themes.emoji);
  if (new Set(pics).size !== pics.length) err('emoji', 'одна картинка у двух слов');

  const numbers = Object.fromEntries(Object.entries(src.numbers).map(([n, w]) => [n, bt(`numbers.${n}`, w, 'be').bt]));

  return {
    rules,
    sorts,
    quizzes,
    matches,
    signs,
    tables,
    commas,
    schemes,
    parts,
    families,
    derive,
    sounds,
    antonyms: src.words.antonyms,
    themes,
    emoji: src.themes.emoji,
    numbers,
    classes: Object.fromEntries(ctx.sections.flatMap((s) => s.words).flatMap((w) => (w.be.t.includes(' ') ? [] : ((c) => (c ? [[w.id, c]] : []))(ctx.classOf(w.be.t))))),
    names: properNames(ctx.sections),
    old: [...ctx.old].sort(),
    avoid: {},
  };
}

/** Слова, которые в предложениях стоят с большой буквы не в начале, и слова курса с большой буквы. */
function properNames(sections: SectionData[]): string[] {
  const out = new Set<string>();
  const scan = (text: string | undefined) => {
    if (!text) return;
    for (const m of text.matchAll(/(?<=[\p{Ll}’,] )\p{Lu}[\p{Ll}’]+/gu)) out.add(m[0]);
  };
  for (const s of sections) {
    for (const w of s.words) if (!w.be.t.includes(' ') && /^\p{Lu}/u.test(w.be.t)) for (const x of [w.be.t, ...w.ru]) out.add(x);
    for (const x of [...s.gaps.map((g) => ({ v: g.text, ru: g.ru })), ...s.forms.map((f) => ({ v: f.ctx, ru: f.ru })), ...(s.parses ?? []).map((p) => ({ v: p.text, ru: p.ru }))]) (scan(x.v?.t), scan(x.ru));
  }
  return [...out].sort();
}

/** Отчёт для ручной проверки: примеры каждого правила рядом с чужими названиями, которые идут неверными вариантами. */
export function practiceReport(d: PracticeData): string {
  const show = (e: RuleExample) => (e.at ? `${e.v.t.slice(0, e.at[0])}[${e.v.t.slice(e.at[0], e.at[1])}]${e.v.t.slice(e.at[1])}` : e.v.t);
  const lines = ['# Дополнительные задания: правила и примеры', ''];
  for (const [id, r] of Object.entries(d.rules)) {
    lines.push(`## ${id} ${r.t.be.t} — ${r.t.ru.t}`, `Примеры: ${r.ex.map(show).join(' · ') || 'нет'}`);
    lines.push(`Чужие названия: ${r.why.map((o) => `${o} «${d.rules[o]!.t.be.t}»`).join('; ')}`);
    lines.push(`Чужие примеры: ${r.not.map((o) => `${o}: ${d.rules[o]!.ex.map(show).join(' · ')}`).join(' | ')}`, '');
  }
  return lines.join('\n');
}
