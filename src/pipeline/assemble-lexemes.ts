/**
 * Сборка словарных статей (лексем) по всему словарю тарашкевицы.
 *  1) Парадигма грамматической базы, чьи формы нашлись в словаре, становится лексемой: формы словаря
 *     получают тег и ударение ИМЕННО этой парадигмы (омографы не смешиваются).
 *  2) Форма могла совпасть с формой другого слова: «раздзела» стоит только в строке «разьдзець». Такие формы и целые
 *     статьи-призраки убираются: таблица слова состоит только из его форм (own-lines.ts).
 *  3) Формы тарашкевицы, которых нет в официальной норме, размечаются правилами учебника:
 *     Дав./Мес. мн. -ом/-ох (§ 22), Род. ед. -у (§ 25), Род. мн. -аў (§ 27, § 31), Род. ед. ж. р. -ае (§ 39) —
 *     только если форма стоит в строке этого же слова и подходит по ударению.
 *  4) Строки словаря без пары в грамматической базе — отдельные статьи. Если у слова тот же набор окончаний, что у
 *     размеченных слов (клясай, клясы, клясе… как касай, касы, касе), формы подписываются по их образцу
 *     (generated_by_rule); иначе часть речи неизвестна (needs_review).
 * Запуск: npm run lexemes
 */
