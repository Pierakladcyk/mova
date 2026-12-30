import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { PracticeData, SectionData, CourseWord } from '../src/core/course/types.ts';
import { MAX_GRADED, choiceTask, formTask, inputTask, rng, sameMeaning, type Task } from '../src/core/course/generate.ts';
import { bankOf, cardTasks, formMasterTasks, lessonTasks, levelTestTasks, materialOf, quickTasks, ruleKinds, ruleMakers, ruleTasks, sectionReviewTasks, taskKey } from '../src/core/course/compose.ts';
import { checkOrder, numberWords, orderTask, sentencesOf, syllableCuts, tokensOf } from '../src/core/course/practice.ts';
import { checkAnswer } from '../src/core/answer/check.ts';
import { isVowel } from '../src/core/text/normalize.ts';
import { fixDraft } from '../src/pipeline/original.ts';
import { ruleIndex, searchRules, type RuleDoc } from '../src/core/search/rules.ts';

const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')) as T;
const SECTIONS = Array.from({ length: 22 }, (_, i) => read<SectionData>(`course/s${String(i + 1).padStart(2, '0')}.json`));
const PRACTICE = read<PracticeData>('practice.json');
const UI: Record<'be' | 'ru', Record<string, string>> = {
  be: JSON.parse(readFileSync(new URL('../src/app/i18n/be.json', import.meta.url), 'utf8')) as Record<string, string>,
  ru: JSON.parse(readFileSync(new URL('../src/app/i18n/ru.json', import.meta.url), 'utf8')) as Record<string, string>,
};
const MATERIAL = materialOf(SECTIONS, PRACTICE);
const BANK = bankOf(SECTIONS, PRACTICE);
const RULES = Object.keys(PRACTICE.rules);

const hasKey = (k: string) => {
  expect(UI.be[k], `be: ${k}`).toBeTruthy();
  expect(UI.ru[k], `ru: ${k}`).toBeTruthy();
};
const TAPS_KEY = { syll: 'task.syll', parts: 'task.parts', prefix: 'task.prefix', compound: 'task.compound', pretonic: 'task.pretonic', comma: 'task.comma', proof: 'task.proof' };
const ORDER_KEY = { be: 'task.toBe', ru: 'task.toRu', scheme: 'task.scheme', parts: 'task.wordBuild' };

