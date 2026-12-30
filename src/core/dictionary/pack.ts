/**
 * Упаковка словаря для приложения. Статья — это общая основа всех форм и ссылка на набор окончаний,
 * который повторяется у многих слов: «вёс» + [ка — Н. ед., кі — Р. ед., цы — Д. ед. …].
 * Так 140 тысяч статей с миллионом форм, тегами и ударениями занимают около полутора мегабайт в сжатом виде.
 *
 * words.json: строка на статью, поля через «|»:
 *   основа | окончание леммы | ударение | тег слова | набор окончаний | пометы | заглавные | id | строки словаря
 *   Первая буква id: нет — «g…» (грамматическая база), W — «w…» (строка словаря), R — «w…r» (остаток строки или прыслоўе в ней),
 *   N — «w…n» (второе слово строки: «нездольнасьць» рядом с «здольнасьць»), Q — «w…nr» (прыслоўе при нём).
 * patterns.json: строка на набор: «окончание/ударение:тег,тег~,тег^», группы через пробел.
 *   Ударение окончания: пусто — та же гласная основы, что у статьи; «+1», «-1» — сдвиг по основе;
 *   «=1» — гласная окончания; «?» — неизвестно. «~» — форма словаря без тега грамматической базы, «^» — тег по правилу учебника,
 *   «*» — тег по образцу слов с тем же набором окончаний.
 */
import { countVowels } from '../text/normalize.ts';

export type FormSource = 'gdb' | 'dict' | 'rule' | 'model';
export interface DictForm {
  f: string;
  /**
   * Тег грамматической базы («GS», «R1S»); «QP» — форма при числах 2, 3, 4 (дзьве галавы́), обычное множественное другое (гало́вы);
   * «?» — форма есть в словаре, но её характеристика неизвестна.
   */
  t: string;
  /** Номер ударной гласной; 0 — неизвестно. */
  s: number;
  src: FormSource;
}
/**
 * Пометы статьи: r — требует проверки; m — статья размечена по образцу похожих слов; u — часть речи неизвестна;
 * x — есть формы без характеристики; b — начальная форма отдельно в словаре не записана (только среди форм другого слова);
 * l — написание сопоставлено правилами заимствований; c — начальная форма найдена конвертацией;
 * n — начальной формы нет в словаре; o — формы общей строки, не отнесённые ни к одной статье.
 */
export interface DictEntry {
  id: string;
  lemma: string;
  /** Ударение леммы; 0 — неизвестно. */
  s: number;
  pos: string;
  ptag: string;
  forms: DictForm[];
  flags: string;
  /** Номера строк списка слов, откуда взята статья. */
  lines: number[];
}

export interface PackedWords {
  v: number;
  n: number;
  /** Коды частей речи с тегами грамматической базы: «noun:NCIINF2». */
  ptags: string[];
  rows: string;
}
export interface PackedPatterns {
  v: number;
  pats: string;
}
export const PACK_VERSION = 1;

/** Какие буквы заглавные, маской: Менск — 1 (первая), БНР — 7 (первые три), БелАЗ — 25. */
export const capsMask = (w: string): number => [...w.slice(0, 30)].reduce((m, ch, i) => (ch !== ch.toLowerCase() ? m | (1 << i) : m), 0);
const withCaps = (word: string, mask: number) => (mask ? [...word].map((ch, i) => (i < 30 && mask & (1 << i) ? ch.toUpperCase() : ch)).join('') : word);

const b36 = (n: number) => (n < 0 ? '-' : '') + Math.abs(n).toString(36);
const un36 = (s: string) => parseInt(s, 36);
const ID_MARK: Record<string, string> = { '': 'W', r: 'R', n: 'N', nr: 'Q' };
const MARK_ID: Record<string, string> = { W: '', R: 'r', N: 'n', Q: 'nr' };
const SRC_MARK: Record<FormSource, string> = { gdb: '', dict: '~', rule: '^', model: '*' };
const MARK_SRC: Record<string, FormSource> = { '~': 'dict', '^': 'rule', '*': 'model' };

