/**
 * Сборка учебных данных: data/curated/course/sNN.json → public/data/course/sNN.json (+ index.json, explain.json).
 * Написание — спрошчанае: словарь, ударения грамматической базы и лексемы хранятся
 * в классическом написании и при загрузке переводятся конвертером core/convert/novy.ts (снег, жыццё; зьява).
 * Проверяется ВСЁ беларусское: каждое слово — по словарю (или списку терминов учебника 1918 г.),
 * линтер тарашкевицы — без замечаний, ударение — по грамматической базе (или помечено как проверенное вручную),
 * у вставок буквы неправильные варианты не должны быть словами словаря (или их ловит линтер),
 * неверный вариант не может быть формой, которая есть только в учебнике 1918 г. (её нельзя считать ошибкой).
 * Любая ошибка — сборка падает, в приложение ничего непроверенного не попадает.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ROOT, ensureDir } from './paths.ts';
import { novyLists, nw } from './novy-lists.ts';
import { parseWordlist, buildFormIndex } from '../core/dictionary/wordlist.ts';
import { lintText, type Lexicon } from '../core/lint/tarask.ts';
import { checkNeNya, checkNeNyaMarked } from '../core/lint/ne-nya.ts';
import { splitValid } from '../core/course/split.ts';
import { parseMarked, type MarkedToken } from '../core/course/marked.ts';
import { isVowel } from '../core/text/normalize.ts';
import { canStress, drillTasks, rng, CASE_QUESTIONS, ADVQ_ORDER, DIGRAPH_TWO, isSpacingGap, spacingVariant, isPunctGap, PART_ORDER, PARSE_CHOICES } from '../core/course/generate.ts';
import { readPractice, practiceLemmas, buildPractice, practiceReport, type Lexeme, type PracticeCtx } from './practice.ts';
import { readTexts, textWords, buildTexts } from './texts.ts';
import { buildOriginal } from './original.ts';
import { avoidTiles, readSynonyms } from './same-meaning.ts';
import { MIN_KINDS, coverageReport, ruleCoverage } from './coverage.ts';
import type { Bt, CourseWord, GapItem, SplitItem, FormItem, ParseItem, ParseAsk, Lesson, RuleExplain, SectionData, CourseIndex, DrillKind, StressSource, Gender, NumberKind, PosKind, AdvqKind } from '../core/course/types.ts';

// ---------- исходные данные ----------
interface SrcWord {
  /** Свой ID — для омографов (одинаковое написание, разное ударение): «ка+ра» и «кара+». */
  id?: string;
  be: string;
  ru: string[];
  lesson: string;
  alt?: string[];
  digraph?: boolean;
  homograph?: boolean;
  gender?: Gender;
  /** Лемма в грамматической базе, если она отличается (дзіця → дзіцё). */
  genderLemma?: string;
  number?: NumberKind;
  pos?: PosKind;
  /** Разряд наречия (§ 82): place, time, cause, manner; слово должно быть прыслоўем в грамматической базе. */
  advq?: AdvqKind;
  /** Спряжение глагола: 1 или 2 (сверяется с тегом грамматической базы). */
  conj?: 1 | 2;
  note?: { be: string; ru: string };
  manualStress?: string[];
  status?: string;
}
interface SrcSplit { id: string; rule: string; lesson: string; word: string; options: string[]; status?: string }
/**
 * «Выбери форму»: base — исходное слово с ударением (подсказка), lemma — лемма грамматической базы, если base не лемма;
 * options[0] — правильная форма (с ударением), остальные — неверные; ctx — предложение с «___» на месте формы.
 */
interface SrcForm { id: string; rule: string; lesson: string; base: string; lemma?: string; tag: string; options: string[]; ctx?: string; ru?: string; status?: string }
interface SrcGap { id: string; rule: string; lesson: string; be: string; ru?: string; status?: string; manualStress?: string[] }
/**
 * Разбор предложения: be — сказ, выделенные слова — в [квадратных скобках] (для `part` обязательно;
 * для `size`/`subject` — только если перед сказом есть контекст); answer — ключ из PARSE_CHOICES[ask].
 */
interface SrcParse { id: string; rule: string; lesson: string; be: string; ask: ParseAsk; answer: string; ru?: string; status?: string; manualStress?: string[] }
interface SrcLesson { id: string; be: string; ru: string; rules: string[]; drills?: DrillKind[] }
interface SrcExplain { be: string; ru: string; ex?: string[]; n1918?: { be: string; ru: string }; manualStress?: string[] }
interface SrcSection { section: number; lessons: SrcLesson[]; words: SrcWord[]; gaps: SrcGap[]; splits?: SrcSplit[]; forms?: SrcForm[]; parses?: SrcParse[]; explain: Record<string, SrcExplain> }
interface CourseSection { n: number; level: string; be: string; ru: string; rules: string[] }

const DRILLS: DrillKind[] = ['vowel', 'alphabet', 'syllables', 'semivowel', 'jot', 'digraph', 'gender', 'number', 'stress', 'hardsoft', 'manner', 'place', 'person', 'voicing', 'pos', 'conj', 'case', 'advq'];
/** Служебные слова без своего ударения (§ 94, ORTH-08): только их можно помечать «~». */
const CLITICS = new Set(['перад', 'цераз', 'дзеля', 'але']);
const errors: string[] = [];
const warnings: string[] = [];
const itemIds = new Set<string>();
/** ID слова → раздел: одно слово — одна карточка повторения во всём курсе. */
const courseWords = new Map<string, number>();
const err = (where: string, msg: string) => errors.push(`${where}: ${msg}`);

console.log('Словарь (в спрошчаным напісанні)…');
const NOVY = novyLists();
const groups = parseWordlist(readFileSync(P.wordlist, 'utf8')).groups.map((g) => ({ ...g, base: nw(g.base), forms: [...new Set(g.forms.map(nw))] }));
const formIdx = buildFormIndex(groups);
const terms = new Set<string>(
  (JSON.parse(readFileSync(resolve(P.curated, 'textbook-terms.json'), 'utf8')).terms as Array<{ term: string }>).map((t) => nw(t.term).toLowerCase()),
);
const lexicon: Lexicon = { has: (f) => formIdx.has(f) || terms.has(f) };
/** Параметры линтера: спрошчанае напісанне со всеми исключениями. */
const LINT = { lexicon, requireKnown: true, novy: NOVY } as const;
/** Формы с учётом регистра — для заданий на большую букву (Менск, а не менск). */
const exactForms = new Set<string>(groups.flatMap((g) => g.forms));

/**
 * Слова учебника 1918 г. (без знаков ударения; и как в учебнике, и в спрошчаным напісанні).
 * Форма, которая есть только в учебнике (в словаре её нет), не бывает «неверным вариантом»: ученик
 * не должен считать ошибкой то, что Тарашкевич писал как норму (план, строка 36; такие формы — только в пометке {{!…}}).
 * «×» (пропуск буквы в задачках) и дефис — часть слова, чтобы обрывки «старай×», «дума-еш» не считались словами.
 */