/** Задание решаемо, ответ один, подписи есть на обоих языках. */
function valid(t: Task) {
  const where = `${t.id} ${taskKey(t)}`;
  switch (t.kind) {
    case 'drill': {
      expect(t.answer, where).toBeGreaterThanOrEqual(0);
      expect(t.answer, where).toBeLessThan(t.options.length);
      expect(t.options.length, where).toBeGreaterThanOrEqual(2);
      const texts = t.options.map((o) => `${o.be?.t ?? ''}|${o.be?.s.join() ?? ''}|${o.mark?.join() ?? ''}|${o.bi?.be.t ?? ''}|${o.text ?? ''}|${o.key ?? ''}|${o.ru ?? ''}|${JSON.stringify(o.params ?? {})}`);
      expect(new Set(texts).size, where).toBe(texts.length);
      if (!t.q) hasKey(t.prompt);
      for (const o of t.options) if (o.key) hasKey(o.key);
      if (t.drill === 'why') expect(t.options[t.answer]!.bi!.be.t, where).toBe(PRACTICE.rules[t.rule!]!.t.be.t);
      if (t.drill === 'example') expect(PRACTICE.rules[t.rule!]!.ex.some((e) => e.v.t === t.options[t.answer]!.be!.t), where).toBe(true);
      if (t.drill === 'cloze' || (t.drill === 'form' && t.gap)) expect(t.options[t.answer]!.text, where).toBe(t.target!.t.slice(t.gap![0], t.gap![1]));
      if (t.drill === 'spell') expect(t.options[t.answer]!.text, where).toBe(t.expected!.t);
      if (t.drill === 'digits') {
        const n = Number(t.sign ?? t.options[t.answer]!.text);
        expect((t.target ?? t.options[t.answer]!.be)!.t, where).toBe(numberWords(n, PRACTICE.numbers)!.t);
      }
      break;
    }
    case 'taps':
      hasKey(TAPS_KEY[t.mode]);
      expect(t.can.length, where).toBe(t.cells.length);
      expect(t.answer.length, where).toBeGreaterThan(0);
      for (const i of t.answer) expect(t.can[i], where).toBe(true);
      if (t.mode !== 'comma') expect(t.expected.t.replace(/-/g, ''), where).toBe(t.cells.map((c) => c.t).join(''));
      break;
    case 'order': {
      hasKey(ORDER_KEY[t.mode]);
      const tiles = t.tiles.map((x) => x.be?.t ?? x.ru!);
      for (const a of t.answer) expect(tiles, where).toContain(a);
      expect(new Set(tiles.map((x) => x.toLowerCase())).size, where).toBe(tiles.length);
      expect(checkOrder(t.answer, t.answer, t.mode === 'be' || t.mode === 'ru')).toBe('exact');
      if (t.slots) for (const p of t.slots) hasKey(`drill.part.${p}`);
      break;
    }
    case 'sort': {
      expect(new Set(t.show).size, where).toBe(t.show.length);
      t.item.cols.forEach((_, c) => expect(t.show.some((i) => t.item.items[i]!.c === c), `${where} группа ${c}`).toBe(true));
      expect(t.show.length, where).toBeLessThanOrEqual(8);
      break;
    }
    case 'match':
      if (t.prompt) hasKey(t.prompt);
      expect(t.pairs.length, where).toBeGreaterThanOrEqual(3);
      expect(new Set(t.pairs.map((p) => p[0].t)).size, where).toBe(t.pairs.length);
      break;
    case 'table':
      expect(t.blanks.length, where).toBe(t.tiles.length);
      expect(new Set(t.tiles.map((b) => b.t)).size, where).toBe(t.tiles.length);
      expect(t.blanks.map((i) => t.item.rows[i]!.v.t).sort(), where).toEqual(t.tiles.map((b) => b.t).sort());
      break;
    case 'type':
      if (!t.q) hasKey(t.prompt);
      expect(checkAnswer(t.accepted[0]!, t.accepted).verdict, where).toBe('correct');
      if (t.gap) expect(t.accepted.map((a) => a.toLowerCase()), where).toContain(t.target.t.slice(t.gap[0], t.gap[1]).toLowerCase());
      if (t.mode === 'form' && t.gap) expect(t.ru, where).toBeTruthy();
      break;
    case 'fix': {
      const strip = (s: string) => s.replace(/[.,!?;:]+$/, '');
      const words = t.expected.t.split(' ');
      expect(words.length, where).toBe(t.cells.length);
      t.cells.forEach((c, i) => (i === t.wrong ? expect(c.t, where).not.toBe(words[i]) : expect(c.t, where).toBe(words[i])));
      expect(checkAnswer(strip(words[t.wrong]!), t.accepted).verdict, where).toBe('correct');
      expect(checkAnswer(strip(t.cells[t.wrong]!.t), t.accepted).verdict, where).toBe('wrong');
      expect(t.ru, where).toBeTruthy();
      break;
    }
    default:
      break;
  }
}

describe('матрица покрытия: правила и виды заданий', () => {
  it('каждое из 202 правил тренируют не меньше трёх видов', () => {
    expect(RULES.length).toBe(202);
    for (const rule of RULES) expect(ruleKinds(rule, MATERIAL).length, rule).toBeGreaterThanOrEqual(3);
  });
  it('каждый вид на самом деле даёт верно составленное задание на это правило', () => {
    for (const rule of RULES)
      for (const [kind, makers] of ruleMakers(rule, MATERIAL)) {
        let made = 0;
        makers.forEach((make, i) => {
          for (const seed of makers.length === 1 ? [1, 2, 3, 4, 5] : [i + 1]) {
            const t = make(rng(seed), `${rule}:${kind}:${i}`);
            if (!t) continue;
            made++;
            if (kind !== 'stress') expect(t.kind === 'intro' ? undefined : t.rule, `${rule} ${kind}`).toBe(rule);
            valid(t);
          }
        });
        expect(made, `${rule} ${kind}`).toBeGreaterThan(0);
      }
  });
});