/** Порядок строк: по алфавиту основы (кодовые точки нижнего регистра) — читатель ищет по ней двоичным поиском. */
export function packDict(entries: DictEntry[]): { words: PackedWords; patterns: PackedPatterns } {
  const ptags: string[] = [];
  const ptagAt = new Map<string, number>();
  const pats: string[] = [];
  const patAt = new Map<string, number>();
  const patUse: number[] = [];
  const draft = entries.map((e) => {
    const lemma = e.lemma.toLowerCase();
    let stem = lemma;
    for (const { f } of e.forms) {
      let i = 0;
      while (i < stem.length && i < f.length && stem[i] === f[i]) i++;
      stem = stem.slice(0, i);
    }
    const V = countVowels(stem);
    const votes = new Map<number, number>();
    for (const { s } of e.forms) if (s && s <= V) votes.set(s, (votes.get(s) ?? 0) + 1);
    const base = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    const code = (s: number) => (!s ? '?' : s > V ? `=${s - V}` : s === base ? '' : s > base ? `+${s - base}` : `${s - base}`);
    const groups = new Map<string, string[]>();
    for (const x of e.forms) {
      const k = `${x.f.slice(stem.length)}/${code(x.s)}`;
      const tag = x.t + SRC_MARK[x.src];
      const list = groups.get(k);
      if (!list) groups.set(k, [tag]);
      else if (!list.includes(tag)) list.push(tag);
    }
    const pat = [...groups].map(([k, t]) => `${k}:${t.join(',')}`).join(' ');
    let p = patAt.get(pat);
    if (p === undefined) {
      p = pats.length;
      patAt.set(pat, p);
      pats.push(pat);
      patUse.push(0);
    }
    patUse[p]!++;
    const pt = `${e.pos}:${e.ptag}`;
    let g = ptagAt.get(pt);
    if (g === undefined) {
      g = ptags.length;
      ptagAt.set(pt, g);
      ptags.push(pt);
    }
    // ударение леммы: по гласной основы или окончания; если лемма не среди форм — своё поле
    return { e, stem, end: lemma.slice(stem.length), base, lemmaCode: code(e.s), g, p, caps: capsMask(e.lemma) };
  });
  // частые наборы — с короткими номерами
  const order = pats.map((_, i) => i).sort((a, b) => patUse[b]! - patUse[a]! || a - b);
  const newNo = new Array<number>(pats.length);
  order.forEach((old, i) => (newNo[old] = i));
  draft.sort((a, b) => (a.stem < b.stem ? -1 : a.stem > b.stem ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : a.e.id < b.e.id ? -1 : 1));
  const lastId = new Map<string, number>();
  let lastLine = 0;
  const rows = draft.map((d) => {
    const m = /^([gw])(\d+)(r|n|nr)?$/.exec(d.e.id);
    if (!m) throw new Error(`Странный id статьи: ${d.e.id}`);
    const chain = m[1] === 'g' ? d.e.ptag[0]! : 'w';
    const no = Number(m[2]);
    // заглавные W и R не спутать с цифрами в системе счисления 36
    const id = `${m[1] === 'g' ? '' : ID_MARK[m[3] ?? '']}${b36(no - (lastId.get(chain) ?? 0))}`;
    lastId.set(chain, no);
    let prev = lastLine;
    const lines = d.e.lines.map((l) => {
      const s = b36(l - prev);
      prev = l;
      return s;
    });
    lastLine = d.e.lines[0] ?? lastLine;
    return [d.stem, d.end, `${d.base || ''}${d.lemmaCode}`, d.g || '', newNo[d.p] || '', d.e.flags, d.caps || '', id, lines.join(',')].join('|');
  });
  return { words: { v: PACK_VERSION, n: rows.length, ptags, rows: rows.join('\n') }, patterns: { v: PACK_VERSION, pats: order.map((i) => pats[i]!).join('\n') } };
}

/** Группа форм набора: окончание, ударение и теги. */
export interface PatternEnd {
  end: string;
  stress: string;
  tags: Array<{ t: string; src: FormSource }>;
}
export function parsePattern(pat: string): PatternEnd[] {
  return pat.split(' ').map((g) => {
    const slash = g.indexOf('/');
    const colon = g.indexOf(':', slash);
    return {
      end: g.slice(0, slash),
      stress: g.slice(slash + 1, colon),
      tags: g
        .slice(colon + 1)
        .split(',')
        .map((t) => {
          const src = MARK_SRC[t[t.length - 1] ?? ''];
          return src ? { t: t.slice(0, -1), src } : { t, src: 'gdb' as const };
        }),
    };
  });
}

/** Номер ударной гласной слова по коду: base — ударная гласная основы статьи, V — сколько гласных в основе. */
export const stressOf = (code: string, base: number, V: number): number => (code === '?' ? 0 : code === '' ? base : code[0] === '=' ? V + Number(code.slice(1)) : base + Number(code));

export interface Row {
  stem: string;
  end: string;
  base: number;
  lemmaCode: string;
  ptag: number;
  pat: number;
  flags: string;
  caps: number;
  id: string;
  lines: number[];
}

/** Распаковка строк. Формы не разворачиваются: их строит entryOf по запросу. */
export function unpackRows(words: PackedWords): Row[] {
  if (words.v !== PACK_VERSION) throw new Error(`Версия словаря ${words.v}, ожидалась ${PACK_VERSION}`);
  const lastId = new Map<string, number>();
  let lastLine = 0;
  return words.rows.split('\n').map((line) => {
    const [stem, end, stress, ptag, pat, flags, caps, id, lines] = line.split('|') as [string, string, string, string, string, string, string, string, string];
    const m = /^(\d*)(.*)$/.exec(stress)!;
    const g = Number(ptag || 0);
    const kind = MARK_ID[id[0]!] === undefined ? 'g' : id[0]!;
    const tag = words.ptags[g]!;
    const chain = kind === 'g' ? tag[tag.indexOf(':') + 1]! : 'w';
    const no = (lastId.get(chain) ?? 0) + un36(kind === 'g' ? id : id.slice(1));
    lastId.set(chain, no);
    let prev = lastLine;
    const ls = lines
      ? lines.split(',').map((x) => {
          prev += un36(x);
          return prev;
        })
      : [];
    lastLine = ls[0] ?? lastLine;
    return { stem, end, base: Number(m[1] || 0), lemmaCode: m[2]!, ptag: g, pat: Number(pat || 0), flags, caps: Number(caps || 0), id: kind === 'g' ? `g${no}` : `w${no}${MARK_ID[kind]}`, lines: ls };
  });
}

/** Полная статья: лемма, все формы с тегами и ударениями. Заглавные буквы — там же, где в начальной форме. */
export function entryOf(row: Row, pattern: PatternEnd[], ptags: string[]): DictEntry {
  const V = countVowels(row.stem);
  const pt = ptags[row.ptag]!;
  const colon = pt.indexOf(':');
  return {
    id: row.id,
    lemma: withCaps(row.stem + row.end, row.caps),
    s: stressOf(row.lemmaCode, row.base, V),
    pos: pt.slice(0, colon),
    ptag: pt.slice(colon + 1),
    forms: pattern.flatMap((g) => g.tags.map(({ t, src }) => ({ f: withCaps(row.stem + g.end, row.caps), t, s: stressOf(g.stress, row.base, V), src }))),
    flags: row.flags,
    lines: row.lines,
  };
}