const textbookWords = new Set<string>();
const draft1918 = JSON.parse(readFileSync(resolve(P.curated, 'textbook-1918-kir-draft.json'), 'utf8')).paragraphs as Array<{ par: string; text_1918_draft: string }>;
for (const p of draft1918) {
  const plain = String(p.text_1918_draft ?? '').normalize('NFD').replace(/[\u0300\u0301]/g, '').normalize('NFC').toLowerCase();
  for (const w of plain.split(/[^\p{L}×’'-]+/u)) {
    if (!w || w.includes('×')) continue;
    textbookWords.add(w);
    textbookWords.add(nw(w));
  }
}
/** Исключения: учебник сам приводит эти слова как неправильные или как произношение, а не как норму. */
const WRONG_IN_1918_OK: Record<string, string> = {
  столы: '§ 93: «пішуцца, як вымаўляюцца: сталы … (а не … лесы, столы)»',
  лесы: '§ 93: «а не сьцена, лесы, столы»',
  мёт: '§ 93: «а ня так, як чуваць – мёт»',
  дошч: '§ 14, 97: произношение — «хоць і чуваць … дошч … аднолька-ж пішам»',
  лёхка: '§ 97: произношение — «хоць і чуваць … лёхка»',
  прозьба: '§ 98: произношение — «чуваць, як звонкія: казьба, прозьба»',
  казьба: '§ 14, 98: произношение — «пішацца касьба, вымаўляецца казьба»',
  маладзьба: '§ 14: произношение — «пішацца малацьба, вымаўляецца маладзьба»',
  гарэ: '§ 107: другое слово — глагол («Бацька гарэ»), а не М. п. от «гара»',
  загаччык: '§ 100: произношение — «чуваць: загаччык, пішацца: загадчык»',
  людскі: '§ 100: неправильно — «пішацца людзкі, заместа людскі»',
  братскі: '§ 100: неправильно — «брацкі, заместа братскі»',
  французскі: '§ 100: неправильно — «францускі, заместа французскі»',
  касса: '§ 104: неправильно — «пішуцца простыя: каса … а ня касса»',
  тэлеграмма: '§ 104: неправильно — «тэлеграма … а ня тэлеграмма»',
};
/**
 * Формы, отмеченные {{!…}} в пометках «Падручнік 1918 году» (n1918) всех разделов. Многие из них есть в словаре
 * как формы другого слова (самым — от «самы», а в 1918 г. так склонялся и «сам»), и проверка по словарю их
 * пропускает. Неверным вариантом такая форма тоже не бывает. Заполняется до сборки разделов.
 */
const marked1918 = new Set<string>();
function checkWrongNot1918(where: string, word: string) {
  const w = word.toLowerCase().replace(/[.,!?«»:;]/g, '').trim();
  if (!w || w in WRONG_IN_1918_OK) return;
  if (marked1918.has(w) || marked1918.has(nw(w))) {
    err(where, `неверный вариант «${word}» — форма из пометки 1918 г. ({{!…}}): ошибкой её считать нельзя`);
    return;
  }
  if (lexicon.has(w) || lexicon.has(nw(w))) return;
  if (textbookWords.has(w)) err(where, `неверный вариант «${word}» есть в учебнике 1918 г., а в словаре его нет: форму 1918 г. нельзя считать ошибкой (только пометка {{!…}} в объяснении)`);
}

/**
 * Вставка «разам, асобна ці праз злучок» (§ 102, 103). Слитное написание подтверждает словарь (уперад — одно слово);
 * если правильно асобна или праз злучок, такого слитного слова в словаре быть не должно. Без контекста выбор
 * часто неоднозначен (дадому — да дому), поэтому такие вставки — только в предложении.
 */
function checkSpacingGap(where: string, text: string, at: [number, number], options: string[], multi: boolean) {
  if (!multi) err(where, 'вставка «разам/асобна/праз злучок» — только внутри предложения');
  const variant = (o: string) => spacingVariant(text, at, o).toLowerCase();
  const joined = variant('');
  if (options[0] === '') {
    if (!lexicon.has(joined)) err(where, `«${joined}» нет в словаре одним словом — «разам» не подтверждено`);
  } else if (lexicon.has(joined)) err(where, `«${joined}» — слово словаря: тогда «${variant(options[0]!)}» сомнительно`);
  // форма 1918 г. (куды-ж, пабеларуску) не может быть «ошибкой»
  for (const o of options.slice(1)) checkWrongNot1918(where, variant(o));
}

/**
 * Вставка знака препинания (§ 110): только в предложении; знак стоит сразу после слова (или закрывающей
 * кавычки, скобки), а працяжнік — между пробелами. «Без знака» — пропуск между словами.
 * Сам выбор знака сборка проверить не может — задания составлены вручную по § 105–110 (ai_verified).
 */
function checkPunctGap(where: string, src: string, start: number, len: number, options: string[], multi: boolean) {
  if (!multi) err(where, 'знак препинания вставляется только в предложение');
  const before = src.slice(0, start);
  const after = src.slice(start + len);
  const right = options[0]!;
  if (right === '—') {
    if (!/ $/.test(before) || !/^ /.test(after)) err(where, 'працяжнік — между пробелами: «зіма+ [—|:] пары+»');
  } else {
    if (!/[\p{L}+»)]$/u.test(before)) err(where, 'знак ставится сразу после слова: «збіра+е[,|] а»');
    if (after !== '' && !/^[ »)]/.test(after)) err(where, 'после знака — пробел, конец предложения или кавычка');
  }
  if (options.includes('—') && right !== '—') err(where, 'працяжнік как неверный вариант не даём: у него другое место (между пробелами)');
}

/**
 * Лексемы грамматической базы (собранный лексикон: формы с тегами и ударением, `lines` — строки словаря).
 * Файл большой, поэтому читается один раз и только для лемм, которые нужны курсу (род, число, формы).
 */
const neededLemmas = new Set<string>();
let lexIdx: Map<string, Lexeme[]> | null = null;
function lexemes(lemma: string): Lexeme[] {
  if (!lexIdx) {
    lexIdx = new Map();
    for (const line of readFileSync(resolve(P.build, 'lexicon/lexemes.jsonl'), 'utf8').split(/\r?\n/)) {
      const raw = /"lemma":"([^"]+)"/.exec(line)?.[1];
      if (!raw) continue;
      // «дзіця» в словаре, «дзіцё» в грамматической базе — одна статья, искать можно под любым именем
      const names = [...new Set([raw, /"gdbLemma":"([^"]+)"/.exec(line)?.[1]?.replace(/\+/g, '') ?? raw].map(nw))].filter((l) => neededLemmas.has(l));
      if (!names.length) continue;
      // лексема в классическом написании → спрошчанае (лемма и формы; номера ударных гласных не меняются)
      const x = JSON.parse(line) as Lexeme;
      const conv: Lexeme = { ...x, lemma: nw(raw), forms: x.forms.map((f) => ({ ...f, f: nw(f.f) })) };
      for (const l of names) lexIdx.set(l, [...(lexIdx.get(l) ?? []), conv]);
    }
  }
  return lexIdx.get(lemma) ?? [];
}
/**
 * Лексемы по форме слова (для разбора предложения: «кніжку» → кніжка, AS). Формы в файле — классические,
 * поэтому отбор идёт по написанию без «ь» (сьнег/снег), точное совпадение — после перевода в спрошчанае.
 * Названия букв («у», «з», «я» — несклоняемые имена) не в счёт: это не предлог и не местоимение.
 */
const neededForms = new Set<string>();
let formLx: Map<string, Lexeme[]> | null = null;
const softless = (w: string) => w.replace(/ь/g, '');
function formLexemes(form: string): Lexeme[] {
  if (!formLx) {
    formLx = new Map();
    const keys = new Set([...neededForms].map(softless));
    for (const line of readFileSync(resolve(P.build, 'lexicon/lexemes.jsonl'), 'utf8').split(/\r?\n/)) {
      if (!line) continue;
      let hit = false;
      for (const m of line.matchAll(/"f":"([^"]+)"/g)) {
        if (keys.has(softless(m[1]!.toLowerCase()))) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      const x = JSON.parse(line) as Lexeme;
      if ([...x.lemma].length === 1 && x.pos === 'noun') continue;
      const conv: Lexeme = { ...x, lemma: nw(x.lemma), forms: x.forms.map((f) => ({ ...f, f: nw(f.f).toLowerCase() })) };
      for (const f of new Set(conv.forms.map((f) => f.f))) if (neededForms.has(f)) formLx.set(f, [...(formLx.get(f) ?? []), conv]);
    }
  }
  return formLx.get(form.toLowerCase()) ?? [];
}
/** Как искать слово в лексиконе: «ўзышло» — как «узышло» (ў в начале слова зависит от предыдущего слова, § 101). */
const formKeys = (word: string): string[] => {
  const w = word.toLowerCase();
  return w.startsWith('ў') ? [w, 'у' + w.slice(1)] : [w];
};
/** Есть ли у слова форма с такой частью речи и тегом грамматической базы. */
function formIs(word: string, pos: readonly string[], tag: RegExp): boolean {
  return formKeys(word).some((w) => formLexemes(w).some((x) => pos.includes(x.pos) && x.forms.some((f) => f.f === w && tag.test(f.t))));
}
/** Часть речи слова в начальной форме; у имени — ещё род или «только множественное». Неоднозначно — undefined. */
function wordClass(word: string): string | undefined {
  const w = word.toLowerCase();
  const found = new Set(
    formKeys(w).flatMap((k) =>
      formLexemes(k)
        .filter((x) => x.pos !== 'part' && (x.lemma.toLowerCase() === k || x.forms.some((f) => f.f === k && /^(NP|0|MNS)$/.test(f.t))))
        .map((x) => (x.pos === 'noun' ? `noun:${lexNumber(x) === 'pl' ? 'pl' : (x.ptag[5] ?? '?').toLowerCase()}` : x.pos)),
    ),
  );
  return found.size === 1 ? [...found][0] : undefined;
}
/** Теги грамматической базы: назоўны склон (NS; у прымет и займяў — MNS, 0NP…), ускосныя склоны, спрягаемые формы дзеяслова. */
const TAG_NOM = /^[MFNPX0]?N[SP]$/;
const TAG_OBL = /^[MFNPX0]?[GDAIL][SP]$/;
const TAG_FINITE = /^(?:[RF][123][SP]|I[12][SP]|P[MFNX][SP])$/;
const TAG_IMPERS = /^(?:[RF]3S|PNS)$/;
const NOUNISH = ['noun', 'pron'] as const;