describe('уроки и повторения с дополнительными видами', () => {
  const kinds = new Map<string, number>();
  const count = (tasks: Task[]) => {
    for (const t of tasks) {
      const k = t.kind === 'drill' ? t.drill : t.kind === 'taps' || t.kind === 'order' || t.kind === 'type' ? `${t.kind}:${t.mode}` : t.kind;
      kinds.set(k, (kinds.get(k) ?? 0) + 1);
    }
  };
  it('каждый урок строится, лимит соблюдён, повторов нет, новые слова остаются', () => {
    const known: CourseWord[] = [];
    for (const s of SECTIONS)
      for (const lesson of s.lessons) {
        for (const seed of [1, 7, 2026]) {
          const tasks = lessonTasks({ section: s, lesson, known, seed, practice: PRACTICE });
          const graded = tasks.filter((t) => t.kind !== 'intro');
          expect(graded.length, lesson.id).toBeLessThanOrEqual(MAX_GRADED);
          expect(graded.length, lesson.id).toBeGreaterThanOrEqual(8);
          tasks.forEach(valid);
          // одно и то же дважды не спрашиваем; упражнения по правилам строятся случайно и могут совпасть
          const keys = tasks.filter((t) => t.kind !== 'drill' && t.kind !== 'stress').map(taskKey);
          expect(new Set(keys).size, `${lesson.id}: ${keys.filter((k, i) => keys.indexOf(k) !== i).join('; ')}`).toBe(keys.length);
          for (const id of lesson.words) expect(graded.some((t) => t.card === `w:${id}`), `${lesson.id} ${id}`).toBe(true);
          // задания, где пишут и собирают, — не в самом начале
          const firstActive = graded.findIndex((t) => ['type', 'fix', 'order', 'table', 'sort', 'taps'].includes(t.kind));
          if (firstActive >= 0) expect(firstActive, lesson.id).toBeGreaterThanOrEqual(lesson.words.length);
          count(tasks);
        }
        known.push(...s.words.filter((w) => w.lesson === lesson.id));
      }
  });
  it('в уроках встречаются все виды: теория, формы, ошибки, предложения, слова в контексте', () => {
    for (const k of ['why', 'example', 'quiz', 'sort', 'spell', 'fix', 'type:form', 'type:derive', 'table', 'taps:comma', 'taps:parts', 'order:be', 'order:ru', 'order:scheme', 'odd', 'emoji', 'cloze', 'match', 'sound', 'digits', 'replace']) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(0);
  });
  it('повторение раздела и контрольная уровня', () => {
    for (const s of SECTIONS)
      for (const seed of [3, 11]) {
        const tasks = sectionReviewTasks(s, seed, PRACTICE);
        expect(tasks.length, `раздел ${s.n}`).toBeLessThanOrEqual(MAX_GRADED);
        expect(tasks.length, `раздел ${s.n}`).toBeGreaterThanOrEqual(15);
        tasks.forEach(valid);
      }
    const test = levelTestTasks(SECTIONS.slice(0, 8), 5, 3, PRACTICE);
    expect(test.length).toBe(24);
    test.forEach(valid);
  });
  it('тренировка правила: не меньше трёх заданий, все — на него, без повторов', () => {
    for (const rule of RULES) {
      const tasks = ruleTasks([rule], BANK, 21, 10);
      expect(tasks.length, rule).toBeGreaterThanOrEqual(3);
      expect(tasks.length, rule).toBeLessThanOrEqual(10);
      expect(new Set(tasks.map(taskKey)).size, rule).toBe(tasks.length);
      tasks.forEach(valid);
    }
  });
  it('карточки: слово, вставка, форма, правило; несуществующая пропускается', () => {
    const form = SECTIONS[4]!.forms[0]!;
    const gap = SECTIONS[1]!.gaps[0]!;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const tasks = cardTasks(['w:дзякуй', `o:${form.id}`, `o:${gap.id}`, 'r:NOUN-03', 'r:НЕТ-01', 'w:нет такого'], BANK, seed);
      expect(tasks.length).toBe(4);
      tasks.forEach(valid);
      expect(tasks.map((t) => t.card)).toEqual(['w:дзякуй', `o:${form.id}`, `o:${gap.id}`, 'r:NOUN-03']);
    }
  });
  it('карточка правила есть у каждого правила, где есть теория', () => {
    for (const rule of RULES) expect(cardTasks([`r:${rule}`], BANK, 4).length, rule).toBe(1);
  });
  it('«Майстар формаў» и «Хуткі раўнд» берут только пройденные уроки', () => {
    const lessons = new Set(SECTIONS.slice(0, 6).flatMap((s) => s.lessons.map((l) => l.id)));
    const forms = formMasterTasks(BANK, lessons, 8);
    expect(forms.length).toBeGreaterThanOrEqual(10);
    forms.forEach(valid);
    const quick = quickTasks(BANK, lessons, 8);
    expect(quick.length).toBe(60);
    for (const t of quick) {
      valid(t);
      expect(['choice', 'gap', 'drill']).toContain(t.kind);
      if (t.kind === 'choice') expect(lessons.has(t.word.lesson)).toBe(true);
    }
    expect(formMasterTasks(BANK, new Set(), 1)).toEqual([]);
    expect(quickTasks(BANK, new Set(), 1)).toEqual([]);
  });
});

