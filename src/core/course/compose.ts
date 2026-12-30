/**
 * Составление занятий: урок, итоговое повторение раздела, контрольная уровня, повторение по карточкам,
 * тренировка правила, «Мастер форм» и быстрый раунд. Сами задания — в generate.ts и practice.ts.
 *
 * Урок: сначала знакомство со словом и узнавание, потом пары, вспоминание (ввод, сборка фразы, выбор),
 * правила и повторение старых слов вперемешку (interleaving). Всё детерминировано от seed.
 */
import type { CourseWord, FormItem, GapItem, Lesson, ParseItem, PracticeData, SectionData, SplitItem } from './types.ts';
import {
  MAX_GRADED,
  MIN_EXTRAS,
  RULE_DRILL,
  buildTask,
  canStress,
  choiceTask,
  drillTasks,
  formTask,
  gapTask,
  inputTask,
  isPhrase,
  parseTask,
  pick,
  rng,
  sameMeaning,
  shuffle,
  splitTask,
  wordCard,
  type Task,
} from './generate.ts';
import {
  antonymTask,
  canPretonic,
  canSyll,
  clozeTask,
  commaTask,
  deriveTask,
  digitsTask,
  emojiTask,
  exampleTask,
  fixTask,
  matchTask,
  oddRootTask,
  oddTask,
  orderTask,
  partsTask,
  pretonicTask,
  quizTask,
  replaceTask,
  schemeTask,
  sentencesOf,
  signTask,
  sortTask,
  soundTask,
  spellTask,
  syllTask,
  tableTask,
  typeFormTask,
  whyTask,
  wordBuildTask,
  type Rand,
  type Sentence,
} from './practice.ts';