/** Номер ударной гласной в записи вида «рака+» (0 — не отмечено). */
function plusStress(s: string): number {
  const i = s.indexOf('+');
  return i < 0 ? 0 : [...s.slice(0, i)].filter(isVowel).length;
}
/** Число у лексемы имени: по формам (тег падежа + S/P) и по тегу «только множественное» (P). */
function lexNumber(x: Lexeme): NumberKind | '?' {
  const sg = x.forms.some((f) => /^[NGDAILV]S$/.test(f.t));
  const pl = x.ptag[5] === 'P' || x.forms.some((f) => /^[NGDAILV]P$/.test(f.t));
  return sg && pl ? 'both' : pl ? 'pl' : sg ? 'sg' : '?';
}

/** Слово, в которое попадает позиция `at`. */
function tokenAt(text: string, at: number): string {
  for (const m of text.matchAll(/[\p{L}’-]+/gu)) if (at >= m.index && at <= m.index + m[0].length) return m[0];
  return '';
}


console.log('Ударения грамматической базы…');
const gdb = new Map<string, number[]>();
for (const line of readFileSync(resolve(P.build, 'stress/forms-gdb.tsv'), 'utf8').split('\n').slice(1)) {
  const a = line.indexOf('\t');
  if (a < 0) continue;
  const b = line.indexOf('\t', a + 1);
  const vals = line.slice(a + 1, b < 0 ? undefined : b).split('|').map(Number).filter((n) => n > 0);
  if (!vals.length) continue;
  // ключ — в спрошчаным напісанні; если две классические формы совпали (зь/з), ударения объединяются
  const key = nw(line.slice(0, a));
  const prev = gdb.get(key);
  gdb.set(key, prev ? [...new Set([...prev, ...vals])] : vals);
}

const rulesAll = new Set((JSON.parse(readFileSync(resolve(P.curated, 'rules.json'), 'utf8')) as Array<{ id: string }>).map((r) => r.id));
const course = JSON.parse(readFileSync(resolve(P.curated, 'course.json'), 'utf8')) as { sections: CourseSection[] };

// ---------- проверки ----------
const vowelsIn = (w: string) => [...w].filter(isVowel).length;

function gdbLookup(form: string): number[] | undefined {
  const low = form.toLowerCase();
  const cands: Array<[string, number]> = [[form, 0], [low, 0]];
  if (low.includes('ґ')) cands.push([low.replace(/ґ/g, 'г'), 0]);
  // «ўжо» ищем как «ужо»: в «ужо» на одну гласную больше, номера сдвигаются
  if (low.startsWith('ў')) {
    cands.push(['у' + low.slice(1), -1]);
    if (low.includes('ґ')) cands.push(['у' + low.slice(1).replace(/ґ/g, 'г'), -1]);
  }
  for (const [c, shift] of cands) {
    const v = gdb.get(c);
    if (v) return v.map((n) => n + shift).filter((n) => n > 0);
  }
  return undefined;
}

const stats = { gdb: 0, mono: 0, yo: 0, manual: 0 } as Record<StressSource, number>;
let clitics = 0;
const manualList: string[] = [];
const ambList = new Set<string>();

/** Проверка ударения одного слова. Возвращает, есть ли омограф с другим ударением и ручное ли ударение. */
function checkStress(where: string, tok: MarkedToken, manual: Set<string>): { amb: boolean; manual: boolean } {
  if (tok.clitic) {
    if (!CLITICS.has(tok.w.toLowerCase())) err(where, `«~${tok.w}»: без ударения можно писать только ${[...CLITICS].join(', ')}`);
    clitics++;
    return { amb: false, manual: false };
  }
  // слово с дефисом (не разбивка на склады): сначала целиком, иначе по частям
  const whole = tok.split ? tok.w.replace(/-/g, '') : tok.w;
  const parts: Array<{ w: string; stress: number[] }> = [];
  if (!tok.split && tok.w.includes('-') && !gdbLookup(whole)) {
    let offset = 0;
    for (const p of tok.w.split('-')) {
      const n = vowelsIn(p);
      parts.push({ w: p, stress: tok.stress.filter((s) => s > offset && s <= offset + n).map((s) => s - offset) });
      offset += n;
    }
  } else parts.push({ w: whole, stress: tok.stress });

  let amb = false;
  let isManual = false;
  for (const p of parts) {
    const n = vowelsIn(p.w);
    if (n === 0) continue;
    if (n === 1) {
      stats.mono++;
      continue;
    }
    const low = p.w.toLowerCase();
    const yo = [...low].filter(isVowel).indexOf('ё') + 1;
    const st = p.stress.length ? p.stress : yo ? [yo] : [];
    if (st.length === 0) {
      err(where, `нет ударения в слове «${p.w}»`);
      continue;
    }
    if (st.length > 1) err(where, `несколько ударений в слове «${p.w}»`);
    if (yo && st[0] !== yo) err(where, `ударение «${p.w}» не на «ё»`);
    const opts = gdbLookup(p.w);
    if (manual.has(low)) {
      isManual = true;
      stats.manual++;
      manualList.push(`${p.w} (${st[0]}; база: ${opts ? opts.join('|') : 'нет'}) — ${where}`);
      continue;
    }
    if (!opts) {
      if (yo) {
        stats.yo++;
        continue;
      }
      err(where, `ударения «${p.w}» нет в грамматической базе (если проверено вручную — внести в manualStress)`);
      continue;
    }
    if (!opts.includes(st[0]!)) {
      err(where, `ударение «${p.w}» на ${st[0]}-й гласной, а в базе: ${opts.join(' или ')}`);
      continue;
    }
    if (opts.length > 1) {
      amb = true;
      ambList.add(`${p.w} (${opts.join('|')})`);
    }
    stats[yo ? 'yo' : 'gdb']++;
  }
  return { amb, manual: isManual };
}

/** Беларусский или русский текст с разметкой → Bt; проверяет слова, линтер и ударения. */
function bt(where: string, src: string, lang: 'be' | 'ru', manual: Set<string> = new Set()): { bt: Bt; amb: boolean; manual: boolean; stressMap: Map<string, number> } {
  const p = parseMarked(src, lang);
  for (const e of p.errors) err(where, e);
  for (const r of p.ruParts) if (/[ўіґ]/i.test(r)) err(where, `в русском тексте беларусские буквы без разметки [[…]]: «${r.trim()}»`);
  for (const l of p.letters) if (/[ищъ]/i.test(l)) err(where, `в {{…}} небеларусская буква — используйте {{!…}}: «${l}»`);
  // в беларусском тексте части идут подряд; в русском каждая вставка [[…]] — отдельный фрагмент
  const lint = lang === 'be' ? lintText(p.lintParts.join(' '), LINT) : p.lintParts.flatMap((part) => lintText(part, LINT));
  for (const i of lint) err(where, `линтер: ${i.code} «${i.word}»${i.suggestion ? ` → ${i.suggestion}` : ''}`);
  let amb = false;
  let man = false;
  for (const tok of p.tokens) {
    const r = checkStress(where, tok, manual);
    amb ||= r.amb;
    man ||= r.manual;
  }
  const stressMap = new Map<string, number>();
  for (const tok of p.tokens) {
    const low = tok.w.toLowerCase();
    const yo = [...low].filter(isVowel).indexOf('ё') + 1;
    const st = tok.stress[0] ?? (yo || 0);
    if (st && !stressMap.has(low)) stressMap.set(low, st);
  }
  for (const part of p.lintParts)
    for (const i of checkNeNya(part, (w) => stressMap.get(w.toLowerCase()) ?? 0)) err(where, `«${i.found} ${i.next}»: по § 94 нужно «${i.expected}» (ORTH-09)`);
  if (lang === 'be') for (const i of checkNeNyaMarked(src)) err(where, `«${i.found}» перед «${i.next}»: по § 94 нужно «${i.expected}» (ORTH-09)`);
  return { bt: p.bt, amb, manual: man, stressMap };
}