describe('склады, лікі, порядок слов', () => {
  it('границы складов — только там, где они однозначны', () => {
    const cut = (w: string, d = false) => syllableCuts(w, d);
    expect(cut('малако')).toEqual([2, 4]);
    expect(cut('праўда')).toEqual([4]);
    expect(cut('майго')).toEqual([3]);
    expect(cut('мая')).toEqual([2]);
    expect(cut('хаджу', true)).toEqual([2]);
    expect(cut('сястра')).toBeNull();
    expect(cut('сям’я')).toBeNull();
    expect(cut('дом')).toBeNull();
    // каждый склад — ровно с одним гласным
    for (const w of SECTIONS.flatMap((s) => s.words)) {
      const c = syllableCuts(w.be.t, w.digraph);
      if (!c) continue;
      const b = [0, ...c, w.be.t.length];
      for (let i = 0; i + 1 < b.length; i++) expect([...w.be.t.slice(b[i], b[i + 1])].filter(isVowel).length, w.be.t).toBe(1);
    }
  });
  it('числа словами', () => {
    const say = (n: number) => numberWords(n, PRACTICE.numbers)?.t;
    expect(say(1)).toBe('адзін');
    expect(say(17)).toBe('сямнаццаць');
    expect(say(20)).toBe('дваццаць');
    expect(say(45)).toBe('сорак пяць');
    expect(say(300)).toBe('трыста');
    expect(say(1918)).toBe('тысяча дзевяцьсот васямнаццаць');
    expect(say(0)).toBeUndefined();
    expect(say(2000)).toBeUndefined();
    for (let n = 1; n <= 1999; n++) expect(numberWords(n, PRACTICE.numbers), String(n)).not.toBeNull();
  });
  it('другой порядок слов — тоже верно, но предлог и «ня» не отрываются', () => {
    const a = ['дзеці', 'гуляюць', 'у', 'парку'];
    expect(checkOrder(a, a, true)).toBe('exact');
    expect(checkOrder(['у', 'парку', 'гуляюць', 'дзеці'], a, true)).toBe('other');
    expect(checkOrder(['дзеці', 'ў', 'парку', 'гуляюць'], a, true)).toBe('other');
    expect(checkOrder(['дзеці', 'у', 'парку', 'гуляюць'], a, true)).toBe('wrong');
    expect(checkOrder(['дзеці', 'гуляюць', 'ў', 'парку'], a, true)).toBe('wrong');
    expect(checkOrder(['у', 'дзеці', 'гуляюць', 'парку'], a, true)).toBe('wrong');
    expect(checkOrder(['у', 'парку', 'гуляюць', 'дзеці'], a, false)).toBe('wrong');
    const b = ['брат', 'ня', 'чуе', 'сястру'];
    expect(checkOrder(['сястру', 'брат', 'ня', 'чуе'], b, true)).toBe('other');
    expect(checkOrder(['ня', 'брат', 'чуе', 'сястру'], b, true)).toBe('wrong');
    expect(checkOrder(['брат', 'чуе', 'сястру'], b, true)).toBe('wrong');
    expect(checkOrder(['в', 'парке', 'гуляют', 'дети'], ['дети', 'гуляют', 'в', 'парке'], true)).toBe('other');
  });
  it('имена на плитках — с большой буквы, остальное — с маленькой', () => {
    const names = new Set(PRACTICE.names);
    expect(tokensOf({ t: 'Мы едзем у Менск.', s: [] }, names).map((b) => b.t)).toEqual(['мы', 'едзем', 'у', 'Менск']);
    expect(names.has('Янка')).toBe(true);
    // у всех предложений курса есть перевод в обе стороны
    const all = SECTIONS.flatMap(sentencesOf);
    expect(all.length).toBeGreaterThan(200);
    let ru = 0;
    all.forEach((s, i) => {
      const be = orderTask(s, 'be', all, names, rng(i), 'x', PRACTICE.avoid);
      expect(be, s.be.t).not.toBeNull();
      valid(be!);
      const back = orderTask(s, 'ru', all, names, rng(i), 'x', PRACTICE.avoid);
      if (back) (ru++, valid(back));
    });
    expect(ru).toBeGreaterThan(all.length * 0.8);
  });
  it('лишняя плитка не бывает вторым верным словом: «воблака» рядом с «хмары», «дом» рядом с «хата»', () => {
    const names = new Set(PRACTICE.names);
    const all = SECTIONS.flatMap(sentencesOf);
    const banned = (be: string) => PRACTICE.avoid[all.find((x) => x.be.t === be)!.id]!;
    expect(banned('Вецер гоніць хмары.')).toEqual({ be: expect.arrayContaining(['воблака']) as string[], ru: expect.arrayContaining(['облака']) as string[] });
    expect(banned('У нас ёсць хата.').be).toContain('дом');
    expect(banned('Каля двух дамоў стаіць машына.').be).toContain('дадому');
    let seen = 0;
    for (const s of all) {
      const no = PRACTICE.avoid[s.id];
      if (!no) continue;
      for (let seed = 0; seed < 12; seed++)
        for (const to of ['be', 'ru'] as const) {
          const t = orderTask(s, to, all, names, rng(seed), 'x', PRACTICE.avoid);
          if (t?.kind !== 'order') continue;
          for (const x of t.tiles) {
            const w = (x.be?.t ?? x.ru!).toLowerCase();
            if (t.answer.some((a) => a.toLowerCase() === w)) continue;
            seen++;
            expect(no[to] ?? [], `${s.be.t}: ${w}`).not.toContain(w);
          }
        }
    }
    expect(seen).toBeGreaterThan(500);
  });
});

