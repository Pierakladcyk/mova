/**
 * Таблица форм статьи: какие формы в какой клетке, где окончание и какие буквы чередуются.
 * Клетки берутся из тегов форм; ничего не достраивается — если формы нет в словаре, клетка пустая.
 */
import type { DictEntry, DictForm } from './pack.ts';

export interface Cell {
  f: string;
  s: number;
  src: DictForm['src'];
  /** С какого символа начинается окончание (равно длине слова, если окончание нулевое). */
  end: number;
  /** Чередование: символы [от, до) основы, которые отличаются от основы начальной формы. */
  alt?: [number, number];
}
export interface TableRow {
  h: string;
  cells: Cell[][];
}
export interface TableSection {
  /** cases, degrees, short, inf, pres, fut, past, imp, ger, one */
  k: string;
  cols: string[];
  rows: TableRow[];
}
export interface WordTable {
  sections: TableSection[];
  /** Формы из списка слов, которым не удалось дать характеристику. */
  other: Cell[];
  /** У существительного неизвестно, одушевлённое ли оно: винительный не подписан. */
  noAcc: boolean;
}

const CASES = ['N', 'G', 'D', 'A', 'I', 'L', 'V'] as const;

const NOUN_END = ['ыма', 'іма', 'ма', 'амі', 'ямі', 'ьмі', 'мі', 'аў', 'яў', 'оў', 'ёў', 'аў', 'ам', 'ям', 'ом', 'ём', 'ем', 'эм', 'ым', 'ім', 'ах', 'ях', 'ох', 'ёх', 'ай', 'яй', 'ой', 'ёй', 'ей', 'эй', 'аю', 'яю', 'ою', 'ёю', 'ею', 'эю', 'а', 'я', 'о', 'ё', 'е', 'э', 'у', 'ю', 'ы', 'і'];
const ADJ_END = ['ымі', 'імі', 'ага', 'яга', 'ога', 'ёга', 'аму', 'яму', 'ому', 'ёму', 'ыя', 'ія', 'ая', 'яя', 'ое', 'ое', 'ае', 'яе', 'ую', 'юю', 'аю', 'яю', 'ою', 'ёю', 'ай', 'яй', 'ой', 'ёй', 'ым', 'ім', 'ых', 'іх', 'ы', 'і', 'а', 'я', 'о', 'у', 'ю'];
const VERB_END = {
  inf: ['цца', 'ціся', 'чыся', 'ць', 'ці', 'чы'],
  pers: ['ешся', 'эшся', 'ашся', 'яшся', 'ышся', 'ішся', 'ецца', 'эцца', 'іцца', 'ыцца', 'уцца', 'юцца', 'ацца', 'яцца', 'ецеся', 'эцеся', 'іцеся', 'ыцеся', 'ацеся', 'яцеся', 'емся', 'эмся', 'імся', 'ымся', 'ёмся', 'омся', 'амся', 'ямся', 'уся', 'юся', 'еце', 'эце', 'іце', 'ыце', 'аце', 'яце', 'еш', 'эш', 'іш', 'ыш', 'аш', 'яш', 'іць', 'ыць', 'уць', 'юць', 'аць', 'яць', 'ем', 'эм', 'ім', 'ым', 'ём', 'ом', 'ам', 'ям', 'у', 'ю', 'е', 'э', 'а', 'я', 'ё', 'о'],
  past: ['ўся', 'лася', 'лося', 'ліся', 'ся', 'ў', 'ла', 'ло', 'лі'],
  imp: ['йцеся', 'іцеся', 'ыцеся', 'цеся', 'йся', 'іся', 'ыся', 'ся', 'йце', 'іце', 'ыце', 'ьце', 'це', 'й', 'і', 'ы', 'ь', 'ем', 'эм', 'ема', 'эма', 'ма', 'м', 'емся', 'эмся', 'мася', 'мся'],
  ger: ['учыся', 'ючыся', 'ачыся', 'ячыся', 'ўшыся', 'шыся', 'учы', 'ючы', 'ачы', 'ячы', 'ўшы', 'шы'],
};
const byLen = (list: string[]) => [...new Set(list)].sort((a, b) => b.length - a.length);
const ENDS = { noun: byLen(NOUN_END), adj: byLen(ADJ_END), inf: byLen(VERB_END.inf), pers: byLen(VERB_END.pers), past: byLen(VERB_END.past), imp: byLen(VERB_END.imp), ger: byLen(VERB_END.ger) };

const prefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};
const suffix = (a: string, b: string, max: number) => {
  let i = 0;
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
};

/** Чем основа формы отличается от основы начальной формы: символы [от, до) и сколько букв разошлось. */
function diff(stem: string, ref: string): { at: [number, number]; cost: number } {
  const p = prefix(stem, ref);
  const q = suffix(stem, ref, Math.min(stem.length, ref.length) - p);
  const mid = stem.length - q - p;
  return { at: [p, stem.length - q], cost: Math.max(mid, ref.length - q - p) };
}