function checkRu(where: string, s: string) {
  if (!s.trim()) err(where, 'пустой перевод');
  if (/[ўіґ’]/i.test(s)) err(where, `в русском переводе беларусские буквы: «${s}»`);
  if (/[a-z]/i.test(s)) err(where, `латиница в переводе: «${s}»`);
}

// ---------- сборка раздела ----------
function buildSection(src: SrcSection, meta: CourseSection): SectionData {
  const tag = `s${String(src.section).padStart(2, '0')}`;
  const lessonIds = new Set(src.lessons.map((l) => l.id));
  const skipped: string[] = [];

  const words: CourseWord[] = [];
  const seen = new Set<string>();
  src.words.forEach((w, i) => {
    const where = `${tag}.words[${i}] «${w.be}»`;
    if (w.status === 'needs_review') {
      skipped.push(where);
      return;
    }
    const manual = new Set((w.manualStress ?? []).map((x) => x.toLowerCase()));
    const r = bt(where, w.be, 'be', manual);
    const id = w.id ?? r.bt.t;
    if (seen.has(id)) err(where, w.homograph ? 'у омографа должен быть свой id' : 'слово повторяется');
    seen.add(id);
    const before = courseWords.get(id);
    if (before !== undefined && before !== src.section) err(where, `слово уже есть в разделе ${before} — одна карточка на слово во всём курсе`);
    courseWords.set(id, src.section);
    if (w.id && w.id.split('+').join('') !== r.bt.t) err(where, `id «${w.id}» не совпадает с написанием`);
    const nouns = w.gender || w.number ? lexemes(w.genderLemma ?? r.bt.t).filter((x) => x.pos === 'noun') : [];
    if (w.gender) {
      const gs = new Set(nouns.map((x) => x.ptag[5]!));
      const want = w.gender === 'c' ? ['F', 'M'] : [w.gender.toUpperCase()];
      if (!gs.size) err(where, `рода «${r.bt.t}» нет в грамматической базе`);
      else if (![...gs].some((g) => want.includes(g))) err(where, `род ${w.gender}, а в грамматической базе: ${[...gs].join('/')}`);
    }
    if (w.pos) {
      // часть речи: у всех лексем с этой леммой она одна (частицы и названия букв — «я», «і» как имя — не в счёт)
      const kinds = [...new Set(lexemes(r.bt.t).filter((x) => x.pos !== 'part' && !(x.ptag === 'NCIINN0' && x.lemma.length === 1)).map((x) => x.pos))];
      if (!kinds.length) err(where, `слова «${r.bt.t}» нет в грамматической базе — часть речи не проверить`);
      else if (kinds.length > 1 || kinds[0] !== w.pos) err(where, `часть речи ${w.pos}, а в грамматической базе: ${kinds.join('/')}`);
    }
    if (w.advq) {
      // разряд прыслоўя: слово должно быть прыслоўем (хотя бы одна лексема adv); сам разряд — по § 82, проверяет автор
      if (!(ADVQ_ORDER as readonly string[]).includes(w.advq)) err(where, `разряд наречия «${w.advq}»: можно ${ADVQ_ORDER.join(', ')}`);
      else if (!lexemes(r.bt.t).some((x) => x.pos === 'adv')) err(where, `«${r.bt.t}» в грамматической базе не прыслоўе — разряд не к месту`);
    }
    // спряжение: последняя цифра тега глагола в грамматической базе (VIMN1, VDMN2); у всех лексем с формами настоящего времени одна
    let conj: { n: 1 | 2; ty: Bt } | undefined;
    if (w.conj) {
      const verbs = lexemes(r.bt.t).filter((x) => x.pos === 'verb' && x.forms.some((f) => /^R[123][SP]$/.test(f.t)));
      const ns = [...new Set(verbs.map((x) => x.ptag.slice(-1)))];
      const r2s = verbs.flatMap((x) => x.forms.filter((f) => f.t === 'R2S' && f.s && f.src === 'gdb'))[0];
      if (!verbs.length) err(where, `глагола «${r.bt.t}» с формами настоящего времени нет в грамматической базе`);
      else if (ns.length > 1 || ns[0] !== String(w.conj)) err(where, `спряжение ${w.conj}, а в грамматической базе: ${ns.join('/')}`);
      else if (!r2s) err(where, `нет формы 2-го лица с ударением в грамматической базе`);
      else {
        // «ты» + форма 2-го лица; ударение — номер гласной из грамматической базы
        const vowelPos = [...r2s.f].map((ch, i) => (isVowel(ch) ? i : -1)).filter((i) => i >= 0);
        const at = vowelPos[Number(r2s.s) - 1];
        // после «ты» безударное «у» в начале — «ў» (§ 101): ты ўстаеш
        const f = /^у/.test(r2s.f) && Number(r2s.s) > 1 ? `ў${r2s.f.slice(1)}` : r2s.f;
        conj = { n: w.conj, ty: { t: `ты ${f}`, s: at !== undefined && vowelPos.length > 1 ? [3 + at] : [] } };
      }
    }
    if (w.number) {
      // у всех омонимов число должно совпадать, иначе ответ неоднозначен
      const kinds = [...new Set(nouns.map(lexNumber))];
      if (!kinds.length) err(where, `слова «${r.bt.t}» нет в грамматической базе — число не проверить`);
      else if (kinds.length > 1 || kinds[0] !== w.number) err(where, `число ${w.number}, а в грамматической базе: ${kinds.join('/')}`);
    }
    if (!lessonIds.has(w.lesson)) err(where, `нет урока ${w.lesson}`);
    if (!w.ru?.length) err(where, 'нет перевода');
    (w.ru ?? []).forEach((ru, j) => checkRu(`${where}.ru[${j}]`, ru));
    // варианты написания принимаются в ответах, ударение у них не показывается: проверяем только словарь и линтер
    for (const a of w.alt ?? []) for (const i of lintText(a.split("+").join(""), LINT)) err(`${where}.alt «${a}»`, `линтер: ${i.code} «${i.word}»`);
    if (w.digraph && !/д[зж]/i.test(r.bt.t)) err(where, 'digraph: в слове нет «дз» или «дж»');
    const note = w.note ? { be: bt(`${where}.note.be`, w.note.be, 'be').bt, ru: bt(`${where}.note.ru`, w.note.ru, 'ru').bt } : undefined;
    words.push({
      id,
      be: r.bt,
      ru: w.ru,
      alt: (w.alt ?? []).map((a) => a.split('+').join('')),
      lesson: w.lesson,
      stressAmb: r.amb,
      stressManual: r.manual,
      digraph: !!w.digraph,
      homograph: !!w.homograph,
      ...(w.gender ? { gender: w.gender } : {}),
      ...(w.number ? { number: w.number } : {}),
      ...(w.pos ? { pos: w.pos } : {}),
      ...(w.advq ? { advq: w.advq } : {}),
      ...(conj ? { conj } : {}),
      ...(note ? { note } : {}),
      status: 'ai_verified',
    });
  });

  const gaps: GapItem[] = [];
  const GAP = /\[([^\]]*\|[^\]]*)\]/;
  src.gaps.forEach((g, i) => {
    const where = `${tag}.gaps[${i}] ${g.id}`;
    if (g.status === 'needs_review') {
      skipped.push(where);
      return;
    }
    if (!rulesAll.has(g.rule)) err(where, `нет правила ${g.rule}`);
    if (!lessonIds.has(g.lesson)) err(where, `нет урока ${g.lesson}`);
    const m = g.be.match(GAP);
    if (!m || m.index === undefined) {
      err(where, 'нет пропуска [а|б]');
      return;
    }
    const options = m[1]!.split('|');
    const fill = (o: string) => g.be.slice(0, m.index) + o + g.be.slice(m.index! + m[0].length);
    // ручное ударение — для слов словаря, которых нет в грамматической базе (гарадзкі: в грамматической базе только «гарадскі»)
    const right = bt(where, fill(options[0]!), 'be', new Set((g.manualStress ?? []).map((x) => x.toLowerCase())));
    const startPlain = g.be.slice(0, m.index).split('+').join('').length;
    const multi = parseMarked(fill(options[0]!), 'be').tokens.length > 1;
    const spacing = isSpacingGap(options);
    if (spacing) checkSpacingGap(where, right.bt.t, [startPlain, startPlain + options[0]!.length], options, multi);
    const punct = isPunctGap(options);
    if (punct) checkPunctGap(where, g.be, m.index, m[0].length, options, multi);
    options.slice(1).forEach((o) => {
      if (spacing) return; // «разам, асобна ці праз злучок» проверено выше
      if (punct) return; // знак препинания: слова те же, линтер знаков не проверяет
      const wrong = parseMarked(fill(o), 'be');
      // большая или маленькая буква: проверяем написание с учётом регистра
      if (options.every((x) => x.toLowerCase() === options[0]!.toLowerCase())) {
        const okTok = tokenAt(right.bt.t, startPlain);
        const badTok = tokenAt(wrong.bt.t, startPlain);
        if (!exactForms.has(okTok)) err(where, `«${okTok}» нет в словаре с таким регистром`);
        if (exactForms.has(badTok)) err(where, `неправильный вариант «${badTok}» тоже есть в словаре`);
        return;
      }
      checkWrongNot1918(where, multi ? tokenAt(wrong.bt.t, startPlain) : wrong.bt.t);
      if (!multi) {
        const w = wrong.bt.t.toLowerCase().replace(/[.,!?«»]/g, '').trim();
        if (lexicon.has(w)) err(where, `неправильный вариант «${w}» — тоже слово словаря, задание двусмысленное`);
      } else {
        // ошибку должен поймать линтер или проверка не/ня, без/бяз по § 94
        const issues = lintText(wrong.lintParts.join(' '), LINT);
        const ne = wrong.lintParts.flatMap((part) => checkNeNya(part, (w) => right.stressMap.get(w.toLowerCase()) ?? 0, true));
        if (issues.length === 0 && ne.length === 0) err(where, `неправильный вариант «${wrong.bt.t}» линтер не считает ошибкой`);
      }
    });
    if (new Set(options).size !== options.length) err(where, 'варианты повторяются');
    if (g.ru !== undefined) checkRu(`${where}.ru`, g.ru);
    gaps.push({
      id: g.id,
      rule: g.rule,
      lesson: g.lesson,
      text: right.bt,
      at: [startPlain, startPlain + options[0]!.length],
      options,
      answer: 0,
      kind: multi ? 'sentence' : 'word',
      ...(g.ru ? { ru: g.ru } : {}),
      status: 'ai_verified',
    });
  });
  const splits: SplitItem[] = [];
  (src.splits ?? []).forEach((s, i) => {
    const where = `${tag}.splits[${i}] ${s.id}`;
    if (s.status === 'needs_review') {
      skipped.push(where);
      return;
    }
    if (!rulesAll.has(s.rule)) err(where, `нет правила ${s.rule}`);
    if (!lessonIds.has(s.lesson)) err(where, `нет урока ${s.lesson}`);
    const word = bt(where, s.word, 'be').bt;
    s.options.forEach((o, j) => {
      if (o.split('-').join('') !== word.t) err(where, `вариант «${o}» — не то же слово`);
      const ok = splitValid(o);
      if (j === 0 && !ok) err(where, `правильный вариант «${o}» нарушает правила переноса`);
      if (j > 0 && ok) err(where, `неверный вариант «${o}» на самом деле допустим`);
    });
    if (new Set(s.options).size !== s.options.length) err(where, 'варианты повторяются');
    splits.push({ id: s.id, rule: s.rule, lesson: s.lesson, word, options: s.options, answer: 0, status: 'ai_verified' });
  });

  const forms: FormItem[] = [];
  (src.forms ?? []).forEach((f, i) => {
    const where = `${tag}.forms[${i}] ${f.id}`;
    if (f.status === 'needs_review') {
      skipped.push(where);
      return;
    }
    if (!rulesAll.has(f.rule)) err(where, `нет правила ${f.rule}`);
    if (!lessonIds.has(f.lesson)) err(where, `нет урока ${f.lesson}`);
    const base = bt(`${where}.base`, f.base, 'be');
    const right = bt(`${where}.options[0]`, f.options[0] ?? '', 'be');
    const lemmaSrc = f.lemma ?? f.base;
    const lemmaTok = parseMarked(lemmaSrc, 'be').tokens;
    const rightTok = parseMarked(f.options[0] ?? '', 'be').tokens;
    if (lemmaTok.length !== 1 || rightTok.length !== 1 || parseMarked(f.base, 'be').tokens.length !== 1) {
      err(where, 'исходное слово, лемма и форма — по одному слову');
      return;
    }
    // омонимы различаем по ударению: рака+ (река) и ра+ка — разные лексемы
    const stressNo = (t: MarkedToken) => t.stress[0] ?? (vowelsIn(t.w) === 1 ? 1 : [...t.w.toLowerCase()].filter(isVowel).indexOf('ё') + 1);
    const want = stressNo(lemmaTok[0]!);
    const lx = lexemes(lemmaTok[0]!.w).filter((x) => !x.gdbLemma || !plusStress(x.gdbLemma) || plusStress(x.gdbLemma) === want);
    // предложение: правильная форма на месте «___» — весь текст проходит обычные проверки
    let ctx: { bt: Bt; at: [number, number] } | undefined;
    if (f.ctx !== undefined) {
      const idx = f.ctx.indexOf('___');
      if (idx < 0 || f.ctx.indexOf('___', idx + 3) >= 0) err(where, 'в ctx должно быть ровно одно «___»');
      else {
        const full = bt(`${where}.ctx`, f.ctx.slice(0, idx) + f.options[0] + f.ctx.slice(idx + 3), 'be');
        const p = plainOf(f.ctx.slice(0, idx)).length;
        const at: [number, number] = [p, p + right.bt.t.length];
        if (full.bt.t.slice(at[0], at[1]) !== right.bt.t) err(where, 'не удалось найти форму в предложении');
        ctx = { bt: full.bt, at };
      }
    }
    if (!lx.length) {
      err(where, `слова «${f.base}» нет в грамматической базе`);
      return;
    }
    // «два ярмы» — форма при числах 2, 3, 4 (§ 27): в базе у неё своя метка QP
    const tagged = lx.flatMap((x) => x.forms.filter((m) => m.t === f.tag || (f.tag === 'NP' && m.t === 'QP')));
    // форма в начале предложения пишется с большой буквы («Чый гэта…»), в грамматической базе — с маленькой
    const ok = tagged.filter((m) => m.f === right.bt.t.toLowerCase());
    if (!ok.length) err(where, `«${right.bt.t}» — не форма ${f.tag} слова «${base.bt.t}» (в грамматической базе: ${[...new Set(tagged.map((m) => m.f))].join(', ') || 'нет'})`);
    else if (ok.every((m) => m.t === 'QP') && !/(^|\s)(два|дзве|тры|чатыры|абодва|абедзве)\s/iu.test(plainOf(f.ctx ?? ''))) err(where, `«${right.bt.t}» бывает только при числах 2, 3, 4 — нужно предложение с числом`);
    else if (ok.every((m) => m.s && Number(m.s) !== stressNo(rightTok[0]!))) err(where, `ударение «${f.options[0]}» не как в грамматической базе (${ok.map((m) => m.s).join('|')})`);
    const allForms = new Set(lx.flatMap((x) => x.forms.map((m) => m.f)));
    const lines = new Set(lx.flatMap((x) => x.lines ?? []));
    f.options.slice(1).forEach((o) => {
      if (/[+~\s]/.test(o) || !/^[\p{Script=Cyrillic}’-]+$/u.test(o)) err(where, `неверный вариант «${o}»: одно слово без ударения`);
      if (tagged.some((m) => m.f === o.toLowerCase())) err(where, `неверный вариант «${o}» — тоже форма ${f.tag}`);
      checkWrongNot1918(where, o);
      // форма из той же строки словаря, но без тега в грамматической базе — непонятно, ошибка ли это
      const dictLines = formIdx.get(o.toLowerCase()) ?? [];
      if (!allForms.has(o.toLowerCase()) && dictLines.some((l) => lines.has(l))) err(where, `«${o}» есть в словаре среди форм «${base.bt.t}» — вариант неоднозначен`);
    });
    if (new Set(f.options.map((o) => o.split('+').join('').toLowerCase())).size !== f.options.length) err(where, 'варианты повторяются');
    // ввод формы: другие верные формы того же тега; у винительного разные формы — это живое и неживое
    const also = [...new Set(tagged.map((m) => m.f))].filter((x) => x !== right.bt.t.toLowerCase() && lexicon.has(x));
    const accusative = /A[SP]$/.test(f.tag);
    // ступени сравнения: «самая доўгая» — тоже верно, поэтому «найдаўжэйшая» вводом не спрашиваем
    const degree = ['ADJ-05', 'ADJ-06', 'ADV-04'].includes(f.rule);
    if (f.ru !== undefined) checkRu(`${where}.ru`, f.ru);
    forms.push({
      id: f.id,
      rule: f.rule,
      lesson: f.lesson,
      base: base.bt,
      tag: f.tag,
      form: right.bt,
      options: [right.bt.t, ...f.options.slice(1)],
      answer: 0,
      ...(base.amb ? { stressBase: true } : {}),
      ...(ctx ? { ctx: ctx.bt, at: ctx.at } : {}),
      ...(f.ru ? { ru: f.ru } : {}),
      ...(degree || (accusative && also.length) ? { noType: true } : also.length ? { also } : {}),
      ...(ctx && f.ru && f.options.slice(1).some((o) => lexicon.has(o.toLowerCase())) ? { needRu: true as const } : {}),
      status: 'ai_verified',
    });
  });

  // разбор предложения: выделенные слова сверяются с грамматической базой (§ 105–107)
  const parses: ParseItem[] = [];
  const SPAN = /\[([^\]|]+)\]/;
  (src.parses ?? []).forEach((p, i) => {
    const where = `${tag}.parses[${i}] ${p.id}`;
    if (p.status === 'needs_review') {
      skipped.push(where);
      return;
    }
    if (!rulesAll.has(p.rule)) err(where, `нет правила ${p.rule}`);
    if (!lessonIds.has(p.lesson)) err(where, `нет урока ${p.lesson}`);
    if (!(p.ask in PARSE_CHOICES)) {
      err(where, `неизвестный вопрос ${p.ask}`);
      return;
    }
    if (!PARSE_CHOICES[p.ask].includes(p.answer)) err(where, `ответ «${p.answer}» не из вариантов ${PARSE_CHOICES[p.ask].join(', ')}`);
    const m = p.be.match(SPAN);
    if ((p.be.match(/\[/g) ?? []).length > 1) err(where, 'выделение [ … ] — одно');
    if (p.ask === 'part' && !m) err(where, 'для «часціна сказа» выделите слова в [ ]');
    const plainText = m ? p.be.slice(0, m.index) + m[1] + p.be.slice(m.index! + m[0].length) : p.be;
    const full = bt(where, plainText, 'be', new Set((p.manualStress ?? []).map((x) => x.toLowerCase())));
    let at: [number, number] | undefined;
    if (m) {
      const s0 = plainOf(p.be.slice(0, m.index)).length;
      at = [s0, s0 + plainOf(m[1]!).length];
      const t = full.bt.t;
      if (t.slice(at[0], at[1]) !== plainOf(m[1]!)) err(where, 'не удалось найти выделенные слова в тексте');
      if ((at[0] > 0 && /[\p{L}’]/u.test(t[at[0] - 1]!)) || (at[1] < t.length && /[\p{L}’]/u.test(t[at[1]]!))) err(where, 'выделять можно только целые слова');
    }
    // слова, о которых вопрос: выделенные или весь сказ
    const scope = at ? full.bt.t.slice(at[0], at[1]) : full.bt.t;
    const toks = [...scope.matchAll(/[\p{L}’]+/gu)].map((x) => x[0]);
    const sentToks = [...(at && p.ask !== 'part' ? scope : full.bt.t).matchAll(/[\p{L}’]+/gu)].map((x) => x[0]);
    const nom = (ws: string[]) => ws.some((w) => formIs(w, NOUNISH, TAG_NOM));
    const finite = (ws: string[]) => ws.some((w) => formIs(w, ['verb'], TAG_FINITE));
    const say = (msg: string) => err(where, `${msg} (по грамматической базе) — проверьте разбор`);
    if (p.ask === 'part') {
      const first = toks[0] ?? '';
      if (p.answer === 'subj' && !nom(toks)) say('дзейнік должен стоять в назоўным склоне (§ 105), а такой формы у выделенного слова нет');
      if (p.answer === 'pred' && !finite(toks)) say('в сказніке нет спрягаемой формы дзеяслова');
      if (p.answer === 'attr' && !toks.some((w) => formIs(w, ['adj', 'pron', 'num', 'participle'], /^[MFNP0X][NGDAIL][SP]$/))) say('азначэнне — прымета, займя або чысло, а здесь таких форм нет');
      if (p.answer === 'obj' && !toks.some((w) => formIs(w, NOUNISH, TAG_OBL))) say('дапаўненне — імя або займя ва ўскосным склоне, а здесь таких форм нет');
      if (p.answer === 'adv' && !(toks.length === 1 ? formIs(first, ['adv'], /^P?$/) : formIs(first, ['prep'], /^$/) && toks.slice(1).some((w) => formIs(w, NOUNISH, TAG_OBL))))
        say('акалічнасць — прыслоўе або прыймя з імем, а здесь не так');
      if (p.answer !== 'pred' && finite(toks)) say('в выделенном есть спрягаемый дзеяслоў — это сказнік?');
    } else if (p.ask === 'size') {
      if (!finite(sentToks)) say('в сказе нет спрягаемого дзеяслова');
      if (p.answer === 'short' && !(sentToks.length === 2 && nom(sentToks))) say('кароткі сказ — только дзейнік и сказнік (два слова)');
      if (p.answer === 'ext' && sentToks.length < 3) say('развіты сказ — больше двух слов');
    } else if (p.ask === 'subject') {
      if (p.answer === 'has' && !(nom(sentToks) && finite(sentToks))) say('в поўным сказе есть дзейнік (назоўны склон) и сказнік');
      if (p.answer === 'implied' && (!finite(sentToks) || sentToks.some((w) => formIs(w, ['pron'], TAG_NOM)))) say('в няпоўным сказе есть сказнік, а займя-дзейніка нет');
      if (p.answer === 'none' && !(sentToks.some((w) => formIs(w, ['verb'], TAG_IMPERS)) || (!finite(sentToks) && sentToks.some((w) => formIs(w, ['adv'], /^P$/)))))
        say('безасабовы сказ: дзеяслоў у 3-й асобе адзіночнага ліку або ў ніякім родзе (світае, сцямнела) ці прыслоўе (холадна)');
      if (p.answer === 'none' && sentToks.some((w) => formIs(w, ['pron'], TAG_NOM))) say('в безасабовым сказе не бывает займя-дзейніка');
    }
    if (p.ru !== undefined) checkRu(`${where}.ru`, p.ru);
    parses.push({
      id: p.id,
      rule: p.rule,
      lesson: p.lesson,
      text: full.bt,
      ...(at ? { at } : {}),
      ask: p.ask,
      answer: p.answer,
      choices: [...PARSE_CHOICES[p.ask]],
      ...(p.ru ? { ru: p.ru } : {}),
      status: 'ai_verified',
    });
  });
  // «часціна сказа»: варианты — только части, которые уже есть в заданиях урока (в первом уроке — дзейнік и сказнік)
  for (const p of parses.filter((x) => x.ask === 'part')) {
    const used = new Set(parses.filter((x) => x.ask === 'part' && x.lesson === p.lesson).map((x) => x.answer));
    p.choices = PART_ORDER.filter((c) => used.has(c));
    if (p.choices.length < 2) err(`${tag}.parses ${p.id}`, 'в уроке нужны задания хотя бы на две часціны сказа');
  }

  // карточки вставок, переносов, форм и разбора делят одно пространство имён «o:»
  for (const id of [...gaps.map((g) => g.id), ...splits.map((s) => s.id), ...forms.map((f) => f.id), ...parses.map((p) => p.id)]) {
    if (itemIds.has(id)) err(tag, `повтор id ${id} (вставки, переносы, формы и разбор — во всём курсе)`);
    itemIds.add(id);
  }

  const lessons: Lesson[] = src.lessons.map((l, i) => {
    const where = `${tag}.lessons[${i}] ${l.id}`;
    for (const r of l.rules) {
      if (!rulesAll.has(r)) err(where, `нет правила ${r}`);
      if (!meta.rules.includes(r)) warnings.push(`${where}: правило ${r} не из списка раздела`);
    }
    for (const d of l.drills ?? []) if (!DRILLS.includes(d)) err(where, `неизвестное упражнение ${d}`);
    const lw = words.filter((w) => w.lesson === l.id);
    if (lw.length < 4) err(where, `слов меньше 4 (${lw.length}) — не получится задание «пары»`);
    if ((l.drills ?? []).includes('digraph') && !lw.some((w) => w.digraph)) err(where, 'digraph без слов с пометкой digraph');
    if ((l.drills ?? []).includes('semivowel') && !lw.some((w) => /^[^ ]*$/.test(w.id) && (w.id.match(/[ўй]/g) ?? []).length === 1))
      err(where, 'semivowel: нет слова с одной «ў» или «й»');
    if ((l.drills ?? []).includes('gender') && lw.filter((w) => w.gender && w.gender !== 'c').length < 2) err(where, 'gender: меньше двух слов с родом');
    if ((l.drills ?? []).includes('jot') && !lw.some((w) => /[яеёю]/i.test(w.id))) err(where, 'jot: нет слов с я, е, ё, ю');
    if ((l.drills ?? []).includes('advq') && new Set(lw.filter((w) => w.advq).map((w) => w.advq)).size < 2) err(where, 'advq: нужны наречия хотя бы двух разрядов');
    if ((l.drills ?? []).includes('number') && new Set(lw.filter((w) => w.number).map((w) => w.number)).size < 2) err(where, 'number: нужны слова хотя бы двух видов числа');
    if ((l.drills ?? []).includes('stress') && lw.filter(canStress).length < 2) err(where, 'stress: меньше двух слов для задания на ударение');
    // каждое упражнение урока должно получаться из его слов
    for (const d of l.drills ?? []) if (DRILLS.includes(d) && drillTasks(d, lw, 1, rng(1), 'chk').length === 0) err(where, `упражнение ${d} не получается из слов урока`);
    return {
      id: l.id,
      be: bt(`${where}.be`, l.be, 'be').bt,
      ru: l.ru,
      rules: l.rules,
      words: lw.map((w) => w.id),
      gaps: gaps.filter((g) => g.lesson === l.id).map((g) => g.id),
      splits: splits.filter((s) => s.lesson === l.id).map((s) => s.id),
      forms: forms.filter((f) => f.lesson === l.id).map((f) => f.id),
      ...(parses.some((p) => p.lesson === l.id) ? { parses: parses.filter((p) => p.lesson === l.id).map((p) => p.id) } : {}),
      drills: l.drills ?? [],
    };
  });

  const explain: Record<string, RuleExplain> = {};
  for (const [id, e] of Object.entries(src.explain)) {
    const where = `${tag}.explain.${id}`;
    if (!rulesAll.has(id)) err(where, 'нет такого правила');
    const man = new Set((e.manualStress ?? []).map((x) => x.toLowerCase()));
    explain[id] = {
      be: bt(`${where}.be`, e.be, 'be', man).bt,
      ru: bt(`${where}.ru`, e.ru, 'ru', man).bt,
      ex: (e.ex ?? []).map((x, j) => bt(`${where}.ex[${j}]`, x, 'be', man).bt),
      ...(e.n1918 ? { n1918: { be: bt(`${where}.n1918.be`, e.n1918.be, 'be', man).bt, ru: bt(`${where}.n1918.ru`, e.n1918.ru, 'ru', man).bt } } : {}),
      status: 'ai_verified',
    };
  }
  // покрытие: каждое правило раздела объяснено и есть в уроке
  for (const r of meta.rules) {
    if (!explain[r]) err(tag, `правило ${r} без объяснения`);
    if (!lessons.some((l) => l.rules.includes(r))) err(tag, `правило ${r} не входит ни в один урок`);
  }
  for (const s of skipped) warnings.push(`пропущено (needs_review): ${s}`);
  return { n: src.section, words, gaps, splits, forms, ...(parses.length ? { parses } : {}), lessons, explain };
}