describe('верный ответ один, а синонимы засчитываются', () => {
  const words = SECTIONS.flatMap((s) => s.words);
  const byBe = (t: string) => words.find((w) => w.be.t === t)!;
  it('общий перевод или проверенный синоним — одно значение', () => {
    expect(sameMeaning(byBe('хай'), byBe('няхай'))).toBe(true);
    expect(sameMeaning(byBe('ці'), byBe('або'))).toBe(true);
    expect(sameMeaning(byBe('маці'), byBe('брат'))).toBe(false);
  });
  it('в парах «слово — перевод» нет двух слов с одним значением', () => {
    let pairs = 0;
    for (const section of SECTIONS)
      for (const lesson of section.lessons)
        for (let seed = 1; seed <= 6; seed++)
          for (const t of lessonTasks({ section, lesson, known: [], seed, practice: PRACTICE })) {
            if (t.kind !== 'pairs') continue;
            pairs++;
            expect(t.words.length, t.id).toBeGreaterThanOrEqual(4);
            for (const a of t.words) for (const b of t.words) if (a !== b) expect(sameMeaning(a, b), `${t.id}: ${a.be.t} — ${b.be.t}`).toBe(false);
          }
    expect(pairs).toBeGreaterThan(300);
  });
  it('среди вариантов слова и перевода нет второго верного', () => {
    const pool = words;
    for (const [i, w] of words.entries())
      for (const mode of ['be-ru', 'ru-be'] as const) {
        const t = choiceTask(w, mode, pool, rng(i), 'x');
        if (t.kind !== 'choice') continue;
        t.options.forEach((o, n) => {
          if (n === t.answer) return;
          const others = o.ru ? pool.filter((x) => x.ru[0] === o.ru) : pool.filter((x) => x.be.t === o.be!.t && x.be.s.join() === o.be!.s.join()); // ка́ра и кара́ — разные слова
          expect(others.every((x) => !sameMeaning(x, w)), `${w.be.t}: ${o.ru ?? o.be!.t}`).toBe(true);
        });
      }
  });
  it('другое верное слово засчитывается: «матка» вместо «маці», но не «паднябенне» вместо «неба»', () => {
    const accepts = (be: string, typed: string) => {
      const t = inputTask(byBe(be), 'x');
      return t.kind === 'input' && checkAnswer(typed, t.accepted).verdict === 'correct';
    };
    for (const [be, typed] of [['маці', 'матка'], ['май', 'травень'], ['настольнік', 'абрус'], ['любіць', 'кахаць']] as const) expect(accepts(be, typed), typed).toBe(true);
    expect(accepts('неба', 'паднябенне')).toBe(false);
  });
  it('если неверная форма — тоже настоящее слово, перевод виден всегда', () => {
    const forms = SECTIONS.flatMap((s) => s.forms).filter((f) => f.needRu);
    expect(forms.length).toBeGreaterThan(100);
    for (const f of forms) {
      const t = formTask(f, rng(1), 'x');
      expect(t.kind === 'drill' && t.showRu && !!t.ru, f.id).toBe(true);
    }
  });
});