/** Мягкий знак и «й» в конце основы — не окончание, но и не чередование: вось — восі, край — краю. */
const trim = (stem: string) => stem.replace(/[ьй]$/, '');

export function cellOf(form: DictForm, kind: keyof typeof ENDS | 'none', refs: string[]): Cell {
  const w = form.f.toLowerCase();
  const base = { f: form.f, s: form.s, src: form.src };
  if (kind === 'none' || !refs.length) return { ...base, end: w.length };
  let best: { end: number; alt?: [number, number]; cost: number } | null = null;
  // без окончания: вады — вод, стол, край
  const tries = ENDS[kind].filter((e) => w.endsWith(e) && w.length > e.length);
  const zero = (kind === 'noun' && !/[аяоёеэыіую]$/.test(w)) || kind === 'past' || kind === 'imp' ? [''] : [];
  for (const e of [...tries, ...zero]) {
    const stem = trim(w.slice(0, w.length - e.length));
    if (!stem) continue;
    for (const ref of refs) {
      const d = diff(stem, trim(ref));
      // при равной близости основ окончание длиннее: чытанн-ямі, а не чытання-мі
      if (!best || d.cost < best.cost) best = { end: w.length - e.length, cost: d.cost, ...(d.at[1] > d.at[0] ? { alt: d.at } : {}) };
    }
  }
  if (!best) return { ...base, end: w.length };
  // основы почти не похожи (я — мяне, чалавек — людзі): это другое слово, подсвечивать нечего
  const alien = best.cost > 3 || (best.alt && best.alt[0] === 0);
  return { ...base, end: best.end, ...(best.alt && !alien ? { alt: best.alt } : {}) };
}

/** Основы начальной формы, с которыми сравниваются остальные. */
function refsOf(e: DictEntry): string[] {
  const w = e.lemma.toLowerCase();
  if (e.pos === 'noun') {
    if (/S5$/.test(e.ptag) || /5$/.test(e.ptag)) return [w.replace(/(ы|і|ая|яя|ае|яе|ое|ыя|ія)$/, '')];
    return [w.replace(/[аяоёеэыі]$/, '')];
  }
  if (e.pos === 'verb') {
    const cut = w.replace(/(цца|ціся|чыся|ць|ці|чы)$/, '');
    return [...new Set([cut, cut.replace(/[аяіыуеэо]$/, ''), cut.replace(/ну$/, ''), cut.replace(/[ая]ва$/, ''), cut.replace(/ява$/, 'ю'), cut.replace(/ава$/, 'у')])].filter(Boolean);
  }
  return [w.replace(/(ы|і|ой|ая)$/, '')];
}