// ---------- запуск ----------
const srcDir = resolve(P.curated, 'course');
const outDir = ensureDir(resolve(ROOT, 'public/data/course'));
const files = existsSync(srcDir) ? readdirSync(srcDir).filter((f) => /^s\d\d\.json$/.test(f)).sort() : [];
const built = new Map<number, SectionData>();
const sources = files.map((f) => ({ f, src: JSON.parse(readFileSync(resolve(srcDir, f), 'utf8')) as SrcSection }));
// какие леммы понадобятся из грамматической базы (род, число, формы) — чтобы прочитать большой файл один раз
const plainOf = (s: string) => s.split('+').join('').split('~').join('');
for (const { src } of sources) {
  for (const w of src.words) {
    if (w.gender || w.number) neededLemmas.add(w.genderLemma ?? plainOf(w.be));
    if (w.pos || w.conj || w.advq) neededLemmas.add(plainOf(w.be));
    // часть речи каждого слова — для похожих неверных вариантов в «слове в контексте»
    if (!w.be.includes(' ')) for (const k of formKeys(plainOf(w.be))) neededForms.add(k);
  }
  for (const f of src.forms ?? []) neededLemmas.add(plainOf(f.lemma ?? f.base));
  // разбор предложения и плитки перевода: все слова предложений ищутся в лексиконе по форме
  const texts = [...(src.parses ?? []).map((p) => p.be), ...src.gaps.map((g) => g.be.replace(/\[([^\]|]*)\|[^\]]*\]/g, '$1')), ...(src.forms ?? []).map((f) => (f.ctx ?? '').replace('___', f.options[0] ?? ''))];
  for (const t of texts) for (const m of plainOf(t).matchAll(/[\p{L}’]+/gu)) for (const k of formKeys(m[0])) neededForms.add(k);
}
// дополнительные задания (data/curated/practice): таблицы форм и столбцы с проверкой по грамматической базе
const practiceSrc = readPractice();
// тексты для чтения: каждое слово ищется в лексиконе по форме
const textsSrc = readTexts();
for (const w of textWords(textsSrc)) for (const k of formKeys(w)) neededForms.add(k);
for (const l of practiceLemmas(practiceSrc)) neededLemmas.add(l);
// формы 1918 г. из пометок n1918 (без знаков ударения; и как в учебнике, и в спрошчаным напісанні)
for (const { src } of sources)
  for (const e of Object.values(src.explain ?? {}))
    for (const t of e.n1918 ? [e.n1918.be, e.n1918.ru] : [])
      for (const m of t.matchAll(/\{\{!([^}]*)\}\}/g)) {
        const w = plainOf(m[1]!).toLowerCase().trim();
        if (!/\p{L}.*\p{L}/u.test(w)) continue; // отдельные буквы ({{!ь}}) — не слова
        marked1918.add(w);
        marked1918.add(nw(w));
      }