describe('текст учебника 1918 г.', () => {
  it('стыки частей слова после транслитерации', () => {
    expect(fixDraft('галаві-э, ласі-а, верабй-ом, лой-у')).toBe('галав-е, лас-я, вераб’-ём, ло-ю');
    expect(fixDraft('ж, ф, к, 1, л, м; с-о-1.')).toBe('ж, ф, к, ль, л, м; с-о-ль.');
    expect(fixDraft('2 ас. адз. 1.-іш')).toBe('2 ас. адз. л.-іш');
  });
  it('у каждого правила есть текст параграфа', async () => {
    const original = read<Record<string, string>>('original.json');
    const { RULES: meta, ruleParagraphs } = await import('../src/app/ui/RuleView.tsx');
    expect(ruleParagraphs('33–34')).toEqual(['33', '34']);
    expect(ruleParagraphs('25.1')).toEqual(['25']);
    expect(ruleParagraphs('2, 101')).toEqual(['2', '101']);
    expect(ruleParagraphs('22а')).toEqual(['22']);
    for (const r of meta) expect(ruleParagraphs(r.par).some((p) => original[p]), r.id).toBe(true);
  });
});

describe('поиск по справочнику', () => {
  const explain = read<Record<string, { be: { t: string }; ru: { t: string }; ex: Array<{ t: string }> }>>('explain.json');
  const docs: RuleDoc[] = RULES.map((id) => ({ id, pars: [], titles: [PRACTICE.rules[id]!.t.be.t, PRACTICE.rules[id]!.t.ru.t], examples: [...explain[id]!.ex, ...PRACTICE.rules[id]!.ex.map((x) => x.v)].map((x) => x.t), texts: [explain[id]!.be.t, explain[id]!.ru.t] }));
  const index = ruleIndex(docs);
  const find = (q: string) => searchRules(q, index, docs).map((h) => h.id);
  it('по названию на обоих языках, по примеру и по ID', () => {
    expect(find('апостраф')[0]).toBe('GRAPH-06');
    expect(find('апостроф')[0]).toBe('GRAPH-06');
    expect(find('orth-09')[0]).toBe('ORTH-09');
    expect(find('сям’я')).toContain('GRAPH-06');
    expect(find("сям'я")).toContain('GRAPH-06');
  });
  it('пустой запрос и чепуха', () => {
    expect(find('  ')).toEqual([]);
    expect(find('щщщщ')).toEqual([]);
  });
});