/** Виды заданий, которыми можно тренировать правило (столбцы матрицы покрытия). */
export const RULE_KINDS = [
  'why', 'example', 'quiz', 'sort', 'match', 'sign',
  'gap', 'spell', 'fix', 'split', 'form', 'type', 'table', 'derive', 'parse', 'drill', 'stress',
  'comma', 'scheme', 'parts', 'wordbuild', 'root', 'syll', 'pretonic', 'sound', 'digits', 'replace',
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

/** Теория: узнать правило. Остальное — применить его. */
const THEORY: ReadonlySet<RuleKind> = new Set(['why', 'example', 'quiz', 'sort', 'match', 'sign']);
/** Основные виды — их урок ставит и без дополнительных данных. */
const BASIC: ReadonlySet<RuleKind> = new Set(['gap', 'split', 'form', 'parse', 'drill', 'stress']);

export type Maker = (r: Rand, id: string) => Task | null;

/** Откуда берём задания: разделы, дополнительные данные и слова (по умолчанию — все слова разделов). */
export interface Material {
  sections: SectionData[];
  practice?: PracticeData | undefined;
  words: CourseWord[];
}
export const materialOf = (sections: SectionData[], practice?: PracticeData): Material => ({ sections, practice, words: sections.flatMap((s) => s.words) });

/** Числа: § 47 — до ста, § 48 и дальше — до 1999. */
const DIGIT_RULES: Record<string, number> = { 'NUM-13': 1999 };

/** Все способы потренировать правило: вид задания → функции, каждая строит задание из своих данных. */
export function ruleMakers(rule: string, m: Material): Map<RuleKind, Maker[]> {
  const out = new Map<RuleKind, Maker[]>();
  const add = (kind: RuleKind, makers: Maker[]) => {
    if (makers.length) out.set(kind, [...(out.get(kind) ?? []), ...makers]);
  };
  const of = <T extends { rule: string }>(list: T[]) => list.filter((x) => x.rule === rule);
  const gaps = of(m.sections.flatMap((s) => s.gaps));
  const forms = of(m.sections.flatMap((s) => s.forms ?? []));
  add('gap', gaps.map((g): Maker => (r, id) => gapTask(g, r, id)));
  add('split', of(m.sections.flatMap((s) => s.splits ?? [])).map((s): Maker => (r, id) => splitTask(s, r, id)));
  add('form', forms.map((f): Maker => (r, id) => formTask(f, r, id)));
  add('parse', of(m.sections.flatMap((s) => s.parses ?? [])).map((p): Maker => (_r, id) => parseTask(p, id)));
  // упражнение ставим, только если для правила есть подходящее слово
  if (RULE_DRILL[rule] && drillFor(rule, m.words, rng(1), 'x')) add('drill', [(r, id) => drillFor(rule, m.words, r, id)]);
  if (rule === 'PHON-03') add('stress', m.words.filter(canStress).map((w): Maker => (_r, id) => ({ kind: 'stress', id, word: w, card: wordCard(w), rule, answer: w.be.s[0]! })));

  const d = m.practice;
  if (!d) return out;
  // теория
  if (whyTask(rule, d, rng(1), 'x')) add('why', [(r, id) => whyTask(rule, d, r, id)]);
  if (exampleTask(rule, d, rng(1), 'x')) add('example', [(r, id) => exampleTask(rule, d, r, id)]);
  add('quiz', of(d.quizzes).map((q): Maker => (r, id) => quizTask(q, r, id)));
  add('sort', of(d.sorts).map((s): Maker => (r, id) => sortTask(s, r, id)));
  add('match', d.matches.filter((x) => x.rule === rule).map((x): Maker => (r, id) => matchTask(x, r, id)));
  if (d.signs.some((s) => s.rule === rule)) add('sign', [(r, id) => signTask(rule, d, r, id)]);
  // орфография и формы
  add('spell', gaps.filter((g) => spellTask(g, rng(1), 'x')).map((g): Maker => (r, id) => spellTask(g, r, id)));
  add('fix', [
    ...gaps.filter((g) => fixTask({ gap: g }, rng(1), 'x')).map((g): Maker => (r, id) => fixTask({ gap: g }, r, id)),
    ...forms.filter((f) => fixTask({ form: f }, rng(1), 'x')).map((f): Maker => (r, id) => fixTask({ form: f }, r, id)),
  ]);
  add('type', forms.filter((f) => typeFormTask(f, 'x')).map((f): Maker => (_r, id) => typeFormTask(f, id)));
  add('table', of(d.tables).filter((t) => tableTask(t, rng(1), 'x')).map((t): Maker => (r, id) => tableTask(t, r, id)));
  add('derive', of(d.derive).map((x): Maker => (r, id) => deriveTask(x, r, id)));
  add('comma', of(d.commas).map((c): Maker => (_r, id) => commaTask(c, id)));
  add('scheme', of(d.schemes).map((s): Maker => (r, id) => schemeTask(s, r, id)));
  add('parts', of(d.parts).map((p): Maker => (_r, id) => partsTask(p, id)));
  add('wordbuild', of(d.parts).filter((p) => wordBuildTask(p, rng(1), 'x')).map((p): Maker => (r, id) => wordBuildTask(p, r, id)));
  add('sound', of(d.sounds).map((s): Maker => (r, id) => soundTask(s, r, id)));
  if (rule === 'WF-01') add('root', [(r, id) => oddRootTask(d, r, id)]);
  if (rule === 'PHON-01') add('syll', m.words.filter(canSyll).map((w): Maker => (_r, id) => syllTask(w, id)));
  if (rule === 'PHON-16') add('pretonic', m.words.filter(canPretonic).map((w): Maker => (_r, id) => pretonicTask(w, id)));
  if (rule === 'PRON-01') add('replace', m.words.filter((w) => replaceTask(w, 'x')).map((w): Maker => (_r, id) => replaceTask(w, id)));
  const max = DIGIT_RULES[rule];
  if (max) add('digits', [(r, id) => digitsTask(d, max, rule, r, id)]);
  return out;
}

/** Упражнение по правилу: генератор сам решает, какое правило сработало в слове, — ищем слово на нужное. */
const DRILL_ALIAS: Record<string, string> = { 'PHON-06': 'PHON-04', 'NOUN-01': 'NOUN-07', 'NOUN-02': 'NOUN-03', 'ADV-05': 'ADV-01' };
function drillFor(rule: string, words: CourseWord[], r: Rand, id: string): Task | null {
  const want = DRILL_ALIAS[rule] ?? rule;
  // сначала — среди всех слов, потом по одному: правил вроде «ь перад я, е, ё, ю» в курсе всего несколько слов
  for (const list of [...Array.from({ length: 12 }, () => words), ...shuffle(words, r).flatMap((w) => [[w], [w], [w]])]) {
    const t = drillTasks(RULE_DRILL[rule]!, list, 1, r, id)[0];
    if (t && t.kind === 'drill' && t.rule === want) return { ...t, rule };
  }
  return null;
}

/** Какими видами заданий правило тренируется на самом деле (для отчёта и проверки «не меньше трёх»). */
export const ruleKinds = (rule: string, m: Material): RuleKind[] => {
  const makers = ruleMakers(rule, m);
  return RULE_KINDS.filter((k) => makers.has(k));
};

/** О чём задание — чтобы в одном занятии не было двух одинаковых. */
export function taskKey(t: Task): string {
  switch (t.kind) {
    case 'choice':
      return `choice:${t.mode}:${t.word.id}`;
    case 'intro':
    case 'input':
    case 'build':
    case 'stress':
      return `${t.kind}:${t.word.id}`;
    case 'pairs':
      return `pairs:${t.words.map((w) => w.id).join()}`;
    case 'gap':
      return `gap:${t.gap.id}`;
    case 'drill': {
      const right = t.options[t.answer]!;
      return `${t.drill}:${t.target?.t ?? t.sign ?? t.title?.be.t ?? t.q?.be.t ?? ''}:${t.mark?.join() ?? ''}:${right.be?.t ?? right.bi?.be.t ?? right.text ?? right.key ?? ''}`;
    }
    case 'taps':
      return `${t.mode}:${t.expected.t}`;
    case 'order':
      return `order:${t.mode}:${t.expected.be?.t ?? t.expected.ru ?? ''}`;
    case 'sort':
      return `sort:${t.item.id}`;
    case 'match':
      return `match:${t.q?.be.t ?? t.prompt ?? ''}`;
    case 'table':
      return `table:${t.item.id}`;
    case 'type':
      return `type:${t.target.t}:${t.accepted[0]}`;
    case 'fix':
      return `fix:${t.expected.t}`;
    case 'read':
      return `read:${t.text.id}`;
  }
}

/** Источник задания: одно и то же предложение не спрашиваем дважды, даже разными видами. */
function sourceKey(t: Task): string {
  if (t.kind === 'gap') return t.gap.text.t;
  if (t.kind === 'fix' || t.kind === 'taps') return t.expected.t;
  if (t.kind === 'type') return t.gap ? t.target.t : `${t.target.t}:${t.expected.t}`;
  if (t.kind === 'order') return t.mode === 'ru' ? (t.source.be?.t ?? '') : (t.expected.be?.t ?? '');
  if (t.kind === 'drill' && (t.drill === 'form' || t.drill === 'spell' || t.drill === 'cloze')) return t.gap ? (t.target?.t ?? '') : `${t.target?.t ?? ''}:${t.expected?.t ?? ''}`;
  return taskKey(t);
}

/** По одному заданию каждого вида по кругу, без повторов. */
function rounds(makers: Map<RuleKind, Maker[]>, count: number, r: Rand, tag: string, used: Set<string>, allow: (k: RuleKind) => boolean = () => true): Task[] {
  const queues = shuffle([...makers.entries()].filter(([k]) => allow(k)), r).map(([, list]) => shuffle(list, r));
  const out: Task[] = [];
  for (let round = 0; round < 12 && out.length < count; round++) {
    for (const q of queues) {
      if (out.length >= count) break;
      const make = q[round % q.length]!;
      // у вида с одной функцией (пример к правилу, число) второй круг даёт другое задание
      if (round >= q.length && q.length > 1) continue;
      const t = make(r, `${tag}:${out.length}`);
      if (!t) continue;
      const key = sourceKey(t);
      if (used.has(key)) continue;
      used.add(key);
      out.push(t);
    }
  }
  return out;
}

/** Задания, где ответ пишут или собирают: в уроке они идут во второй половине. */
const ACTIVE: ReadonlySet<Task['kind']> = new Set(['type', 'fix', 'order', 'table', 'sort', 'taps']);

// ---------- урок ----------
export interface LessonInput {
  section: SectionData;
  lesson: Lesson;
  /** Уже знакомые слова из прошлых уроков — для повторения вперемешку. */
  known: CourseWord[];
  seed: number;
  /** Дополнительные виды заданий; без них урок состоит из основных. */
  practice?: PracticeData | undefined;
}

/** Слова для пар «слово — перевод»: с общим переводом (хай и няха́й — «пусть») вместе не ставим, иначе верных пар две. */
export function pairWords(words: CourseWord[], r: Rand): CourseWord[] {
  const out: CourseWord[] = [];
  for (const w of shuffle(words, r)) if (out.length < 5 && !out.some((x) => sameMeaning(x, w))) out.push(w);
  return out;
}

export function lessonTasks({ section, lesson, known, seed, practice }: LessonInput): Task[] {
  const r = rng(seed);
  const byId = new Map(section.words.map((w) => [w.id, w]));
  const words = lesson.words.map((id) => byId.get(id)!).filter(Boolean);
  const pool = section.words;
  const tag = lesson.id;
  const used = new Set<string>();
  const fresh = (list: Task[]) =>
    list.filter((t) => {
      const k = sourceKey(t);
      if (used.has(k)) return false;
      used.add(k);
      return true;
    });
  const head: Task[] = [];
  // 1) знакомство и сразу узнавание
  words.forEach((w, i) => {
    head.push({ kind: 'intro', id: `${tag}:intro:${i}`, word: w });
    head.push(choiceTask(w, 'be-ru', pool, r, `${tag}:rec:${i}`));
  });
  // 2) пары
  const matched = pairWords(words, r);
  const pairs: Task[] = matched.length >= 4 ? [{ kind: 'pairs', id: `${tag}:pairs`, words: matched }] : [];
  // 3) вспоминание: фраза — сборка, слово — по очереди ввод и выбор
  const recall: Task[] = words.map((w, i) =>
    isPhrase(w) ? buildTask(w, pool, r, `${tag}:build:${i}`) : i % 2 === 0 ? inputTask(w, `${tag}:in:${i}`) : choiceTask(w, 'ru-be', pool, r, `${tag}:say:${i}`),
  );
  // 4) правила: основные задания урока
  const own = { gaps: section.gaps.filter((g) => g.lesson === lesson.id), forms: (section.forms ?? []).filter((f) => f.lesson === lesson.id) };
  const gaps = fresh(shuffle(own.gaps, r).slice(0, 4).map((g, i) => gapTask(g, r, `${tag}:gap:${i}`)));
  const splitsT = shuffle((section.splits ?? []).filter((s) => s.lesson === lesson.id), r)
    .slice(0, 3)
    .map((s, i) => splitTask(s, r, `${tag}:split:${i}`));
  const formsT = fresh(shuffle(own.forms, r).slice(0, 4).map((f, i) => formTask(f, r, `${tag}:form:${i}`)));
  const parsesT = shuffle((section.parses ?? []).filter((p) => p.lesson === lesson.id), r)
    .slice(0, 4)
    .map((p, i) => parseTask(p, `${tag}:parse:${i}`));
  // «спряжение» и «разряд наречия» — по словам урока и уже пройденным, чтобы встречались разные ответы
  const drills = lesson.drills.flatMap((d) => drillTasks(d, d === 'conj' || d === 'advq' ? [...words, ...known] : words, lesson.drills.length === 1 ? 3 : 2, r, tag));
  // отдельное задание на ударение — если его нет среди упражнений урока
  const stress = lesson.drills.includes('stress')
    ? []
    : shuffle(words.filter(canStress), r)
        .slice(0, 1)
        .map((w, i): Task => ({ kind: 'stress', id: `${tag}:stress:${i}`, word: w, card: wordCard(w), answer: w.be.s[0]! }));
  // 5) старые слова вперемешку
  const oldWords = known.filter((w) => w.lesson !== lesson.id);
  const old = shuffle(oldWords, r)
    .slice(0, 2)
    .map((w, i) => (isPhrase(w) ? buildTask(w, [...pool, ...known], r, `${tag}:old:${i}`) : choiceTask(w, 'ru-be', [...pool, ...known], r, `${tag}:old:${i}`)));
  // 6) дополнительные виды: теория, активное применение, слова в контексте
  const extra = practice ? lessonPractice({ section, lesson, words, known: oldWords, practice, r, tag, used }) : { theory: [], active: [], lexical: [] };

  const graded = head.filter((t) => t.kind !== 'intro').length + pairs.length;
  const budget = Math.max(0, MAX_GRADED - graded);
  const groups = [extra.theory, gaps, extra.active, formsT, splitsT, parsesT, drills, extra.lexical, stress, old].filter((g) => g.length);
  // на правила и повторение — не меньше MIN_EXTRAS мест (если столько есть), вспоминание слов —
  // остальное, но не меньше половины новых слов; дальше — по очереди из каждой группы
  const avail = groups.reduce((n, e) => n + e.length, 0);
  const recallN = Math.min(recall.length, Math.max(Math.ceil(recall.length / 2), budget - Math.min(avail, MIN_EXTRAS)));
  const keep = shuffle(recall, r).slice(0, recallN);
  for (let k = 0; keep.length < budget && groups.some((e) => e.length); k++) {
    const e = groups[k % groups.length]!;
    if (e.length) keep.push(e.shift()!);
  }
  return [...head, ...pairs, ...easyFirst(keep, r)];
}

/** Вперемешку, но задания с вводом и сборкой — не раньше второй половины. */
function easyFirst(tasks: Task[], r: Rand): Task[] {
  const calm = shuffle(tasks.filter((t) => !ACTIVE.has(t.kind)), r);
  const active = tasks.filter((t) => ACTIVE.has(t.kind));
  const first = calm.splice(0, Math.ceil(tasks.length / 2));
  return [...first, ...shuffle([...calm, ...active], r)];
}

function lessonPractice(x: { section: SectionData; lesson: Lesson; words: CourseWord[]; known: CourseWord[]; practice: PracticeData; r: Rand; tag: string; used: Set<string> }): { theory: Task[]; active: Task[]; lexical: Task[] } {
  const { section, lesson, words, known, practice, r, tag, used } = x;
  const theory: Task[] = [];
  const active: Task[] = [];
  // только материал этого урока: формы и предложения следующих уроков ещё не объясняли
  const local: SectionData = {
    ...section,
    gaps: section.gaps.filter((g) => g.lesson === lesson.id),
    forms: (section.forms ?? []).filter((f) => f.lesson === lesson.id),
    splits: [],
    parses: [],
  };
  const m: Material = { sections: [local], practice, words: [...words, ...known] };
  const rules = shuffle(lesson.rules, r);
  for (const rule of rules) {
    const makers = ruleMakers(rule, m);
    if (theory.length < 2) theory.push(...rounds(makers, 1, r, `${tag}:th:${rule}`, used, (k) => THEORY.has(k)));
    if (active.length < 3) active.push(...rounds(makers, rules.length === 1 ? 2 : 1, r, `${tag}:ac:${rule}`, used, (k) => !THEORY.has(k) && !BASIC.has(k)));
  }
  // перевод предложения из этого урока
  const names = new Set(practice.names);
  const sentences = sentencesOf(section).filter((s) => s.lesson === lesson.id);
  const others = sentencesOf(section);
  for (const s of shuffle(sentences.filter((s) => !used.has(s.be.t)), r).slice(0, 1)) {
    const t = orderTask(s, r() < 0.6 ? 'be' : 'ru', others, names, r, `${tag}:order`, practice.avoid);
    if (t) (used.add(s.be.t), active.push(t));
  }
  // слова: картинка, пропуск в предложении, «лишнее слово», антонимы
  const lexical: Task[] = [];
  const knownMap = new Map([...known, ...words].map((w) => [w.id, w]));
  const order = section.lessons.map((l) => l.id);
  const soFar = new Set(order.slice(0, order.indexOf(lesson.id) + 1));
  for (const w of shuffle(words, r)) {
    if (lexical.length >= 1) break;
    const t = emojiTask(w, knownMap, practice, r, `${tag}:emoji`) ?? clozeTask(w, others.filter((s) => soFar.has(s.lesson)), [...words, ...known], practice, r, `${tag}:cloze`);
    if (t) lexical.push(t);
  }
  // игры со словами — не в каждом уроке, чтобы не приедались
  const roll = r();
  const game = roll < 0.25 ? antonymTask(knownMap, practice, r, `${tag}:ant`) : roll < 0.7 ? oddTask(knownMap, practice, r, `${tag}:odd`) : null;
  if (game) lexical.push(game);
  return { theory: theory.slice(0, 2), active: shuffle(active, r).slice(0, 3), lexical };
}

/** Итоговое повторение раздела: без знакомства, всё вперемешку. */
export function sectionReviewTasks(section: SectionData, seed: number, practice?: PracticeData): Task[] {
  const r = rng(seed);
  const tag = `${section.n}-R`;
  const words = shuffle(section.words, r).slice(0, practice ? 8 : 10);
  const tasks: Task[] = words.map((w, i) =>
    isPhrase(w) ? buildTask(w, section.words, r, `${tag}:build:${i}`) : i % 3 === 0 ? choiceTask(w, 'ru-be', section.words, r, `${tag}:say:${i}`) : inputTask(w, `${tag}:in:${i}`),
  );
  tasks.push(...shuffle(section.gaps, r).slice(0, practice ? 4 : 6).map((g, i) => gapTask(g, r, `${tag}:gap:${i}`)));
  tasks.push(...shuffle(section.splits ?? [], r).slice(0, 3).map((s, i) => splitTask(s, r, `${tag}:split:${i}`)));
  tasks.push(...shuffle(section.forms ?? [], r).slice(0, practice ? 3 : 4).map((f, i) => formTask(f, r, `${tag}:form:${i}`)));
  tasks.push(...shuffle(section.parses ?? [], r).slice(0, practice ? 3 : 4).map((p, i) => parseTask(p, `${tag}:parse:${i}`)));
  const drillKinds = [...new Set(section.lessons.flatMap((l) => l.drills))];
  for (const d of shuffle(drillKinds, r).slice(0, practice ? 2 : 3)) tasks.push(...drillTasks(d, section.words, 1, r, tag));
  if (!practice) return shuffle(tasks, r).slice(0, MAX_GRADED);
  // с дополнительными видами: сначала по одному заданию на правила раздела, остальное — основные
  const used = new Set(tasks.map(sourceKey));
  const m: Material = { sections: [section], practice, words: section.words };
  const extra: Task[] = [];
  for (const rule of shuffle([...new Set(section.lessons.flatMap((l) => l.rules))], r)) {
    if (extra.length >= 8) break;
    extra.push(...rounds(ruleMakers(rule, m), 1, r, `${tag}:x:${rule}`, used, (k) => (extra.length % 2 === 0 ? !BASIC.has(k) && !THEORY.has(k) : THEORY.has(k))));
  }
  return shuffle([...extra, ...shuffle(tasks, r).slice(0, Math.max(0, MAX_GRADED - extra.length))], r);
}

/** Сколько процентов правильных ответов с первого раза нужно, чтобы сдать контрольную уровня. */
export const LEVEL_TEST_PASS = 70;
export const levelTestId = (level: string) => `${level}-T`;

/**
 * Контрольная уровня (A, B, C): из каждого раздела — одно слово (вспомнить) и два задания по правилам
 * (вставка, форма, перенос, упражнение раздела), всё вперемешку. Без знакомства и подсказок.
 */
export function levelTestTasks(sections: SectionData[], seed: number, perSection = 3, practice?: PracticeData): Task[] {
  const r = rng(seed);
  const out: Task[] = [];
  for (const s of sections) {
    const tag = `${s.n}-T`;
    const words = shuffle(s.words, r);
    const wordTasks: Task[] = words.slice(0, 2).map((w, i) => (isPhrase(w) ? buildTask(w, s.words, r, `${tag}:w${i}`) : i === 0 ? inputTask(w, `${tag}:w${i}`) : choiceTask(w, 'ru-be', s.words, r, `${tag}:w${i}`)));
    const ruleTasks: Task[] = [];
    const g = shuffle(s.gaps, r)[0];
    if (g) ruleTasks.push(gapTask(g, r, `${tag}:gap`));
    const f = shuffle(s.forms ?? [], r)[0];
    if (f) ruleTasks.push(formTask(f, r, `${tag}:form`));
    const sp = shuffle(s.splits ?? [], r)[0];
    if (sp) ruleTasks.push(splitTask(sp, r, `${tag}:split`));
    const pa = shuffle(s.parses ?? [], r)[0];
    if (pa) ruleTasks.push(parseTask(pa, `${tag}:parse`));
    const kinds = [...new Set(s.lessons.flatMap((l) => l.drills))];
    for (const d of shuffle(kinds, r).slice(0, 2)) ruleTasks.push(...drillTasks(d, s.words, 1, r, `${tag}:${d}`));
    if (practice) {
      // и по заданию дополнительных видов на два правила раздела
      const used = new Set(ruleTasks.map(sourceKey));
      const m: Material = { sections: [s], practice, words: s.words };
      for (const rule of shuffle([...new Set(s.lessons.flatMap((l) => l.rules))], r).slice(0, 2)) ruleTasks.push(...rounds(ruleMakers(rule, m), 1, r, `${tag}:${rule}`, used, (k) => !BASIC.has(k)));
    }
    // одно слово и задания по правилам; если правил мало — второе слово
    const picked = [...wordTasks.slice(0, 1), ...shuffle(ruleTasks, r).slice(0, perSection - 1)];
    if (picked.length < perSection && wordTasks[1]) picked.push(wordTasks[1]);
    out.push(...picked);
  }
  return shuffle(out, r);
}

// ---------- повторение ----------
/** Всё, по чему можно повторять: карточки слов (w:), вставок, форм, переносов, разборов (o:) и правил (r:). */
export interface Bank extends Material {
  byWord: Map<string, CourseWord>;
  gaps: Map<string, GapItem>;
  splits: Map<string, SplitItem>;
  forms: Map<string, FormItem>;
  parses: Map<string, ParseItem>;
  sentences: Sentence[];
}
export function bankOf(sections: SectionData[], practice?: PracticeData): Bank {
  const m = materialOf(sections, practice);
  const map = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  return {
    ...m,
    byWord: map(m.words),
    gaps: map(sections.flatMap((s) => s.gaps)),
    splits: map(sections.flatMap((s) => s.splits ?? [])),
    forms: map(sections.flatMap((s) => s.forms ?? [])),
    parses: map(sections.flatMap((s) => s.parses ?? [])),
    sentences: sections.flatMap(sentencesOf),
  };
}

/** Задание по карточке. Вид каждый раз разный: слово — ввод, выбор, картинка или пропуск; форма — выбор, ввод или исправление. */
export function cardTask(card: string, b: Bank, r: Rand, id: string): Task | null {
  const key = card.slice(2);
  if (card.startsWith('w:')) {
    const w = b.byWord.get(key);
    if (!w) return null;
    if (isPhrase(w)) return buildTask(w, b.words, r, id);
    const roll = r();
    if (b.practice && roll > 0.75) {
      const t = roll > 0.875 ? emojiTask(w, b.byWord, b.practice, r, id) : clozeTask(w, b.sentences, b.words, b.practice, r, id);
      if (t) return t;
    }
    return roll < 0.6 ? inputTask(w, id) : choiceTask(w, roll < 0.85 ? 'ru-be' : 'be-ru', b.words, r, id);
  }
  if (card.startsWith('r:')) {
    if (!b.practice) return null;
    const makers = ruleMakers(key, b);
    return rounds(makers, 1, r, id, new Set(), (k) => !BASIC.has(k) && k !== 'spell' && k !== 'fix' && k !== 'type')[0] ?? null;
  }
  const g = b.gaps.get(key);
  if (g) return (b.practice && r() < 0.4 ? (spellTask(g, r, id) ?? fixTask({ gap: g }, r, id)) : null) ?? gapTask(g, r, id);
  const f = b.forms.get(key);
  if (f) {
    const roll = b.practice ? r() : 1;
    return (roll < 0.3 ? typeFormTask(f, id) : roll < 0.5 ? fixTask({ form: f }, r, id) : null) ?? formTask(f, r, id);
  }
  const s = b.splits.get(key);
  if (s) return splitTask(s, r, id);
  const p = b.parses.get(key);
  return p ? parseTask(p, id) : null;
}

/** Сессия повторения по карточкам. */
export function cardTasks(cards: string[], bank: Bank, seed: number): Task[] {
  const r = rng(seed);
  return cards.flatMap((c, i) => cardTask(c, bank, r, `rv:${i}`) ?? []);
}

/**
 * «Патрэніраваць гэтае правіла» и «Слабыя месцы»: по выбранным правилам — все виды заданий по кругу.
 * Слова урока, где правило объясняли, добавляются, только если самих заданий мало.
 */
export function ruleTasks(rules: string[], bank: Material, seed: number, max = 15): Task[] {
  const r = rng(seed);
  const used = new Set<string>();
  const out: Task[] = [];
  const each = Math.max(4, Math.ceil(max / Math.max(1, rules.length)));
  for (const rule of rules) {
    const own = rounds(ruleMakers(rule, bank), each, r, `rule:${rule}`, used);
    if (own.length < 4) {
      const lessonIds = new Set(bank.sections.flatMap((s) => s.lessons).filter((l) => l.rules.includes(rule)).map((l) => l.id));
      const ws = shuffle(bank.words.filter((w) => lessonIds.has(w.lesson) && !isPhrase(w)), r).slice(0, 2);
      own.push(...ws.map((w, i) => inputTask(w, `rule:${rule}:in:${i}`)));
    }
    out.push(...own);
  }
  return easyFirst(out, r).slice(0, max);
}

/** «Мастер форм»: формы пройденных уроков — выбор, ввод, исправление и таблицы. */
export function formMasterTasks(bank: Bank, lessons: ReadonlySet<string>, seed: number, max = 16): Task[] {
  const r = rng(seed);
  const used = new Set<string>();
  const out: Task[] = [];
  const add = (t: Task | null) => {
    if (!t || used.has(sourceKey(t))) return;
    used.add(sourceKey(t));
    out.push(t);
  };
  const rules = new Set(bank.sections.flatMap((s) => s.lessons).filter((l) => lessons.has(l.id)).flatMap((l) => l.rules));
  if (bank.practice) for (const t of shuffle(bank.practice.tables.filter((x) => rules.has(x.rule)), r).slice(0, 4)) add(tableTask(t, r, `fm:t:${t.id}`));
  const forms = shuffle([...bank.forms.values()].filter((f) => lessons.has(f.lesson)), r);
  forms.forEach((f, i) => {
    if (out.length >= max) return;
    const id = `fm:${i}`;
    add((bank.practice ? (i % 3 === 0 ? typeFormTask(f, id) : i % 3 === 1 ? fixTask({ form: f }, r, id) : null) : null) ?? formTask(f, r, id));
  });
  return easyFirst(out, r);
}

/** «Хуткі раўнд»: короткие вопросы на выбор по знакомым словам и формам — на время. */
export function quickTasks(bank: Bank, lessons: ReadonlySet<string>, seed: number, max = 60): Task[] {
  const r = rng(seed);
  const words = shuffle(bank.words.filter((w) => lessons.has(w.lesson)), r);
  const gaps = shuffle([...bank.gaps.values()].filter((g) => lessons.has(g.lesson) && g.kind === 'word'), r);
  const forms = shuffle([...bank.forms.values()].filter((f) => lessons.has(f.lesson)), r);
  const out: Task[] = [];
  for (let i = 0; out.length < max && (words[i] || gaps[i] || forms[i]); i++) {
    const w = words[i];
    if (w) out.push(choiceTask(w, i % 2 ? 'ru-be' : 'be-ru', bank.words, r, `q:w${i}`));
    const g = i % 2 === 0 ? gaps[i / 2] : undefined;
    if (g) out.push(gapTask(g, r, `q:g${i}`));
    const f = i % 2 === 1 ? forms[(i - 1) / 2] : undefined;
    if (f) out.push(formTask(f, r, `q:f${i}`));
  }
  return out.slice(0, max);
}

export { pick };