// беларусские строки, зашитые в упражнения, проверяются так же, как данные курса
for (const [c, q] of CASE_QUESTIONS) bt(`generate.CASE_QUESTIONS.${c}`, q, 'be');
for (const [w, ru] of DIGRAPH_TWO) {
  const at = `generate.DIGRAPH_TWO «${w}»`;
  if (!/^(?:ад|пад|над)[зж]/.test(bt(at, w, 'be').bt.t)) err(at, 'нужен стык приставки ад-, пад-, над- и корня на з, ж');
  checkRu(at, ru);
}
for (const { f, src } of sources) {
  const meta = course.sections.find((s) => s.n === src.section);
  if (!meta) {
    err(f, `раздела ${src.section} нет в course.json`);
    continue;
  }
  built.set(src.section, buildSection(src, meta));
}

// синонимы во всём курсе: слово засчитывается и там, где основной перевод другого слова есть среди его переводов
{
  const all = [...built.values()].flatMap((s) => s.words);
  const { also, not } = readSynonyms();
  const ids = new Set(all.map((w) => w.id));
  for (const [k, list] of [...Object.entries(also), ...Object.entries(not)]) {
    const at = `course-synonyms.json «${k}»`;
    if (!ids.has(k)) err(at, 'такого слова нет в курсе');
    for (const s of list) for (const part of s.toLowerCase().split(' ')) if (!lexicon.has(part)) err(at, `«${part}» нет в словаре`);
  }
  for (const w of all) {
    const syn = [...all.filter((o) => o.id !== w.id && o.ru.includes(w.ru[0]!)).flatMap((o) => [o.be.t, ...o.alt]), ...(also[w.id] ?? [])].filter((s) => s !== w.be.t && !w.alt.includes(s));
    if (syn.length) w.syn = [...new Set(syn)];
  }
}