const uniq = (list: Cell[]): Cell[] => {
  const seen = new Set<string>();
  return list.filter((c) => {
    const k = `${c.f}|${c.s}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
/** Сначала формы, которые есть и в словаре, и в грамматической базе, затем остальные; порядок внутри не меняется. */
const RANK: Record<string, number> = { gdb: 0, dict: 1, rule: 2, model: 1 };

export function tableOf(e: DictEntry): WordTable {
  const refs = refsOf(e);
  const adjLike = e.forms.some((x) => /^[MFNP0][NGDAILV][SP]$/.test(x.t));
  const get = (kind: keyof typeof ENDS | 'none', ...tags: string[]): Cell[] =>
    uniq(e.forms.filter((x) => tags.includes(x.t)).sort((a, b) => RANK[a.src]! - RANK[b.src]!).map((x) => cellOf(x, kind, refs)));
  const sections: TableSection[] = [];
  const add = (k: string, cols: string[], rows: TableRow[]) => {
    const full = rows.filter((r) => r.cells.some((c) => c.length));
    const used = cols.map((_, i) => full.some((r) => r.cells[i]!.length));
    if (full.length) sections.push({ k, cols: cols.filter((_, i) => used[i]), rows: full.map((r) => ({ h: r.h, cells: r.cells.filter((_, i) => used[i]) })) });
  };
  let noAcc = false;

  if (e.pos === 'verb') {
    add('inf', [''], [{ h: 'inf', cells: [get('inf', '0')] }]);
    for (const [k, T] of [['pres', 'R'], ['fut', 'F']] as const) {
      add(k, ['sg', 'pl'], (['1', '2', '3'] as const).map((p) => ({ h: `p${p}`, cells: [get('pers', `${T}${p}S`), get('pers', `${T}${p}P`)] })));
    }
    add('past', ['m', 'f', 'n', 'pl'], [{ h: 'past', cells: [get('past', 'PMS'), get('past', 'PFS'), get('past', 'PNS'), get('past', 'PXP')] }]);
    add('imp', ['sg', 'pl'], [{ h: 'p1', cells: [[], get('imp', 'I1P')] }, { h: 'p2', cells: [get('imp', 'I2S'), get('imp', 'I2P')] }]);
    add('ger', ['ger'], [{ h: 'presGer', cells: [get('ger', 'RG')] }, { h: 'pastGer', cells: [get('ger', 'PG')] }]);
  } else if (adjLike) {
    const g = (c: string, who: string) => get(e.pos === 'pron' ? 'none' : 'adj', `${who}${c}${who === 'P' ? 'P' : 'S'}`, ...(who === 'P' ? [`0${c}P`, `M${c}P`, `N${c}P`] : [`0${c}S`]));
    // числительные «два — дзве»: роды во множественном числе — отдельными столбцами
    const pluralGenders = e.forms.some((x) => /^F[NGDAILV]P$/.test(x.t));
    if (pluralGenders) {
      add('cases', ['m', 'f', 'n'], CASES.map((c) => ({ h: c, cells: ['M', 'F', 'N'].map((w) => get('none', `${w}${c}P`)) })));
    } else {
      const onlyOne = !e.forms.some((x) => /^[MFN][NGDAILV]S$/.test(x.t));
      if (onlyOne) add('cases', ['sg', 'pl'], CASES.map((c) => ({ h: c, cells: [get('none', `0${c}S`), get(e.pos === 'pron' ? 'none' : 'adj', `P${c}P`, `0${c}P`, `M${c}P`)] })));
      else add('cases', ['m', 'n', 'f', 'pl'], CASES.map((c) => ({ h: c, cells: ['M', 'N', 'F', 'P'].map((w) => g(c, w)) })));
    }
    add('short', ['form'], [{ h: 'short', cells: [get('none', 'R', 'MHS', 'FHS', 'NHS', 'PHP')] }]);
  } else if (e.forms.some((x) => /^[NGDAILV][SP]$/.test(x.t))) {
    // «гало́вы, но дзьве галавы́» (§ 27): форма при числах 2, 3, 4 — отдельной строкой, это не ещё один именительный
    add('cases', ['sg', 'pl'], [...CASES.map((c) => ({ h: c as string, cells: [get('noun', `${c}S`), get('noun', `${c}P`)] })), { h: 'Q', cells: [[], get('noun', 'QP')] }]);
    // у статей, размеченных по образцу, одушевлённость неизвестна (в теге слова точки): винительный множественного пуст
    noAcc = e.pos === 'noun' && !e.forms.some((x) => x.t === 'AP' || (x.t === 'AS' && !e.ptag.includes('..')));
  } else if (e.pos === 'adv') {
    add('degrees', ['form'], [
      { h: 'pos', cells: [get('none', 'P', '')] },
      { h: 'comp', cells: [get('none', 'C')] },
      { h: 'sup', cells: [get('none', 'S')] },
    ]);
  } else {
    add('one', ['form'], [{ h: 'form', cells: [get('none', '', '0', '1')] }]);
  }
  return { sections, other: uniq(e.forms.filter((x) => x.t === '?').map((x) => cellOf(x, 'none', refs))), noAcc };
}

/**
 * Какие записи слова показать таблицами. «Раздзел» записан дважды: как действие (без множнага ліку) и как часть книги.
 * Если все формы одной записи есть в другой, отдельная таблица ей не нужна, а полная встаёт на её место.
 * Строки словаря (`lines`) объединяются, а форма, которая хотя бы в одной записи есть в официальной норме, пометку
 * «1918» не получает.
 */
export function ownTables(entries: readonly DictEntry[]): DictEntry[] {
  // мужской и женский род, завершённый и незавершённый вид — разные слова, даже если формы совпали
  const kind = (e: DictEntry) => `${e.pos} ${e.pos === 'noun' ? e.ptag[5] : e.pos === 'verb' ? e.ptag.slice(2, 4) : ''}`;
  const sets = entries.map((e) => new Set(e.forms.map((f) => `${f.f}|${f.t}|${f.s}`)));
  const fuller = (b: number, a: number) => b !== a && kind(entries[a]!) === kind(entries[b]!) && [...sets[a]!].every((x) => sets[b]!.has(x)) && (sets[b]!.size > sets[a]!.size || b < a);
  const out = new Map<number, DictEntry>();
  entries.forEach((e, a) => {
    let at = a;
    for (let next = a; next >= 0; next = entries.findIndex((_, b) => fuller(b, at))) at = next;
    const have = out.get(at) ?? entries[at]!;
    const forms = have.forms.map((f) => (f.src !== 'gdb' && e.forms.some((x) => x.f === f.f && x.t === f.t && x.src === 'gdb') ? { ...f, src: 'gdb' as const } : f));
    out.set(at, { ...have, forms, lines: [...new Set([...have.lines, ...e.lines])].sort((x, y) => x - y) });
  });
  return [...out.values()];
}