import { readFileSync, createWriteStream, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';
import { canon } from '../core/text/normalize.ts';
import { baseCandidates } from '../core/convert/official-to-tarask.ts';
import { countVowels } from '../core/text/normalize.ts';
import { addPairStress, addSuffixStress } from './pair-stress.ts';
import { OwnLines, endStressed, lastVowel, stressInStem, stressOf } from './own-lines.ts';
import { bareStart, isReflexive, plainOf, shiftStress, soundTwins } from './twins.ts';
import { applyFix, fixTags, parseFixes } from './source-fixes.ts';
import { nw } from './novy-lists.ts';
import { isRegion, nameTable } from './name-lines.ts';

type GroupRow = [number, ...string[]];
interface Hit { pdg: number; tag: string; rule: string; stress: string }
interface LxForm { f: string; t: string; s: string; src: 'gdb' | 'rule' | 'dict' | 'model'; ref?: string }
interface Lexeme {
  id: string;
  lemma: string;
  pos: string;
  ptag: string;
  gdb?: number;
  gdbLemma?: string;
  lines: number[];
  forms: LxForm[];
  status: 'source' | 'generated_by_rule' | 'needs_review';
  why?: string[];
}

const groups: GroupRow[] = JSON.parse(readFileSync(resolve(P.build, 'dictionary/groups.json'), 'utf8'));
const lineForms = new Map<number, string[]>();
const formLines = new Map<string, number[]>();
/** Как форма записана в словаре: «Прага» (город) и «прага» (жажда) — разные строки. */
const rawForms = new Map<string, Set<string>>();
const rawLine = new Map<number, string[]>();
/** Первые слова строк: под ним группа записана в словаре (чаще всего это начальная форма). */
const lineBases = new Set<string>();
for (const g of groups) {
  const line = g[0];
  const fs = g.slice(1) as string[];
  lineForms.set(line, fs.map((x) => x.toLowerCase()));
  rawLine.set(line, fs);
  lineBases.add(fs[0]!.toLowerCase());
  for (const f of fs) {
    const k = f.toLowerCase();
    (rawForms.get(k) ?? rawForms.set(k, new Set()).get(k)!).add(f);
    const a = formLines.get(k);
    if (a) a.push(line);
    else formLines.set(k, [line]);
  }
}

const pdgInfo = new Map<number, { lemma: string; tag: string; total: number }>();
for (const l of readFileSync(resolve(P.build, 'gdb/paradigms.tsv'), 'utf8').split('\n')) {
  if (!l) continue;
  const [id, lemma, tag, , total] = l.split('\t');
  pdgInfo.set(Number(id), { lemma: lemma!, tag: tag!, total: Number(total) });
}

const byPdg = new Map<number, Array<{ form: string; tag: string; stress: string; rule: string }>>();
const formHasHit = new Set<string>();
for (const l of readFileSync(resolve(P.build, 'stress/forms-gdb.tsv'), 'utf8').split('\n').slice(1)) {
  if (!l) continue;
  const [form, , hitsStr] = l.split('\t');
  if (!form || !hitsStr) continue;
  formHasHit.add(form);
  for (const h of hitsStr.split(';')) {
    const [p, tag, rule, stress] = h.split(':');
    const pdg = Number(p);
    const arr = byPdg.get(pdg);
    const item = { form, tag: tag!, stress: stress ?? '', rule: rule! };
    if (arr) arr.push(item);
    else byPdg.set(pdg, [item]);
  }
}

function posOf(ptag: string): string {
  const c = ptag[0];
  return ({ N: 'noun', A: 'adj', P: 'participle', V: 'verb', R: 'adv', M: 'num', S: 'pron', C: 'conj', I: 'prep', E: 'part', Y: 'intj', Z: 'other', W: 'other' } as Record<string, string>)[c ?? ''] ?? 'other';
}
const LEMMA_TAGS: Record<string, string[]> = {
  // имя, которое склоняется как прымета (хворы, класная, марожанае, сутачныя), и слова без форм — тоже с тегом начальной формы
  noun: ['NS', 'NP', 'MNS', 'FNS', 'NNS', 'PNP', 'QP'], adj: ['MNS', 'NNS', 'FNS', 'PNP'], participle: ['MNS'], verb: ['0'], adv: ['P'],
  num: ['MNS', 'NNS', '0NS', 'NS', 'FNS', 'PNP', '0NP', 'MNP', 'NNP', 'FNP', '0'], pron: ['MNS', '0NS', 'NS', 'FNS', 'NNS', 'PNP', '0NP', '1'],
  conj: [''], prep: [''], part: [''], intj: [''], other: [''],
};

const lexemes: Lexeme[] = [];
const assigned = new Set<string>(); // «форма|строка», вошедшие хоть в одну статью
const mark = (f: string, lines: number[]) => {
  for (const l of formLines.get(f) ?? []) if (lines.includes(l)) assigned.add(`${f}|${l}`);
};

/** Написание леммы: у имён собственных — с заглавной, у остальных слов — со строчной, если такая запись есть. */
function shown(form: string, proper: boolean): string {
  const all = [...(rawForms.get(form) ?? [form])];
  return all.find((x) => (x !== form) === proper) ?? all[0]!;
}
const shownIn = (line: number, form: string): string => rawLine.get(line)!.find((x) => x.toLowerCase() === form) ?? form;
/** Начальная форма, строки и пометы статьи — по её формам. */
function describe(pdg: number, forms: LxForm[]): Lexeme {
  const info = pdgInfo.get(pdg)!;
  const pos = posOf(info.tag);
  // лемма: форма с тегом начальной формы; иначе — конвертированная лемма грамматической базы
  let lemma = '';
  for (const t of LEMMA_TAGS[pos] ?? []) {
    // «дзіця» и «дзіцё» — обе формы Наз. ед.; начальная та, под которой слово записано в словаре
    const hits = forms.filter((x) => x.t === t);
    const bases = hits.filter((x) => lineBases.has(x.f));
    // у предлога несколько видов — начальный тот, что в грамматической базе: «ад», а не «ада», «з», а не «са», «каля», а не «ля»
    const hit = pos === 'prep'
      ? bases.find((x) => x.f === info.lemma.replace(/\+/g, '')) ?? bases[0] ?? hits[0]
      : (pos === 'noun' ? bases.find((x) => /[яа]$/.test(x.f)) : undefined) ?? bases[0] ?? hits[0];
    if (hit) {
      lemma = hit.f;
      break;
    }
  }
  const why: string[] = [];
  if (!lemma) {
    const cand = baseCandidates(info.lemma).map((c) => canon(c.text)).find((c) => formLines.has(c));
    lemma = cand ?? baseCandidates(info.lemma)[0]?.text ?? info.lemma.replace(/\+/g, '');
    why.push(cand ? 'лемма найдена конвертацией' : 'начальной формы нет в словаре');
  }
  const lines = [...new Set(forms.flatMap((x) => formLines.get(x.f) ?? []))].sort((a, b) => a - b);
  const lx: Lexeme = { id: `g${pdg}`, lemma: shown(lemma, info.tag.startsWith('NP')), pos, ptag: info.tag, gdb: pdg, gdbLemma: info.lemma, lines, forms, status: 'source' };
  if (forms.some((x) => x.ref === 'loan')) why.push('написание сопоставлено правилами заимствований');
  // «кляс» — только Р. мн. слова «кляса»: официальное имя мужского рода в словаре тарашкевицы не записано
  if (pos === 'noun' && info.tag[5] === 'M' && !lineBases.has(lemma) && lines.some((n) => {
    const b = lineForms.get(n)![0]!;
    return /[ая]$/.test(b) && forms.some((x) => x.f === b && x.t === 'GS') && lineForms.get(n)!.includes(`${b}й`);
  })) why.push('начальная форма отдельно в словаре не записана');
  if (why.length) {
    lx.status = 'needs_review';
    lx.why = why;
  }
  return lx;
}
const handText = readFileSync(resolve(P.curated, 'dict-forms.txt'), 'utf8');
/** Статьи грамматической базы, убранные вручную: «- g1175879 літар : причина». */
const byHand = new Map(handText.split(/\r?\n/).flatMap((l): Array<[number, string]> => {
  const m = /^-\s*g(\d+)\s+([\p{L}’]+)\s*:/u.exec(l);
  return m ? [[Number(m[1]), m[2]!]] : [];
}));
/** Описки источника, исправленные вручную: «= g1071696 месны : месным -MAS». */
const { fixes, errors: handErrors } = parseFixes(handText);
let retagged = 0;
for (const [pdg, found] of byPdg) {
  const info = pdgInfo.get(pdg);
  if (!info || byHand.has(pdg)) continue;
  const fix = fixes.get(`g${pdg}`);
  if (fix?.ptag) info.tag = fix.ptag;
  let all = fixTags(info.tag, found);
  if (fix) {
    const done = applyFix(all, fix, (form, listed) => nw(form) === listed);
    all = done.items;
    handErrors.push(...done.errors);
    fixes.delete(`g${pdg}`);
  }
  if (all.length !== found.length || all.some((x, i) => x.tag !== found[i]!.tag)) retagged++;
  // «палон», «дактыль» записаны в источнике ніякім родам; на согласную заканчивается только мужчынскі
  if (/^N....N1$/.test(info.tag) && all.some((x) => x.tag === 'NS') && all.every((x) => x.tag !== 'NS' || /[бвгґджзйклмнпрстўфхцчшь]$/.test(x.form))) info.tag = `${info.tag.slice(0, 5)}M1`;
  // «ладуйце» среди форм глагола «ладавацца» — описка источника: возвратному глаголу принадлежит «ладуйцеся»
  const items = !/^V..R/.test(info.tag) ? all : all.flatMap((x) => (isReflexive(x.form) ? [x] : formLines.has(`${x.form}ся`) ? [{ ...x, form: `${x.form}ся` }] : []));
  if (!items.length) continue;
  lexemes.push(describe(pdg, items.map((x) => ({ f: x.form, t: x.tag, s: x.stress, src: 'gdb' as const, ...(x.rule === 'l' ? { ref: 'loan' } : {}) }))));
}

for (const [id, fix] of fixes) if (id[0] === 'g') handErrors.push(`${fix.at}: слова ${id} «${fix.word}» в грамматической базе нет`);
if (handErrors.length) throw new Error(`Ошибки в dict-forms.txt:\n${handErrors.join('\n')}`);

/** Формы строки, если в ней нет ничего другого: «Антоні, Антонія» или одно «Юры». */
const lineWith = (first: string, gen: string): number | undefined => (formLines.get(first) ?? []).find((l) => {
  const fs = lineForms.get(l)!;
  return fs[0] === first && fs.length <= 2 && fs.every((f) => f === first || f === gen);
});
// имена на -ый, -ій записаны в словаре и без «й»: Юры (Юрый), Антоні, Георгі, вікары
const restored = { names: 0, bases: 0, adjectives: 0 };
for (const [i, lx] of lexemes.entries()) {
  if (lx.pos !== 'noun' || !/[ыі]й$/.test(lx.gdbLemma!)) continue;
  const gen = lx.forms.find((x) => x.t === 'GS' && /[ыі]я$/.test(x.f));
  if (!gen) continue;
  const start = gen.f.slice(0, -1);
  if (lx.forms.some((x) => x.f === start && x.t === 'NS') || lineWith(start, gen.f) === undefined) continue;
  lexemes[i] = describe(lx.gdb!, [...lx.forms, { f: start, t: 'NS', s: gen.s, src: 'rule' }]);
  restored.names++;
}
// «туфель» по-тарашкевицки «туфаль»: эта форма записана отдельной строкой, а «туфля, туфлем, туфлю…» — своей
for (const [i, lx] of lexemes.entries()) {
  if (lx.pos !== 'noun' || lx.ptag[5] !== 'M' || !/[её]ль$/.test(lx.gdbLemma!) || lx.forms.some((x) => x.t === 'NS')) continue;
  const gen = lx.forms.find((x) => x.t === 'GS' && /ля$/.test(x.f));
  const start = gen && `${gen.f.slice(0, -2)}аль`;
  if (!start || !formLines.get(start)?.some((l) => lineForms.get(l)!.length === 1)) continue;
  lexemes[i] = describe(lx.gdb!, [...lx.forms, ...(lx.ptag[2] === 'A' ? ['NS'] : ['NS', 'AS']).map((t): LxForm => ({ f: start, t, s: gen.s, src: 'rule' }))]);
  restored.bases++;
}
// у «азойская» (эра) в официальной норме только жаночы род, а в словаре вся прымета: азойскі, азойскага, азойскаму…
for (const lx of lexemes) {
  if (lx.pos !== 'adj' || lx.ptag.endsWith('0') || lx.forms.some((x) => x.t === 'MNS')) continue;
  const line = lx.lines.find((l) => {
    const fs = lineForms.get(l)!;
    return /[ыі]$/.test(fs[0]!) && fs.length > 8 && (lx.forms.every((x) => fs.includes(x.f)) || fs.filter((f) => lx.forms.some((x) => x.f === f)).length * 2 >= fs.length);
  });
  if (line === undefined) continue;
  const s = new Set(lx.forms.map((x) => x.s));
  const base = lineForms.get(line)![0]!;
  if (s.size !== 1) continue;
  for (const t of ['MNS', 'MAS']) lx.forms.push({ f: base, t, s: [...s][0]!, src: 'model' });
  lx.lemma = shownIn(line, base);
  if (lx.ptag[1] === 'P') lx.ptag = `AR${lx.ptag.slice(2)}`;
  restored.adjectives++;
}

// --- чужие формы ---
const nameLines = new Set([...rawLine].filter(([, fs]) => fs[0]![0] !== fs[0]![0]!.toLowerCase()).map(([line]) => line));
const own = new OwnLines(lexemes, lineForms, formLines, nameLines);
const cleaned = { ghosts: 0, guesses: 0, forms: 0, gs: 0, absent: 0, stray: 0, unwritten: 0 };
const removed: string[] = [];
{
  const drop = new Set<Lexeme>();
  for (const lx of lexemes) {
    const ghost = own.isGhost(lx, pdgInfo.get(lx.gdb!)!.total);
    if (!ghost && !own.isWrongGuess(lx)) continue;
    drop.add(lx);
    cleaned[ghost ? 'ghosts' : 'guesses']++;
    removed.push(`${ghost ? 'нет в словаре' : 'догадка'}\t${lx.id}\t${lx.lemma}\t${lx.ptag}\t${[...new Set(lx.forms.map((x) => x.f))].join(' ')}`);
  }
  for (const lx of drop) own.remove(lx);
  let n = 0;
  for (const lx of lexemes) if (!drop.has(lx)) lexemes[n++] = lx;
  lexemes.length = n;
}
/** Слова, которых в словаре нет: начальная форма не записана, а все формы — чужие. */
function dropUnattested(lines: OwnLines): void {
  const drop = new Set(lexemes.filter((lx) => lx.gdb !== undefined && lines.isUnattested(lx)));
  for (const lx of drop) {
    lines.remove(lx);
    removed.push(`слово не записано\t${lx.id}\t${lx.lemma}\t${lx.ptag}\t${[...new Set(lx.forms.map((x) => x.f))].join(' ')}`);
  }
  cleaned.absent += drop.size;
  let n = 0;
  for (const lx of lexemes) if (!drop.has(lx)) lexemes[n++] = lx;
  lexemes.length = n;
}
/** Слова без начальной формы, о которых словарь ничего не говорит: их формы — из чужих строк. */
function dropStray(lines: OwnLines): void {
  const drop = new Set(lexemes.filter((lx) => lx.gdb !== undefined && lines.isStray(lx)));
  for (const lx of drop) {
    lines.remove(lx);
    removed.push(`без начальной формы\t${lx.id}\t${lx.lemma}\t${lx.ptag}\t${[...new Set(lx.forms.map((x) => x.f))].join(' ')}`);
  }
  cleaned.stray += drop.size;
  let n = 0;
  for (const lx of lexemes) if (!drop.has(lx)) lexemes[n++] = lx;
  lexemes.length = n;
}
/** Слова, чья начальная форма — на деле форма другого слова: «адсадка» от «адсадак», «выбег» от «выбегчы». */
function dropUnwritten(lines: OwnLines): void {
  const drop = new Set(lexemes.filter((lx) => lx.gdb !== undefined && lines.isUnwritten(lx)));
  const plural = new Map<Lexeme, LxForm[]>();
  for (const lx of drop) {
    removed.push(`строка другого слова\t${lx.id}\t${lx.lemma}\t${lx.ptag}\t${[...new Set(lx.forms.map((x) => x.f))].join(' ')}`);
    // «грамада́, грамадо́й, грама́ды, грама́дам…» — одно слово: в официальной норме адзіночны и множны лік в разных статьях
    const twin = lines.writtenTwin(lx) as Lexeme | undefined;
    if (!twin || drop.has(twin)) continue;
    const have = new Set(twin.forms.map((x) => x.t));
    const add = lx.forms.filter((x) => /^[NGDIL]P$/.test(x.t) && !have.has(x.t)).flatMap((x) => (x.t === (twin.ptag[2] === 'A' ? 'GP' : 'NP') ? [x, { ...x, t: 'AP' }] : [x]));
    if (add.length) plural.set(twin, [...(plural.get(twin) ?? []), ...add]);
  }
  for (const lx of drop) lines.remove(lx);
  cleaned.unwritten += drop.size;
  let n = 0;
  for (const lx of lexemes) if (!drop.has(lx)) lexemes[n++] = lx;
  lexemes.length = n;
  for (const [twin, add] of plural) {
    lines.remove(twin);
    twin.forms.push(...add.filter((x, i) => add.findIndex((y) => y.f === x.f && y.t === x.t) === i));
    twin.lines = [...new Set(twin.forms.flatMap((x) => formLines.get(x.f) ?? []))].sort((a, b) => a - b);
    lines.add(twin);
  }
}
dropUnattested(own);
dropStray(own);
dropUnwritten(own);
for (const [i, lx] of lexemes.entries()) {
  const bad = own.wrongForms(lx);
  cleaned.forms += bad.size;
  // § 25: у предметов Родны на -а («раздзела») есть только в чужой строке, а своя строка даёт -у («разьдзелу»)
  if (lx.pos === 'noun' && lx.ptag[5] === 'M' && lx.ptag[2] !== 'A' && lx.forms.some((x) => x.t === 'DS' && /[ую]$/.test(x.f) && own.stands(lx, x.f))) {
    for (const x of lx.forms) {
      if (x.t !== 'GS' || !/[ая]$/.test(x.f) || own.stands(lx, x.f)) continue;
      bad.add(x.f);
      cleaned.gs++;
    }
  }
  if (!bad.size) continue;
  removed.push(`форма\t${lx.id}\t${lx.lemma}\t${lx.ptag}\t${[...bad].join(' ')}`);
  const clean = describe(lx.gdb!, lx.forms.filter((x) => !bad.has(x.f)));
  own.remove(lx);
  own.add(clean);
  lexemes[i] = clean;
}

// --- правила тарашкевицы для форм, которых нет в официальной норме ---
const ruleStats = { dpOm: 0, lpOh: 0, gsU: 0, gsA: 0, gpAu: 0, fgsAe: 0, v2plYo: 0, loanUpgraded: 0, restLexemes: 0, instr: 0 };
/** Начальная форма → все её формы с пометой «Родны ед.»: у «каштан» (плод) — каштана, у «каштан» (дерево) — каштану. */
const genitives = new Map<string, Set<string>>();
/** Строка → все слова, чьи формы в ней есть. */
const usersOf = new Map<number, Lexeme[]>();
for (const lx of lexemes) if (lx.pos === 'noun') for (const l of lx.lines) (usersOf.get(l) ?? usersOf.set(l, []).get(l)!).push(lx);
for (const lx of lexemes) if (lx.pos === 'noun') for (const x of lx.forms) if (x.t === 'GS') (genitives.get(lx.lemma.toLowerCase()) ?? genitives.set(lx.lemma.toLowerCase(), new Set()).get(lx.lemma.toLowerCase())!).add(x.f);
for (const lx of lexemes) {
  const has = (t: string) => lx.forms.some((x) => x.t === t);
  const add = (f: string, t: string, s: string, ref: string) => {
    if (!lx.forms.some((x) => x.f === f && x.t === t)) lx.forms.push({ f, t, s, src: 'rule', ref });
  };
  /** Окончание с «о» ударное: оно ударное и в официальной норме, либо ударения мы не знаем — тогда смотрим на другие формы. */
  const atEnd = (x: LxForm) => endStressed(x.f, stressOf(x.f, x.s)) || (!stressOf(x.f, x.s) && !lx.forms.some((y) => y.t === x.t && y !== x && y.s && !endStressed(y.f, y.s)));
  /** Или в строке нет другого слова с ударным окончанием: «штабэлёў» — только от «штабэль», а «замком» — от «замо́к», не от «за́мак». */
  const alone = (x: LxForm, v: string) => (formLines.get(v) ?? []).filter((l) => own.owns(lx, l)).every((l) => !(usersOf.get(l) ?? []).some((y) => y !== lx && y.pos === 'noun' && y.lemma !== lx.lemma && y.forms.some((f) => f.f === x.f && f.t === x.t && endStressed(f.f, stressOf(f.f, f.s)))));
  if (lx.pos === 'noun') {
    for (const x of [...lx.forms]) {
      // § 22: сталам → сталом, сталах → сталох: вариант только ударного окончания, буква «о» без ударения не пишется
      if (!((x.t === 'DP' && /[ая]м$/.test(x.f)) || (x.t === 'LP' && /[ая]х$/.test(x.f)))) continue;
      const v = x.f.slice(0, -2) + (x.f.at(-2) === 'я' ? 'ё' : 'о') + x.f.slice(-1);
      if (!own.together(x.f, v) || !own.stands(lx, v) || !(atEnd(x) || alone(x, v))) continue;
      add(v, x.t, lastVowel(v), 'NOUN-09 (вариант)');
      if (x.t === 'DP') ruleStats.dpOm++;
      else ruleStats.lpOh++;
    }
    // § 25: Род. ед. м. р. на -у у предметов, когда официального -а в строке слова нет (заводу)
    if (lx.ptag[5] === 'M' && lx.ptag[2] !== 'A' && !has('GS')) {
      const ds = lx.forms.find((x) => x.t === 'DS' && /[ую]$/.test(x.f) && own.stands(lx, x.f));
      if (ds) { add(ds.f, 'GS', ds.s, 'NOUN-13'); ruleStats.gsU++; }
    }
    // «бінт, бінта, бінту»: форма на -а в строке предмета — только Родны; официальная норма даёт «бінту», словарь — и «бінта»
    if (lx.ptag.endsWith('M1') && lx.ptag[2] !== 'A' && lx.ptag[4] !== 'P') {
      for (const ds of lx.forms.filter((x) => x.t === 'DS' && /[ую]$/.test(x.f))) {
        const v = ds.f.slice(0, -1) + (ds.f.endsWith('ю') ? 'я' : 'а');
        // или строка этой формой открывается: «пака, пакам, пакоў…» при отдельно записанном «пак»
        const line = (formLines.get(v) ?? []).find((l) => (own.isBase(lx, l) || (lineForms.get(l)![0] === v && !lineForms.get(l)!.includes(`${v}й`) && own.owns(lx, l))) && lineForms.get(l)!.includes(ds.f));
        if (line === undefined || genitives.get(lx.lemma.toLowerCase())?.has(v) || lx.forms.some((x) => x.f === v)) continue;
        add(v, 'GS', ds.s, 'NOUN-13 (вариант)');
        ruleStats.gsA++;
      }
    }
    // §§ 27, 31, 35: Род. мн. на -аў/-яў рядом с нулевым окончанием (моў — моваў) или вместо него; -оў/-ёў — под ударением
    for (const np of lx.forms.filter((x) => x.t === 'NP' || x.t === 'QP')) {
      const stem = np.f.replace(/(?<=[ая]н)е$|[ыі]$/, '');
      const s = stressOf(np.f, np.s);
      for (const end of ['аў', 'яў', 'оў', 'ёў']) {
        const v = stem + end;
        if (lx.forms.some((x) => x.f === v && x.t === 'GP') || !own.stands(lx, v)) continue;
        const hard = end[0] === 'о' || end[0] === 'ё';
        const onStem = stressInStem(stem, s);
        if (!(hard ? atEnd(np) : onStem) && !alone(np, v)) continue;
        // «платаў» — от «плат», а не от «плот» (платы́ — плато́ў): без ударения на основе форма должна стоять в строке самого слова
        if (!hard && !onStem && s && !(formLines.get(v) ?? []).some((l) => own.isBase(lx, l) || (lineForms.get(l)![0] === np.f && !(usersOf.get(l) ?? []).some((y) => y !== lx && own.isBase(y, l))))) continue;
        add(v, 'GP', hard ? lastVowel(v) : onStem ? s : '', 'NOUN-20/29/33');
        ruleStats.gpAu++;
      }
    }
  }
  if (lx.pos === 'verb') {
    // 2 мн. под ударением: несяце́ — несяцё (вариант словаря; ср. 1918 «нясіцё», § 72, § 96)
    for (const x of [...lx.forms]) {
      if ((x.t === 'R2P' || x.t === 'F2P') && /це(ся)?$/.test(x.f)) {
        const v = x.f.replace(/це(ся)?$/, (m) => (m === 'цеся' ? 'цёся' : 'цё'));
        if (own.together(x.f, v)) { add(v, x.t, String(countVowels(v.slice(0, v.lastIndexOf('ё') + 1))), 'ORTH-11 (вариант)'); ruleStats.v2plYo++; }
      }
    }
  }
  // § 39: Род. ед. ж. р. примет на -ае/-яе (основная форма учебника) рядом с -ай/-яй
  if (lx.pos === 'adj' || lx.pos === 'participle' || lx.pos === 'pron' || lx.pos === 'num') {
    for (const x of [...lx.forms]) {
      if (x.t === 'FGS' && /[ая]й$/.test(x.f)) {
        const v = x.f.slice(0, -1) + 'е';
        // «глушцовае» — от прыметы «глушцовы», а не от притяжательного «глушцоў»
        if (own.together(x.f, v) && own.stands(lx, v)) { add(v, 'FGS', x.s, 'ADJ-03'); ruleStats.fgsAe++; }
      }
    }
  }
  for (const x of lx.forms) mark(x.f, lx.lines);
}

// --- оставшиеся формы строк словаря ---
/** Слова, которым строка принадлежит, а не все, чьи формы в ней случайно встретились. */
const lineOwners = new Map<number, Lexeme[]>();
/** Все слова, чьи формы встретились в строке. */
const lineUsers = new Map<number, Lexeme[]>();
for (const lx of lexemes) for (const l of lx.lines) {
  (lineUsers.get(l) ?? lineUsers.set(l, []).get(l)!).push(lx);
  if (!own.owns(lx, l)) continue;
  const a = lineOwners.get(l);
  if (a) a.push(lx);
  else lineOwners.set(l, [lx]);
}
// --- образцы: у каких размеченных слов такой же набор окончаний ---
/** Набор окончаний строки: первое слово и все формы относительно общей основы. */
function endings(fs: readonly string[]): { stem: string; sig: string } {
  let stem = fs[0]!;
  for (const f of fs) {
    let i = 0;
    while (i < stem.length && i < f.length && stem[i] === f[i]) i++;
    stem = stem.slice(0, i);
  }
  return { stem, sig: `${fs[0]!.slice(stem.length)}|${fs.map((f) => f.slice(stem.length)).sort().join(',')}` };
}
/** Прыслоўе в строке прыметы (сымбалічны — сымбалічна) или краткая форма причастия (выкананы — выканана). */
const shortForm = (fs: readonly string[]): string | undefined => (fs.length > 11 && /[ыі]$/.test(fs[0]!) ? fs.find((f) => f === fs[0]!.slice(0, -1) + 'а') : undefined);
/** Форма без приставного звука, если и она есть в строке: «ўзгараньне» рядом с «узгараньне», «імхі» рядом с «мхі». */
const plainIn = (f: string, fs: readonly string[]): string => (fs.includes(bareStart(f)) ? bareStart(f) : f);
/** Формы строки для сравнения окончаний: варианты с приставным звуком не считаются, форма прыметы на -а — отдельно. */
function core(fs: readonly string[]): string[] {
  const short = shortForm(fs);
  const list = [...new Set(fs.map((f) => plainIn(f, fs)))];
  return short ? list.filter((f) => f !== plainIn(short, fs)) : list;
}
/**
 * Формы второго слова строки: «вяну… завяну…», «ґрунтоўны… неґрунтоўны…» — то же слово с приставкой или без неё.
 * А «езьдзіць, ежджу» — одно слово, хотя его начало и меняется.
 */
function secondIn(start: string, fs: readonly string[]): string[] {
  const headOf = (f: string) => bareStart(f).slice(0, 2);
  const head = headOf(start);
  const first = fs.filter((f) => headOf(f) === head).map(bareStart);
  if (!first.length || first.length === fs.length) return [];
  const others = new Set<string>();
  // «неўсяедны» — «не» и «усяедны»: после гласной у пишется как ў
  const ends = (long: string, short: string) => short.length >= 3 && long.length > short.length && (long.endsWith(short) || (short[0] === 'у' && long.endsWith(`ў${short.slice(1)}`)));
  for (const f of fs) {
    if (headOf(f) === head || others.has(headOf(f))) continue;
    const b = bareStart(f);
    if (first.some((g) => ends(b, g) || ends(g, b))) others.add(headOf(f));
  }
  return fs.filter((f) => others.has(headOf(f)));
}
/** Формы строки, которые относятся ко второму слову, а не к этой статье: ни одна из них в ней не подписана. */
function alienTo(x: Lexeme, fs: readonly string[]): string[] {
  const other = secondIn(x.lemma.toLowerCase(), fs);
  return other.some((f) => x.forms.some((y) => y.f === f && y.t !== '?')) ? [] : other;
}
/** Часть строки, которая относится к слову: у глагола — обычные формы или возвратные; если слов два — только его. */
const partOf = (x: Lexeme, fs: readonly string[]): readonly string[] => {
  const back = isReflexive(x.lemma.toLowerCase());
  const list = x.pos === 'verb' ? fs.filter((f) => isReflexive(f) === back) : fs;
  const other = alienTo(x, list);
  return other.length ? list.filter((f) => !other.includes(f)) : list;
};
/** «Арганізаваць» бывает обоих видов: в официальной норме это две статьи с одной начальной формой. */
const otherAspect = (x: Lexeme, line: number): Lexeme | undefined =>
  x.pos === 'verb' ? lineOwners.get(line)!.find((y) => y.pos === 'verb' && y.lemma === x.lemma && y.ptag[2] !== x.ptag[2]) : undefined;
interface Model { pos: string; ptag: string; tags: Map<string, string[]> }
/** Голоса размеченных слов: часть речи с родом → сколько слов и сколько раз у окончания встретился тег. */
interface Votes { n: number; ptags: Map<string, number>; tags: Map<string, number> }
const votes = new Map<string, Map<string, Votes>>();
/** У имён людей и мест свои образцы (Іван, Менск), у остальных слов — свои. */
const isName = (line: number) => nameLines.has(line);
const AGREE = 0.9;
/**
 * Причастия и порядковые числительные (шосты) склоняются и подписаны как прыметы; «мамін», «бацькаў» — по-своему.
 * У глаголов образец зависит от вида: «чытаю» — настоящее время, «прачытаю» — будущее.
 * Слово, у которого в словаре только множественное число, — образец для «каляды», какого бы рода оно ни было.
 */
function kindOf(x: Lexeme): string {
  const start = x.lemma.toLowerCase();
  const onlyPlural = x.forms.some((y) => y.f === start && y.t === 'NP') && !x.forms.some((y) => y.f === start && y.t === 'NS');
  if (x.pos === 'noun') return `noun|${onlyPlural ? 'P7' : `${x.ptag[5]}${x.ptag[6]}`}`;
  if (x.pos === 'verb') return `verb|${x.ptag[2]}`;
  if (x.pos === 'adj') return /[ыі]$/.test(x.lemma) ? 'adj|' : /[ўн]$/.test(x.lemma) ? 'poss|' : '-|';
  return x.pos === 'participle' || (x.pos === 'num' && x.ptag.startsWith('MAO')) ? 'adj|' : `${x.pos}|`;
}
/** Чем открывается строка (или её часть): начальной формой — пусто; «гапака, гапакам…» (у «гапак» две строки) — тегом первой формы. */
const opensWith = (x: Lexeme, first: string): string[] => {
  if (x.pos === 'verb' || bareStart(first) === bareStart(x.lemma.toLowerCase())) return [''];
  return [...new Set(x.forms.filter((y) => y.f === first && y.t !== '?').map((y) => `#${y.t === 'QP' ? 'NP' : y.t}`))];
};
for (const [line, owners] of lineOwners) {
  const voted = new Set<string>();
  for (const lx of owners) {
    const fs = core(partOf(lx, lineForms.get(line)!));
    if (fs.length < 3) continue;
    const { stem, sig } = endings(fs);
    const pair = otherAspect(lx, line);
    const kind = pair ? 'verb|2' : kindOf(lx);
    const list = pair ? [...lx.forms, ...pair.forms] : lx.forms;
    if (kind === '-|' || voted.has(`${kind} ${sig}`) || lx.status === 'needs_review' || pair?.status === 'needs_review' || fs.some((f) => !list.some((x) => x.f === f))) continue;
    voted.add(`${kind} ${sig}`); // «замок» и «замок» в одной строке — один голос
    const here = new Set(list.filter((x) => fs.includes(x.f) && (kind !== 'noun|P7' || /P$/.test(x.t))).map((y) => `${y.f.slice(stem.length)}:${y.t === 'QP' ? 'NP' : y.t}`));
    for (const k of opensWith(lx, fs[0]!).flatMap((h) => [`${sig}${h}`, `${isName(line) ? 'P' : 'C'}${sig}${h}`])) {
      const kinds = votes.get(k) ?? votes.set(k, new Map()).get(k)!;
      const v = kinds.get(kind) ?? kinds.set(kind, { n: 0, ptags: new Map(), tags: new Map() }).get(kind)!;
      v.n++;
      v.ptags.set(lx.ptag, (v.ptags.get(lx.ptag) ?? 0) + 1);
      for (const x of here) v.tags.set(x, (v.tags.get(x) ?? 0) + 1);
    }
  }
}
/** Теги окончания: какая доля слов образца так подписана. */
const shares = (v: Votes, e: string): Array<[string, number]> => [...v.tags].filter(([k]) => k.slice(0, k.lastIndexOf(':')) === e).map(([k, n]) => [k.slice(k.lastIndexOf(':') + 1), n / v.n]);
/** Теги, которые у этого окончания встречаются у слов образца хотя бы изредка. */
const possible = (v: Votes, e: string): string[] => shares(v, e).filter(([, n]) => n >= 0.05).map(([t]) => t);
/** Теги, которые у этого окончания стоят почти у всех слов образца. */
const agreed = (v: Votes, e: string): string[] => shares(v, e).filter(([, n]) => n >= AGREE).map(([t]) => t);
/** Голоса глаголов обоих видов вместе: подпишется только то, что от вида не зависит, — прошедшее, загад, начальная форма. */
function verbVotes(key: string): Votes | undefined {
  let sum: Votes | undefined;
  for (const [kind, v] of votes.get(key) ?? []) {
    if (!kind.startsWith('verb|')) continue;
    sum ??= { n: 0, ptags: new Map(), tags: new Map() };
    sum.n += v.n;
    for (const [from, to] of [[v.ptags, sum.ptags], [v.tags, sum.tags]] as const) for (const [x, n] of from) to.set(x, (to.get(x) ?? 0) + n);
  }
  return sum;
}
/** Лицо и число по голосам обоих видов: у незакончанага глагола это цяперашні час, у закончанага — будучы. */
function personOf(v: Votes, e: string, aspect: string): string[] {
  const sum = new Map<string, number>();
  for (const [t, n] of shares(v, e)) if (/^[RF]\d[SP]$/.test(t)) sum.set(t.slice(1), (sum.get(t.slice(1)) ?? 0) + n);
  return aspect === 'M' || aspect === 'P' ? [...sum].filter(([, n]) => n >= AGREE).map(([t]) => `${aspect === 'M' ? 'R' : 'F'}${t}`) : [];
}
const modelCache = new Map<string, Model | null>();
function modelFor(key: string, fs: readonly string[], stem: string): Model | null {
  const ready = modelCache.get(key);
  if (ready !== undefined) return ready;
  // вид нового глагола неизвестен: складываем голоса
  const verbs = verbVotes(key);
  const kinds: Array<[string, Votes]> = [...(verbs ? [['verb|', verbs] as [string, Votes]] : []), ...[...(votes.get(key) ?? [])].filter(([kind]) => !kind.startsWith('verb|'))].sort((x, y) => y[1].n - x[1].n);
  const total = kinds.reduce((sum, [, v]) => sum + v.n, 0);
  let model: Model | null = null;
  const top = kinds[0];
  if (top && top[1].n >= 3 && top[1].n / total >= AGREE) {
    const [kind, v] = top;
    // живое это или нет, по окончаниям не видно — Вінавальны множнага (а у мужского рода и адзіночнага) не подписываем
    const unsure = kind.startsWith('noun|') ? (t: string) => t === 'AP' || t === 'PAP' || (t === 'AS' && kind === 'noun|M1') || (t === 'MAS' && kind === 'noun|S5') : () => false;
    const tags = new Map(fs.map((f): [string, string[]] => {
      const e = f.slice(stem.length);
      const sure = agreed(v, e).filter((t) => !unsure(t));
      if (sure.length || kind !== 'verb|') return [e, sure];
      // личная форма глагола, у которого неизвестен вид: «настоящее» и «будущее» не различить — честно оставляем без подписи
      const personal = shares(v, e).filter(([t]) => /^[RF]\d[SP]$/.test(t)).reduce((sum, [, n]) => sum + n, 0);
      return [e, personal >= AGREE ? ['?'] : []];
    }));
    // каждая форма должна быть понятна, иначе образец не годится
    if ([...tags.values()].every((t) => t.length)) {
      let ptag = [...v.ptags].sort((x, y) => y[1] - x[1])[0]![0];
      if (kind === 'verb|') {
        const all = [...tags.values()].flat();
        const [now, later] = [all.some((t) => /^R/.test(t)), all.some((t) => /^F|^PG$/.test(t))];
        ptag = `V.${now && later ? 'B' : now ? 'M' : later ? 'P' : '.'}${ptag.slice(3)}`;
      }
      model = { pos: kind.split('|')[0]!, ptag, tags };
    }
  }
  modelCache.set(key, model);
  return model;
}
/** Образец для набора форм: не меньше трёх слов с теми же окончаниями, и почти все они одной части речи и рода. */
function modelOf(line: number, all: readonly string[] = lineForms.get(line)!): { stem: string; model: Model } | null {
  const fs = core(all);
  const { stem, sig } = endings(fs);
  const model = modelFor(`${isName(line) ? 'P' : 'C'}${sig}`, fs, stem) ?? modelFor(sig, fs, stem);
  if (!model) return null;
  // фамилии (Быкаў, Гартны) похожи на прыметы, но склоняются по-своему: у них нет среднего рода — таблицу не выдумываем
  if (isName(line) && ((model.pos === 'poss' && !fs.some((f) => f.endsWith('ага'))) || (model.pos === 'adj' && !fs.some((f) => /[ая]е$/.test(f))))) return null;
  // «Рахуба, Рахубам, Рахубу» без «Рахубы»: по этим формам не видно, ніякі это род или мужская фамилия
  if (isName(line) && model.ptag.endsWith('N1') && /[бгджзкмпрстфхцчш]а$/.test(fs[0]!) && !isRegion(fs[0]!)) return null;
  // одушевлённость неизвестна: в теге слова точки
  const ptag = model.pos === 'noun' ? `N${isName(line) ? 'P' : 'C'}..N${model.ptag.slice(5)}` : model.pos === 'adj' ? 'ARP' : model.ptag;
  return { stem, model: { ...model, pos: model.pos === 'poss' ? 'adj' : model.pos, ptag } };
}
const analogy = { articles: 0, forms: 0, adverbs: 0, twins: 0, second: 0, back: 0, plurals: 0, split: 0 };
const WHY_NEW = 'нет пары в грамматической базе: часть речи, теги и ударение неизвестны';
const WHY_MODEL = 'нет пары в грамматической базе: формы подписаны по образцу слов с такими же окончаниями';
const WHY_BARE = 'есть формы словаря без тега';
/** Статья по образцу. Ударение — только если у этих же форм в других статьях оно известно и везде на одной гласной. */
function articleByModel(line: number, id: string, fs: readonly string[] = lineForms.get(line)!): Lexeme | null {
  if (fs.length < 3) return null;
  const m = modelOf(line, fs);
  if (!m) return null;
  // ударение берём только у «двойника» — статьи той же части речи, где есть хотя бы половина этих форм (кляс → кляса)
  const twins = (lineOwners.get(line) ?? []).filter((lx) => lx.pos === m.model.pos && fs.filter((f) => lx.forms.some((x) => x.f === f)).length * 2 >= fs.length);
  const known = new Set(twins.flatMap((lx) => lx.forms.filter((x) => fs.includes(x.f) && x.s).map((x) => x.s)));
  const s = known.size === 1 ? [...known][0]! : '';
  analogy.articles++;
  const short = shortForm(fs);
  const isShort = (f: string) => !!short && plainIn(f, fs) === plainIn(short, fs);
  const forms: LxForm[] = fs.filter((f) => !isShort(f)).flatMap((f) => m.model.tags.get(plainIn(f, fs).slice(m.stem.length))!.map((t): LxForm => (t === '?' ? { f, t, s: '', src: 'dict' } : { f, t, s, src: 'model' })));
  let { pos, ptag } = m.model;
  let adverb: Lexeme | null = null;
  if (pos === 'verb' && !aspectShown(forms)) {
    ptag = `V..${ptag.slice(3)}`;
    for (const x of forms) if (/^[RF]\d[SP]$/.test(x.t)) Object.assign(x, { t: '?', s: '', src: 'dict' });
  }
  if (short && pos === 'adj') {
    // «выканана» — форма причастия, а «сымбалічна» — самостоятельное слово, прыслоўе
    if (PARTICIPLE.test(fs[0]!)) {
      for (const f of fs.filter(isShort)) forms.push({ f, t: 'R', s, src: 'model' });
      [pos, ptag] = ['participle', 'PPPP'];
    } else if (/[сц]кі$/.test(fs[0]!)) {
      for (const f of fs.filter(isShort)) forms.push({ f, t: '?', s: '', src: 'dict' });
    } else {
      adverb = { id: `${id}r`, lemma: shownIn(line, short), pos: 'adv', ptag: 'RA', lines: [line], forms: fs.filter(isShort).map((f): LxForm => ({ f, t: 'P', s: forms.find((x) => x.f === `${f}я`)?.s ?? '', src: 'model' })), status: 'generated_by_rule', why: [WHY_MODEL] };
    }
  }
  const lemma = forms.find((x) => x.t === LEMMA_TAGS[pos]?.[0])?.f ?? fs[0]!;
  const article: Lexeme = { id, lemma: shownIn(line, lemma), pos, ptag, lines: [line], forms, status: 'generated_by_rule', why: [WHY_MODEL, ...(forms.some((x) => x.t === '?') ? [WHY_BARE] : [])] };
  if (adverb) adverbOf.set(article, adverb);
  return article;
}
/** Прыслоўе, записанное в строке прыметы: попадает в словарь только вместе с её статьёй. */
const adverbOf = new WeakMap<Lexeme, Lexeme>();
function accept(...list: Lexeme[]): void {
  for (const x of list) {
    lexemes.push(x);
    const adverb = adverbOf.get(x);
    if (!adverb) continue;
    lexemes.push(adverb);
    analogy.adverbs++;
  }
}
/**
 * Вид глагола виден по самому слову: есть дзеепрыслоўе (робячы, зрабіўшы) или приставочный глагол с -ва- (разьежджваю,
 * перабазоўваю). Иначе «настоящее» и «будущее» не различить: «крапіць» и «пакрапіць» спрягаются одинаково.
 */
function aspectShown(forms: readonly LxForm[]): boolean {
  if (forms.some((x) => x.t === 'RG' || x.t === 'PG')) return true;
  const start = forms.find((x) => x.t === '0')?.f.replace(/цца$/, 'ць') ?? '';
  return /[бвгґджзйклмнпрстўфхцчшыі]ваць$/.test(start) && !/^па(?!д)/.test(start) && forms.some((x) => x.t === 'R3S' && x.f.replace(/цца$/, '') === `${start.slice(0, -2)}е`);
}
/** Причастие узнаётся по суффиксу: выкананы, пабелены, агорнуты, абдзерты; а «багаты», «шосты» — нет. */
const PARTICIPLE = /([аяеёо]н|[уыія]т|[еоё]рт|[мп]алот|калот)ы$/;
/** Какие формы строки не подписаны в этой статье. */
const missing = (lx: Lexeme, fs: readonly string[]): string[] => fs.filter((f) => !lx.forms.some((x) => x.f === f && x.t !== '?'));
/**
 * Подписывает формы строки, которых нет в официальной норме, по образцу слов с теми же окончаниями: рэштка — рэштак,
 * кульгаць — кульгай. Образец должен сходиться со всеми уже подписанными формами. Возвращает формы, оставшиеся без подписи.
 */
function labelByModel(line: number, lx: Lexeme, rest: readonly string[]): string[] {
  const fs = core(partOf(lx, lineForms.get(line)!));
  if (fs.length < 3) return [...rest];
  const { stem, sig } = endings(fs);
  const kinds = lx.pos === 'verb' ? (otherAspect(lx, line) ? ['verb|2'] : [kindOf(lx), 'verb|2']) : [kindOf(lx)];
  const keys = opensWith(lx, fs[0]!).flatMap((h) => [`${isName(line) ? 'P' : 'C'}${sig}${h}`, `${sig}${h}`]);
  const v = [...kinds.flatMap((kind) => keys.map((k) => votes.get(k)?.get(kind))), ...(lx.pos === 'verb' ? keys.map(verbVotes) : [])].find((x) => x && x.n >= 3);
  if (!v) return [...rest];
  // «служачы» как имя — только мужчина: форма «служачае» из строки прыметы к нему не относится
  const genders = lx.pos === 'noun' && lx.ptag[6] === '5' ? new Set(['P', ...lx.forms.filter((x) => x.t.length === 3).map((x) => x.t[0]!)]) : null;
  // «вокі» при числах (два вокі) — та же форма, что Назоўны множнага
  const tagsOf = (f: string) => lx.forms.filter((x) => x.f === f && x.t !== '?').map((x) => (x.t === 'QP' ? 'NP' : x.t));
  for (const f of fs) {
    const have = tagsOf(f);
    if (have.length && !possible(v, f.slice(stem.length)).some((t) => have.includes(t))) return [...rest];
  }
  const known = new Set(lx.forms.filter((x) => x.src === 'gdb' && fs.includes(x.f)).map((x) => x.s));
  const steady = known.size === 1 && stressInStem(stem, [...known][0]!) ? [...known][0]! : '';
  const alive = lx.ptag[2] === 'A';
  return rest.filter((f) => {
    if (!f.startsWith(stem) || !fs.includes(f)) return true;
    if (tagsOf(f).length) return false;
    let fit = agreed(v, f.slice(stem.length)).filter((t) => !genders || genders.has(t[0]!));
    // незакончаны від не мае будучага просты, закончаны — цяперашняга
    if (lx.pos === 'verb') {
      fit = fit.filter((t) => (lx.ptag[2] === 'M' ? !/^F|^PG$/.test(t) : lx.ptag[2] === 'P' ? !/^R/.test(t) : true));
      fit.push(...personOf(v, f.slice(stem.length), lx.ptag[2]!).filter((t) => !fit.includes(t)));
    }
    if (lx.pos === 'noun') {
      const all = fit;
      fit = all.filter((t) => {
        if (t === 'AP') return all.includes(alive ? 'GP' : 'NP');
        if (t === 'AS' && lx.ptag[5] === 'M' && lx.ptag[6] === '1') return all.includes(alive ? 'GS' : 'NS');
        return true;
      });
      if (!fit.includes('AP') && fit.includes(alive ? 'GP' : 'NP')) fit.push('AP');
    }
    if (!fit.length) return true;
    // -ом, -ох, -оў: «о» бывает только под ударением
    for (const t of fit) lx.forms.push({ f, t, s: /[оё][ўмх]$/.test(f) && /^[GDLA]P$/.test(t) ? lastVowel(f) : steady, src: 'model' });
    analogy.forms++;
    return false;
  });
}
/** Возвратные формы повторяют обычные: «нальеш» — ты, будущее, значит, и «нальесься» тоже. Возвращает подписи. */
function reflexiveForms(plain: Lexeme, back: readonly string[], stressed: boolean): LxForm[] {
  return back.flatMap((f) => plainOf(f).flatMap(({ form, fits }) => plain.forms.filter((x) => x.f === form && fits(x.t)).map((x): LxForm => ({ f, t: x.t, s: stressed ? x.s : '', src: 'model' }))));
}
/**
 * Возвратные формы, которых нет в официальной норме («абабіваемся» рядом с «абабіваем»): дополняем статью возвратного
 * глагола, а если её нет, но в строке есть его начальная форма, — создаём (`create`). Возвращает формы без подписи.
 */
function labelReflexive(line: number, owners: readonly Lexeme[], rest: readonly string[], create: boolean): string[] {
  const back = rest.filter(isReflexive);
  if (!back.length) return [...rest];
  const done = new Set<string>();
  const plains = owners.filter((x) => x.pos === 'verb' && !isReflexive(x.lemma.toLowerCase()) && !(x.why?.includes(WHY_MODEL) && x.ptag[2] === '.'));
  for (const plain of plains) {
    const pairOf = (x: Lexeme) => x.pos === 'verb' && x.ptag[2] === plain.ptag[2] && plainOf(x.lemma.toLowerCase()).some((p) => p.form === plain.lemma.toLowerCase());
    const pairs = (lineUsers.get(line) ?? []).filter(pairOf);
    // ударение у пары одно и то же (мы́ю — мы́юся), но не всегда (кі́дае — кіда́ецца): сверяем по известным формам
    const alike = pairs.filter((pair) => pair.forms.filter((x) => x.s && x.src === 'gdb').every((x) => plainOf(x.f).every((p) => plain.forms.every((y) => y.f !== p.form || y.t !== x.t || !y.s || y.s === x.s))));
    const forms = reflexiveForms(plain, pairs.length ? back : back.filter((f) => !done.has(f)), alike.length > 0);
    if (!forms.length) continue;
    if (pairs.length) for (const pair of alike.length ? alike : pairs) pair.forms.push(...forms.filter((x) => !pair.forms.some((y) => y.f === x.f && y.t === x.t)).map((x) => ({ ...x })));
    else {
      const start = forms.find((x) => x.t === '0');
      if (!start || !create) continue;
      lexemes.push({ id: `w${line}n`, lemma: shownIn(line, start.f), pos: 'verb', ptag: `${plain.ptag.slice(0, 3)}R${plain.ptag.slice(4)}`, lines: [line], forms, status: 'generated_by_rule', why: [WHY_MODEL] });
      analogy.articles++;
    }
    for (const x of forms) done.add(x.f);
    analogy.back += new Set(forms.map((x) => x.f)).size;
  }
  return rest.filter((f) => !done.has(f));
}
/** Второе слово строки, которого нет в официальной норме: в строке «здольнасьць…» записано и «нездольнасьць…». */
function secondWord(line: number, rest: readonly string[]): Lexeme | null {
  if (rest.length < 4 || endings(rest).stem.length < 3) return null;
  for (const first of rest) {
    const fs = [first, ...rest.filter((f) => f !== first)];
    const m = modelOf(line, fs);
    if (!m) continue;
    // строка открывается начальной формой, а у глагола — ещё и первым лицом: «завяну, завяне… завянуць»
    const opens = m.model.tags.get(first.slice(m.stem.length))!;
    const start = LEMMA_TAGS[m.model.pos]?.[0] ?? '-';
    if (!opens.includes(start) && !(m.model.pos === 'verb' && /[юу](ся)?$/.test(first) && [...m.model.tags.values()].some((t) => t.includes(start)))) continue;
    analogy.second++;
    return articleByModel(line, `w${line}n`, fs);
  }
  return null;
}
const unknownArticle = (line: number, id = `w${line}`, fs: readonly string[] = lineForms.get(line)!): Lexeme => ({
  id, lemma: shownIn(line, fs[0]!), pos: '?', ptag: '', lines: [line], forms: fs.map((f) => ({ f, t: '?', s: '', src: 'dict' as const })), status: 'needs_review', why: [WHY_NEW],
});
/** Имя или фамилия: «Быкаў, Быкава, Быкавай…», «Броўка, Броўкам…». */
function articleOfName(line: number): Lexeme | null {
  const fs = lineForms.get(line)!;
  const t = isName(line) ? nameTable(fs) : null;
  if (!t) return null;
  const forms = fs.flatMap((f) => t.tags.get(f)!.map((tag): LxForm => ({ f, t: tag, s: '', src: tag === '?' ? 'dict' : 'model' })));
  return { id: `w${line}`, lemma: shownIn(line, fs[0]!), pos: 'noun', ptag: t.ptag, lines: [line], forms, status: 'generated_by_rule', why: [WHY_MODEL, ...(forms.some((x) => x.t === '?') ? [WHY_BARE] : [])] };
}
/** Статьи строки, слова которой в официальной норме нет: одно слово, глагол с возвратной парой или слово с отрицанием. */
function newArticles(line: number): Lexeme[] {
  const fs = lineForms.get(line)!;
  const whole = articleByModel(line, `w${line}`) ?? articleOfName(line);
  if (whole) return [whole];
  const back = isReflexive(fs[0]!);
  if (!back && fs.some(isReflexive)) {
    // «юстую, юставаць, юставацца…»: сначала обычный глагол, затем возвратный — по нему же
    const plain = articleByModel(line, `w${line}`, fs.filter((f) => !isReflexive(f)));
    if (plain?.pos === 'verb') {
      const list = fs.filter(isReflexive);
      const forms = reflexiveForms(plain, list, true);
      const left = list.filter((f) => !forms.some((x) => x.f === f));
      const start = forms.find((x) => x.t === '0');
      if (start) {
        analogy.back += list.length - left.length;
        analogy.articles++;
        const bare = left.map((f): LxForm => ({ f, t: '?', s: '', src: 'dict' }));
        return [plain, { id: `w${line}n`, lemma: shownIn(line, start.f), pos: 'verb', ptag: `${plain.ptag.slice(0, 3)}R${plain.ptag.slice(4)}`, lines: [line], forms: [...forms, ...bare], status: 'generated_by_rule', why: [WHY_MODEL, ...(bare.length ? [WHY_BARE] : [])] }];
      }
      return [plain, unknownArticle(line, `w${line}r`, list)];
    }
  }
  // «ґрунтоўнасьць, неґрунтоўнасьць…», «бузаваны, пабузаваны…»: у второго слова другое начало
  const two = secondIn(fs[0]!, fs);
  if (two.length) {
    const one = fs.filter((f) => !two.includes(f));
    const [a, b] = [articleByModel(line, `w${line}`, one), secondWord(line, two)];
    if (a || b) return [a ?? unknownArticle(line, `w${line}`, one), b ?? unknownArticle(line, `w${line}r`, two)];
  }
  return [unknownArticle(line)];
}

let extraForms = 0;
let orphanLines = 0;
let orphanForms = 0;
/** Статьи, которые целиком вошли в более полную: «мажарытарная» — единственная форма из официальной нормы. */
const absorbed = new Set<Lexeme>();
for (const [line, fs] of lineForms) {
  const owners = lineOwners.get(line) ?? [];
  let rest = fs.filter((f) => !assigned.has(`${f}|${line}`));
  if (!owners.length) {
    // строка целиком разобрана чужими формами (прыслоўе в строке прыметы) — новой статьи не нужно;
    // а «чох, чохам, чоху…» — другое слово, чем «чоха», если это подтверждает образец
    if (lineUsers.has(line) && !rest.length) {
      const article = fs.length > 3 ? articleByModel(line, `w${line}`) ?? articleOfName(line) : null;
      if (article) accept(article);
      continue;
    }
    orphanLines++;
    orphanForms += fs.length;
    accept(...newArticles(line));
    continue;
  }
  // «ўзгараньне» рядом с «узгараньне», «мху» рядом с «імху» — одно слово, теги те же
  for (const f of rest) {
    for (const lx of lineUsers.get(line) ?? []) {
      const twins = soundTwins(f, (x) => fs.includes(x)).flatMap((x) => lx.forms.filter((y) => y.f === x && y.t !== '?'));
      for (const x of twins) if (!lx.forms.some((y) => y.f === f && y.t === x.t)) lx.forms.push({ ...x, f, s: shiftStress(x.f, x.s, f) });
      if (!twins.length) continue;
      assigned.add(`${f}|${line}`);
      analogy.twins++;
    }
  }
  rest = rest.filter((f) => !assigned.has(`${f}|${line}`));
  // «Воўка, Воўкам, Воўку, Воўкі» — фамилия, хотя часть форм есть и у слова «воўк»
  // а «Броўка, Броўкам, Броўку» — не «броўка»: у той Творны «броўкай»
  if (isName(line) && !owners.some((lx) => lx.ptag.startsWith('NP'))) {
    const name = articleOfName(line);
    if (name && (rest.length || name.ptag === 'NPAPNM2')) {
      accept(name);
      continue;
    }
  }
  const base = fs[0]!;
  const baseIsLemma = owners.some((lx) => bareStart(lx.lemma.toLowerCase()) === bareStart(base));
  // «інфанта, інфантам, інфантаў…»: все формы, вместе с Творным, есть у слова «інфант», которое открывается здесь Родным
  if (!rest.length && owners.some((lx) => lx.pos === 'noun' && lx.forms.some((x) => x.t === 'GS' && x.f === base) && lx.forms.some((x) => x.t === 'IS' && fs.includes(x.f)) && !missing(lx, fs).length)) continue;
  if (!baseIsLemma && (rest.length || owners.some((lx) => lx.why?.includes('начальная форма отдельно в словаре не записана')))) {
    // «фляты, флятам, флятоў» — множественное число слова «флёт», записанное отдельной строкой: дополняем его статью
    const hard = fs.some((f) => /[оё][ўмх]$/.test(f));
    const plural = (lineUsers.get(line) ?? []).filter((lx) => lx.pos === 'noun' && lx.forms.some((x) => x.f === base && x.t === 'NP' && (!stressOf(x.f, x.s) || endStressed(x.f, stressOf(x.f, x.s)) === hard)));
    if (plural.length && plural.every((lx) => !labelByModel(line, lx, missing(lx, fs)).length)) continue;
    // имя женского рода, у которого в официальной норме мужской: кляса, клясай — своя статья
    const article = articleByModel(line, `w${line}`);
    if (article?.pos === 'noun') {
      accept(article);
      continue;
    }
    if (article) analogy.articles--;
    // слово есть только в словаре, а из официальной нормы совпали одна-две формы (Вільня — не «вільнуць»)
    const explained = owners.some((lx) => {
      if (lx.forms.some((x) => x.t !== '?' && bareStart(x.f) === bareStart(base))) return true;
      // «выпадаю, выпадае, выпадаць…»: в официальной норме у глагола только 3-е лицо, но начальная форма — в этой же строке
      if (lx.pos === 'verb' && fs.includes(lx.lemma.toLowerCase())) return true;
      // фамилия «Баравікоў, Баравікова…» — не прымета «баравіковы», хотя половина форм совпала
      const part = partOf(lx, fs);
      return isName(line) === lx.ptag.startsWith('NP') && missing(lx, part).length * 2 <= part.length;
    });
    if (!explained && fs.length > 2) {
      const same = (x: Lexeme, lx: Lexeme) => x.pos === lx.pos || (x.pos === 'adj' && lx.pos === 'participle');
      for (const x of newArticles(line)) {
        // статья официальной нормы, где есть все эти формы, лучше собранной по образцу: в ней известно ударение
        const all = x.forms.map((y) => y.f);
        if (owners.some((lx) => same(x, lx) && !missing(lx, all).length)) continue;
        for (const lx of owners) {
          if (!same(x, lx) || !lx.forms.every((y) => all.includes(y.f))) continue;
          absorbed.add(lx);
          // у прыметы ударение во всех формах на одной гласной: «мажарытарная» — «мажарытарны»
          const known = new Set(lx.forms.map((y) => y.s));
          if (x.pos === 'adj' && known.size === 1) for (const y of x.forms) if (y.t !== '?') y.s ||= [...known][0]!;
        }
        accept(x);
      }
      continue;
    }
  }
  if (!rest.length) continue;
  // прыслоўе от прыметы (аб’ектны — аб’ектна) и формы, которые подсказывает образец (вітаньне — вітаньням)
  const single = new Set(owners.map((lx) => lx.lemma.toLowerCase())).size === 1;
  if (single) {
    const adj = owners.find((lx) => lx.pos === 'adj' && own.isBase(lx, line));
    const adv = adj ? rest.filter((f) => bareStart(f) === bareStart(adj.lemma.toLowerCase().replace(/[ыі]$/, 'а'))) : [];
    if (adj && adv.length && !/[сц]кі$/.test(adj.lemma)) {
      lexemes.push({ id: `w${line}r`, lemma: adv[0]!, pos: 'adv', ptag: 'RA', lines: [line], forms: adv.map((f): LxForm => ({ f, t: 'P', s: adj.forms.find((x) => x.f === `${f}я`)?.s ?? '', src: 'model' })), status: 'generated_by_rule', why: [WHY_MODEL] });
      analogy.adverbs++;
      rest = rest.filter((f) => !adv.includes(f));
    }
  }
  if (rest.length) {
    const all = rest;
    // подпись обычной формы надёжнее образца: в ней известны и вид, и ударение
    rest = labelReflexive(line, owners, all, false);
    // у слов с одинаковой начальной формой (замок и замок) подписываем каждое; без подписи остаётся то, что не подошло никому
    const left = owners.map((lx) => new Set(labelByModel(line, lx, all)));
    rest = rest.filter((f) => left.every((x) => x.has(f)));
  }
  rest = labelReflexive(line, owners, rest, true);
  const other = secondIn(base, fs);
  for (const list of [rest, rest.filter((f) => other.includes(f))]) {
    const second = secondWord(line, list);
    if (!second) continue;
    accept(second);
    rest = rest.filter((f) => !list.includes(f));
    break;
  }
  if (!rest.length) continue;
  extraForms += rest.length;
  // лишние формы прикрепляем без подписи: к единственному слову строки или к тому глаголу, к чьей половине они относятся
  const half = owners.filter((lx) => lx.pos === 'verb' && rest.every((f) => isReflexive(f) === isReflexive(lx.lemma.toLowerCase())));
  const target = single ? owners.find((lx) => own.isBase(lx, line)) ?? owners[0]! : owners.every((lx) => lx.pos === 'verb') && new Set(half.map((lx) => lx.lemma)).size === 1 ? half[0]! : null;
  // формы с другим началом — другое слово: «завянула» не относится к «вянуць»
  const others = target ? alienTo(target, fs) : [];
  const alien = rest.filter((f) => others.includes(f));
  if (alien.length) {
    ruleStats.restLexemes++;
    lexemes.push({ ...unknownArticle(line, `w${line}r`, alien), why: [`формы строки ${line}, не отнесённые ни к одной из ${owners.length} статей`] });
    rest = rest.filter((f) => !alien.includes(f));
    if (!rest.length) continue;
  }
  if (target) {
    for (const f of rest) target.forms.push({ f, t: '?', s: '', src: 'dict', ref: `строка ${line}` });
    if (target.status === 'source') {
      target.status = 'needs_review';
      target.why = [...(target.why ?? []), WHY_BARE];
    }
  } else {
    // строка общая для нескольких слов: не гадаем, чьи это формы, — отдельная запись на проверку
    ruleStats.restLexemes++;
    lexemes.push({ ...unknownArticle(line, `w${line}r`, rest), why: [`формы строки ${line}, не отнесённые ни к одной из ${owners.length} статей`] });
  }
}
/** Начальные формы, у которых может быть такой Родны: далматынца — далматынец, лібійца — лібіец, савучня — савучань. */
function nominatives(gen: string): string[] {
  const stem = gen.slice(0, -1);
  const end = gen.endsWith('я') ? 'ь' : '';
  if (end && stem.endsWith('і')) return [stem];
  const [head, last] = [stem.slice(0, -1).replace(/[йь]$/, ''), stem.at(-1)!];
  const soft = head.replace(/д$/, 'дз').replace(/т$/, 'ц').replace(/ў$/, 'в');
  return [stem + end, ...['е', 'э', 'о', 'ё', 'а', 'я'].map((v) => head + v + last + end), ...(soft === head ? [] : [`${soft}е${last}${end}`, `${soft}о${last}${end}`])];
}
// «далматынец» записан отдельной строкой, а остальные его формы — другой: «далматынца, далматынцам…»
{
  const starts = new Map<string, Lexeme[]>();
  for (const x of lexemes) {
    if (absorbed.has(x) || !(x.pos === '?' ? /^w\d+$/.test(x.id) && x.forms.length === 1 : x.pos === 'noun' && x.ptag.endsWith('M1') && x.forms.some((y) => y.t === 'NS'))) continue;
    const k = x.lemma.toLowerCase();
    (starts.get(k) ?? starts.set(k, []).get(k)!).push(x);
  }
  for (const x of lexemes) {
    if (x.pos !== '?' || !/^w\d+$/.test(x.id) || x.forms.length < 4) continue;
    const line = x.lines[0]!;
    const fs = lineForms.get(line)!;
    if (!/[ая]$/.test(fs[0]!)) continue;
    const { stem, sig } = endings(fs);
    const v = [`${isName(line) ? 'P' : 'C'}${sig}#GS`, `${sig}#GS`].map((k) => votes.get(k)).find((kinds) => {
      const n = kinds?.get('noun|M1')?.n ?? 0;
      return n >= 3 && n / [...kinds!.values()].reduce((sum, y) => sum + y.n, 0) >= AGREE;
    })?.get('noun|M1');
    if (!v) continue;
    const fits = nominatives(fs[0]!).flatMap((f) => starts.get(f) ?? []).filter((y) => isName(y.lines[0]!) === isName(line));
    if (fits.length !== 1) continue;
    const y = fits[0]!;
    if (y.pos === '?') {
      // живое это или нет, по окончаниям не видно: Вінавальны не подписываем
      Object.assign(y, { pos: 'noun', ptag: `N${isName(line) ? 'P' : 'C'}..NM1`, status: 'generated_by_rule', why: [WHY_MODEL] });
      y.forms = [{ f: y.forms[0]!.f, t: 'NS', s: '', src: 'model' }];
    }
    const twin = { NP: y.ptag[2] === 'I' ? 'AP' : '', GP: y.ptag[2] === 'A' ? 'AP' : '', GS: y.ptag[2] === 'A' ? 'AS' : '' } as Record<string, string>;
    for (const f of fs) {
      const tags = agreed(v, f.slice(stem.length)).filter((t) => t !== 'AS' && t !== 'AP');
      for (const t of tags.length ? tags.flatMap((q) => [q, twin[q] ?? '']).filter(Boolean) : ['?']) {
        if (y.forms.some((z) => z.f === f && z.t === t)) continue;
        y.forms.push(t === '?' ? { f, t, s: '', src: 'dict' } : { f, t, s: /[оё][ўмх]$/.test(f) && /^[GDLA]P$/.test(t) ? lastVowel(f) : '', src: 'model' });
      }
    }
    y.lines = [...new Set([...y.lines, line])].sort((a, b) => a - b);
    absorbed.add(x);
    analogy.split++;
  }
}
// «аўганцы, аўганцамі…» — множественное число статьи «аўганец», которая тоже собрана по образцу; «чабары» — слова «чабор»
{
  const nominative = new Map<string, Lexeme[]>();
  for (const x of lexemes) if (x.pos === 'noun' && !absorbed.has(x)) for (const f of new Set(x.forms.filter((y) => y.t === 'NP' || y.t === 'LS').map((y) => y.f))) (nominative.get(f) ?? nominative.set(f, []).get(f)!).push(x);
  for (const x of lexemes) {
    if (!/^w\d+$/.test(x.id) || x.pos !== 'noun' || x.ptag[5] !== 'P') continue;
    const base = lineForms.get(x.lines[0]!)![0]!;
    const fits = (nominative.get(base) ?? []).filter((y) => {
      if (y === x || y.ptag[5] === 'P' || y.ptag[1] !== x.ptag[1] || !y.lines.some((l) => own.isBase(y, l))) return false;
      if (y.forms.some((f) => /^[IL]P$/.test(f.t))) return false;
      return y.forms.some((f) => f.f === base && f.t === 'NP') || (y.ptag.endsWith('M1') && !y.forms.some((f) => /^[NGDA]P$/.test(f.t)));
    });
    if (new Set(fits.map((y) => y.lemma)).size !== 1) continue;
    for (const y of fits) {
      const add = x.forms.flatMap((f) => [f, ...(f.t === (y.ptag[2] === 'I' ? 'NP' : y.ptag[2] === 'A' ? 'GP' : '-') ? [{ ...f, t: 'AP' }] : [])]);
      y.forms.push(...add.filter((f) => !y.forms.some((g) => g.f === f.f && g.t === f.t)));
      if (!y.lines.includes(x.lines[0]!)) y.lines = [...y.lines, x.lines[0]!].sort((a, b) => a - b);
    }
    absorbed.add(x);
    analogy.plurals++;
  }
  let n = 0;
  for (const x of lexemes) if (!absorbed.has(x)) lexemes[n++] = x;
  lexemes.length = n;
}

// «адпраўнікам»: в официальной норме Творны «адпраўніком», поэтому форма словаря подписана только как Давальны множнага
for (const lx of lexemes) {
  if (lx.gdb === undefined || !/^N....[MN][12]$/.test(lx.ptag) || lx.forms.some((x) => x.t === 'IS')) continue;
  const base = lx.forms.find((x) => x.t === 'NS');
  if (!base) continue;
  const stem = base.f.replace(/[ьйаоеяё]$/, '');
  for (const end of ['ам', 'ем', 'ом', 'ём']) {
    const f = stem + end;
    if (!lx.lines.some((l) => own.isBase(lx, l) && lineForms.get(l)!.includes(f)) || !lx.forms.some((x) => x.f === f)) continue;
    const onEnd = end[0] === 'о' || end[0] === 'ё';
    lx.forms = lx.forms.filter((x) => !(x.f === f && x.t === '?'));
    lx.forms.push({ f, t: 'IS', s: onEnd ? lastVowel(f) : stressInStem(stem, base.s) ? base.s : '', src: 'model' });
    ruleStats.instr++;
  }
}

// новые статьи объяснили ещё часть чужих форм
dropUnattested(new OwnLines(lexemes, lineForms, formLines, nameLines));

// статьи, сопоставленные правилами заимствований, считаем надёжными, если их лемма — базовая форма
// своей строки словаря и все формы этих строк вошли в статью (плян, тэатар; но не «кляс» ← «кляса»)
const restLines = new Set(lexemes.filter((x) => (x.id.endsWith('r') || x.id.startsWith('w')) && x.pos !== 'adv').flatMap((x) => x.lines));
for (const lx of lexemes) {
  if (lx.status !== 'needs_review' || !lx.why || lx.why.length !== 1 || !lx.why[0]!.startsWith('написание сопоставлено')) continue;
  const lemmaIsBase = lx.lines.some((l) => (lineForms.get(l) ?? [])[0] === lx.lemma.toLowerCase());
  const linesClean = lx.lines.every((l) => !own.owns(lx, l) || (!restLines.has(l) && lineOwners.get(l)!.length === 1));
  if (lemmaIsBase && linesClean && !lx.forms.some((x) => x.t === '?')) {
    lx.status = 'source';
    lx.why = undefined;
    ruleStats.loanUpgraded++;
  }
}

// --- самопроверка: придуманных форм в словаре быть не должно ---
{
  const ids = new Set<string>();
  const wrong: string[] = [];
  for (const x of lexemes) {
    if (ids.has(x.id)) wrong.push(`${x.id} ${x.lemma} — номер статьи повторяется`);
    ids.add(x.id);
    for (const f of x.forms) {
      if (!formLines.has(f.f)) wrong.push(`${x.id} ${x.lemma}: «${f.f}» нет в словаре`);
    }
    // форма, которую добавило правило или образец, стоит в строке самого слова: там же есть его начальная форма
    // или строка открывается его Назоўным множнага либо Родным («бабра, бабром…» при «бабёр»)
    if (x.gdb === undefined || x.pos === 'verb') continue;
    const named = (tags: RegExp) => x.forms.filter((f) => tags.test(f.t)).map((f) => bareStart(f.f));
    const plural = new Set(named(/P$/));
    const start = new Set([bareStart(x.lemma.toLowerCase()), ...named(/^GS$/).filter((f) => !plural.has(f))]);
    const names = new Set([...start, ...named(/^(NS|NP|QP|GS|[MFN]NS|PNP|0N[SP])$/)]);
    for (const f of x.forms) {
      if ((f.src !== 'rule' && f.src !== 'model') || (formLines.get(f.f) ?? []).some((l) => {
        const list = lineForms.get(l)!.map(bareStart);
        return names.has(list[0]!) || list.some((y) => start.has(y)) || list.every((y) => plural.has(y));
      })) continue;
      wrong.push(`${x.id} ${x.lemma}: «${f.f}» (${f.ref ?? 'образец'}) стоит только в строке другого слова`);
    }
  }
  if (wrong.length) throw new Error(`Чужие формы в статьях (${wrong.length}):\n${wrong.slice(0, 40).join('\n')}`);
}

// --- слова без ударения, у которых есть однозначная пара в официальном написании: «суседзкі» — «сусе́дскі» ---
const paired = addPairStress(lexemes);
// --- глаголы на -ава́ць и -о́ўваць, которых в базе нет, и слова от них: «мантава́ць, манту́ю», «замаско́ўвацца» ---
const bySuffix = addSuffixStress(lexemes);

// --- вывод ---
const outDir = ensureDir(resolve(P.build, 'lexicon'));
const ws = createWriteStream(resolve(outDir, 'lexemes.jsonl'), { encoding: 'utf8' });
for (const lx of lexemes) ws.write(JSON.stringify(lx) + '\n');
ws.end();

const byStatus = new Map<string, number>();
const byPos = new Map<string, number>();
for (const lx of lexemes) {
  byStatus.set(lx.status, (byStatus.get(lx.status) ?? 0) + 1);
  byPos.set(lx.pos, (byPos.get(lx.pos) ?? 0) + 1);
}
const totalDictForms = [...lineForms.values()].reduce((s, a) => s + a.length, 0);
const taggedForms = new Set<string>();
for (const lx of lexemes) for (const x of lx.forms) if (x.t !== '?') taggedForms.add(x.f);
const posNames: Record<string, string> = { noun: 'імя (существительное)', adj: 'прымета (прилагательное)', participle: 'дзеяслоўная прымета (причастие)', verb: 'дзеяслоў', adv: 'прыслоўе', num: 'чысло', pron: 'займя', conj: 'злуч', prep: 'прыймя', part: 'часціца', intj: 'кліч', other: 'другое', '?': 'неизвестно' };
const rep = [
  '# Сборка словарных статей',
  '',
  `Статей: **${lexemes.length}** (из грамматической базы + словарь: ${lexemes.length - orphanLines}; только словарь: ${orphanLines}).`,
  '',
  '| Статус | Статей |',
  '|---|---|',
  ...[...byStatus].map(([k, v]) => `| ${k} | ${v} |`),
  '',
  '| Часть речи | Статей |',
  '|---|---|',
  ...[...byPos].sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${posNames[k] ?? k} | ${v} |`),
  '',
  '| Показатель | Значение |',
  '|---|---|',
  `| Уникальных форм словаря с тегом и ударением | ${taggedForms.size} из ${formLines.size} |`,
  `| Форм, прикреплённых к статьям без тега | ${extraForms} |`,
  `| Строк словаря без пары в грамматической базе (отдельные статьи) | ${orphanLines} (${orphanForms} форм) |`,
  `| Правило § 22: варианты Дав. мн. -ом/-ём | ${ruleStats.dpOm} |`,
  `| Правило § 22: варианты Мес. мн. -ох/-ёх | ${ruleStats.lpOh} |`,
  `| Правило § 25: Род. ед. м. р. на -у | ${ruleStats.gsU} |`,
  `| Род. ед. м. р. на -а из словаря рядом с официальным -у (бінту — бінта) | ${ruleStats.gsA} |`,
  `| Правила §§ 27, 31, 35: Род. мн. на -аў/-яў | ${ruleStats.gpAu} |`,
  `| Правило § 39: Род. ед. ж. р. на -ае | ${ruleStats.fgsAe} |`,
  `| Вариант 2 мн. на -цё (несяцё) | ${ruleStats.v2plYo} |`,
  `| Заимствования, признанные надёжными (лемма = базовая форма строки, все формы на месте) | ${ruleStats.loanUpgraded} |`,
  `| Записи «формы строки без хозяина» (строка общая для нескольких статей) | ${ruleStats.restLexemes} |`,
  `| Статьи, размеченные по образцу слов с тем же набором окончаний (кляса — как каса) | ${analogy.articles} |`,
  `| Прыслоўі от примет строки (аб’ектны — аб’ектна) | ${analogy.adverbs} |`,
  `| Формы, подписанные по образцу | ${analogy.forms} |`,
  `| Творны, который был подписан только как Давальны множнага (адпраўнікам) | ${ruleStats.instr} |`,
  `| Имена и фамилии, подписанные по набору окончаний (Быкаў, Ігнатоўскі, Броўка) | ${lexemes.filter((x) => /^w\d+$/.test(x.id) && x.ptag.startsWith('NP')).length} |`,
  `| Второе слово строки, которого нет в официальной норме (здольнасьць — нездольнасьць) | ${analogy.second} |`,
  `| Формы с приставным звуком рядом с такими же без него (ўзяць — узяць, імху — мху) | ${analogy.twins} |`,
  `| Возвратные формы, подписанные по обычным (нальеш — нальесься) | ${analogy.back} |`,
  `| Множественное число, записанное отдельной строкой (аўганец — аўганцы) | ${analogy.plurals} |`,
  `| Слова, у которых начальная форма и остальные формы записаны двумя строками (далматынец — далматынца) | ${analogy.split} |`,
  `| Убрано статей: слова в словаре нет, совпали отдельные формы других слов | ${cleaned.ghosts} |`,
  `| Убрано статей: начальной формы в словаре нет, а все формы принадлежат другим словам | ${cleaned.absent} |`,
  `| Убрано статей: начальной формы в словаре нет, а формы взяты из чужих строк | ${cleaned.stray} |`,
  `| Убрано статей: начальная форма — на деле форма другого слова (адсадка — от «адсадак», выбег — от «выбегчы») | ${cleaned.unwritten} |`,
  `| Убрано статей: догадка о заимствовании попала в другое слово | ${cleaned.guesses} |`,
  `| Слова, у которых исправлены описки в пометах источника | ${retagged} |`,
  `| Начальная форма найдена: имена без «й» (Юры) / на -аль (туфаль) / прыметы (азойскі) | ${restored.names} / ${restored.bases} / ${restored.adjectives} |`,
  `| Убрано форм, которые стоят только в строке другого слова | ${cleaned.forms} |`,
  `| … из них Род. ед. на -а вместо -у (раздзелу, а не «раздзела») | ${cleaned.gs} |`,
  `| Слова, которым ударение дала однозначная пара в официальном написании (суседзкі — сусе́дскі) | ${paired.words.length} (${paired.forms} форм) |`,
  `| Глаголы на -ава́ць и -о́ўваць и слова от них, которым ударение дало правило (мантава́ць, замаско́ўвацца) | ${bySuffix.words.length}; форм, считая недостающие у остальных слов: ${bySuffix.forms} |`,
  `| Всего форм в строках словаря | ${totalDictForms} |`,
  '',
  'Статус `needs_review` не попадает в уроки, но статья видна в разделе «Словарь» с пометой. Причины записаны в поле `why`.',
  '',
];
writeFileSync(resolve(ensureDir(P.reports), 'lexemes.md'), rep.join('\n'));
writeFileSync(resolve(P.reports, 'lexemes-pair-stress.txt'), `${paired.words.join('\n')}\n\n${bySuffix.words.join('\n')}\n`);
writeFileSync(resolve(P.reports, 'lexemes-removed.tsv'), `причина\tстатья\tслово\tтег\tформы\n${removed.join('\n')}\n`);
console.log(`Статей: ${lexemes.length}; source: ${byStatus.get('source') ?? 0}; needs_review: ${byStatus.get('needs_review') ?? 0}; форм с тегом: ${taggedForms.size}/${formLines.size}.`);