const practiceCtx: PracticeCtx = {
  bt,
  err,
  checkRu,
  rules: rulesAll,
  hasWord: (w) => lexicon.has(w.toLowerCase()),
  lexemes,
  checkWrong: checkWrongNot1918,
  old: marked1918,
  classOf: wordClass,
  sections: [...built.values()],
};
const practice = buildPractice(practiceSrc, practiceCtx);
practice.avoid = avoidTiles([...built.values()], new Set(practice.names), (w) =>
  formKeys(w).flatMap((k) => formLexemes(k).flatMap((x) => x.forms.filter((f) => f.f === k).map((f) => ({ lemma: x.lemma.toLowerCase(), tag: `${x.pos}:${f.t}` })))),
);
const texts = buildTexts(textsSrc, practiceSrc.stress, { ...practiceCtx, formLexemes, formKeys });

// матрица покрытия: каждое правило тренируют не меньше трёх видов заданий
const coverage = errors.length ? [] : ruleCoverage([...rulesAll], [...built.values()], practice);
for (const c of coverage) if (c.kinds.length < MIN_KINDS) err(c.rule, `видов заданий: ${c.kinds.length} (${c.kinds.join(', ')}), нужно не меньше ${MIN_KINDS}`);

// переименования карточек (смена написания и т. п.): приложение переносит по ним прогресс ученика
interface Renames { version: string; cards: Record<string, string> }
let renames: Renames | null = null;
{
  const rp = resolve(P.curated, 'renames.json');
  if (existsSync(rp)) {
    const r = JSON.parse(readFileSync(rp, 'utf8')) as Renames;
    const wordIds = new Set([...built.values()].flatMap((s) => s.words.map((w) => 'w:' + w.id)));
    const taskIds = new Set([...built.values()].flatMap((s) => [...s.gaps, ...s.splits, ...s.forms, ...(s.parses ?? [])].map((x) => 'o:' + x.id)));
    const exists = (id: string) => wordIds.has(id) || taskIds.has(id);
    for (const [from, to] of Object.entries(r.cards)) {
      if (exists(from)) err('renames.json', `старый id «${from}» снова есть в курсе — переименование сломает карточку`);
      // цепочки (а → б → в) разрешаются в приложении; конец цепочки должен быть в курсе
      let end = to;
      for (let i = 0; i < 10 && r.cards[end]; i++) end = r.cards[end]!;
      // карточки слов из словаря («d:…») проверяет сборка словаря
      if (!end.startsWith('d:') && !exists(end)) err('renames.json', `новый id «${end}» (из «${from}») не найден в курсе`);
    }
    renames = { version: r.version, cards: r.cards };
  }
}

const allExplain: Record<string, RuleExplain> = {};
for (const s of built.values()) Object.assign(allExplain, s.explain);
const index: CourseIndex = {
  sections: course.sections.map((s) => {
    const d = built.get(s.n);
    const text = texts.texts.find((t) => t.section === s.n);
    return {
      n: s.n,
      level: s.level,
      be: s.be,
      ru: s.ru,
      rules: s.rules,
      ready: !!d,
      lessons: d ? d.lessons.map((l) => ({ id: l.id, be: l.be, ru: l.ru })) : [],
      ...(text ? { text: { id: text.id, title: text.title } } : {}),
    };
  }),
};

const words = [...built.values()].reduce((n, s) => n + s.words.length, 0);
const gapsN = [...built.values()].reduce((n, s) => n + s.gaps.length, 0);
const splitsN = [...built.values()].reduce((n, s) => n + s.splits.length, 0);
const formsN = [...built.values()].reduce((n, s) => n + s.forms.length, 0);
const lessonsN = [...built.values()].reduce((n, s) => n + s.lessons.length, 0);
const parsesN = [...built.values()].reduce((n, s) => n + (s.parses ?? []).length, 0);
const report = [
  '# Сборка курса',
  '',
  `Разделов с уроками: ${built.size} из ${course.sections.length}; уроков: ${lessonsN}; слов и фраз: ${words}; вставок букв и знаков: ${gapsN}; заданий на перенос: ${splitsN}; заданий «выбери форму»: ${formsN}; разбор предложения: ${parsesN}; объяснений правил: ${Object.keys(allExplain).length}.`,
  '',
  `Ударения: по грамматической базе — ${stats.gdb}, на «ё» — ${stats.yo}, односложные — ${stats.mono}, проверены вручную — ${stats.manual}; служебные слова без ударения (§ 94) — ${clitics}.`,
  '',
  '## Ударения, проверенные вручную (не из базы)',
  ...(manualList.length ? manualList.map((m) => `- ${m}`) : ['- нет']),
  '',
  '## Омографы (в базе несколько ударений; заданий на ударение по ним нет)',
  ...(ambList.size ? [...ambList].sort().map((m) => `- ${m}`) : ['- нет']),
  '',
  '## Предупреждения',
  ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['- нет']),
  '',
  '## Ошибки',
  ...(errors.length ? errors.map((e) => `- ${e}`) : ['- нет']),
  '',
].join('\n');
writeFileSync(resolve(ensureDir(P.reports), 'course.md'), report);
writeFileSync(resolve(P.reports, 'practice.md'), practiceReport(practice));
if (coverage.length) writeFileSync(resolve(P.reports, 'coverage.md'), coverageReport(coverage, practice));

if (errors.length) {
  console.error(`ОШИБКИ (${errors.length}):\n` + errors.map((e) => '  ' + e).join('\n'));
  console.error('Данные курса НЕ записаны. Отчёт: data/reports/course.md');
  process.exit(1);
}
for (const [n, d] of built) writeFileSync(resolve(outDir, `s${String(n).padStart(2, '0')}.json`), JSON.stringify(d));
writeFileSync(resolve(outDir, 'index.json'), JSON.stringify(index));
writeFileSync(resolve(ROOT, 'public/data/explain.json'), JSON.stringify(allExplain));
writeFileSync(resolve(ROOT, 'public/data/practice.json'), JSON.stringify(practice));
writeFileSync(resolve(ROOT, 'public/data/texts.json'), JSON.stringify(texts));
writeFileSync(resolve(ROOT, 'public/data/original.json'), JSON.stringify(buildOriginal(draft1918)));
if (renames) writeFileSync(resolve(ROOT, 'public/data/renames.json'), JSON.stringify(renames));
console.log(`Готово: разделов ${built.size}, уроков ${lessonsN}, слов ${words}, вставок ${gapsN}, переносов ${splitsN}, форм ${formsN}, разбора ${parsesN}. Предупреждений: ${warnings.length}. Отчёт: data/reports/course.md`);
