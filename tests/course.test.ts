import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { parseMarked } from '../src/core/course/marked.ts';
import { expectedNe, expectedBez, checkNeNya, checkNeNyaMarked } from '../src/core/lint/ne-nya.ts';
import { lintText } from '../src/core/lint/tarask.ts';
import { lessonTasks, sectionReviewTasks, cardTasks, ruleTasks, bankOf, materialOf } from '../src/core/course/compose.ts';
import { DIGRAPH_TWO, checkBuild, drillTasks, hasJot, inputTask, splitBt, rng, MAX_GRADED, consonantSites, voicingSites, MANNER, PLACE, PERSON, CASE_QUESTIONS, ADVQ_ORDER, isSpacingGap, spacingSpan, spacingVariant, spacingVariantBt, isPunctGap, PUNCT_OPTIONS, PARSE_CHOICES, type Task } from '../src/core/course/generate.ts';
import { ratingFor, applySession, accuracy, mistakeCards, weakRules, type Answer, type AnswerEvent } from '../src/core/srs/session.ts';
import { checkAnswer } from '../src/core/answer/check.ts';
import { checkOrder } from '../src/core/course/practice.ts';
import type { SectionData } from '../src/core/course/types.ts';

describe('разметка учебных текстов', () => {
  it('ударение «+» уходит из текста в индексы', () => {
    const p = parseMarked('калі+ ла+ска', 'be');
    expect(p.bt.t).toBe('калі ласка');
    expect(p.bt.s).toEqual([3, 6]);
    expect(p.tokens.map((t) => t.stress)).toEqual([[2], [1]]);
  });
  it('беларусские слова внутри русского объяснения отмечены, буквы словами не считаются', () => {
    const { bt } = parseMarked('Слово [[ха+та]] читается с {{а}}, а не {{!хато}}.', 'ru');
    const cut = (r?: number[]) => (r ?? []).reduce<string[]>((out, x, i, all) => (i % 2 ? out : [...out, bt.t.slice(x, all[i + 1])]), []);
    expect(bt.t).toBe('Слово хата читается с а, а не хато.');
    expect(cut(bt.b)).toEqual(['хата']);
    expect(cut(bt.x)).toEqual(['а']);
    expect(cut(bt.f)).toEqual(['хато']);
    expect(bt.s).toEqual([7]);
  });
  it('односложные без знака, «ё» без знака', () => {
    expect(parseMarked('дзень', 'be').bt.s).toEqual([]);
    expect(parseMarked('ёлка', 'be').bt.s).toEqual([]);
  });
  it('склады, буквы и чужие фрагменты', () => {
    const p = parseMarked('((стра-ха+)) — {{ы}}, {{!щ}}', 'be');
    expect(p.bt.t).toBe('стра-ха — ы, щ');
    expect(p.lintParts.join('')).toContain('страха');
    expect(p.letters).toEqual(['ы']);
    expect(p.bt.s).toEqual([6]);
  });
  it('беларусские вставки в русском тексте', () => {
    const p = parseMarked('Пишется [[сьцяна+]], а не {{!стена}}.', 'ru');
    expect(p.bt.t).toBe('Пишется сьцяна, а не стена.');
    expect(p.ruParts.join('')).not.toContain('сьцяна');
    expect(p.errors).toEqual([]);
  });
  it('служебное слово без ударения «~»', () => {
    const p = parseMarked('~перад на+мі', 'be');
    expect(p.bt.t).toBe('перад намі');
    expect(p.errors).toEqual([]);
    expect(p.tokens[0]).toMatchObject({ w: 'перад', clitic: true, stress: [] });
    expect(p.lintParts.join('')).toBe('перад намі');
    expect(parseMarked('~пе+рад', 'be').errors.length).toBe(1);
    expect(parseMarked('~ дом', 'be').errors.length).toBe(1);
  });
  it('ошибки разметки', () => {
    expect(parseMarked('сло+ва+', 'be').errors).toEqual([]);
    expect(parseMarked('с+лова', 'be').errors.length).toBe(1);
    expect(parseMarked('рус+ский', 'ru').errors.length).toBe(1);
  });
});

describe('согласные: твёрдые и мягкие, группы (§ 3, 5, 6)', () => {
  const soft = (t: string) => Object.fromEntries(consonantSites(t).map((s) => [`${s.ch}${s.i}`, s.soft]));
  it('мягкость видна из написания', () => {
    expect(soft('мяса')).toEqual({ м0: true, с2: false });
    expect(soft('соль')).toEqual({ с0: false, л2: true });
    // х перед л — не спрашиваем; б в конце — твёрдый
    expect(soft('хлеб')).toEqual({ л1: true, б3: false });
    // дз не спрашиваем
    expect(soft('дзень')).toEqual({ н3: true });
    // перед апострофом — твёрдый
    expect(soft('сям’я')).toEqual({ с0: true, м2: false });
  });
  it('звонкие и глухие — только перед гласной (там нет оглушения)', () => {
    const v = (t: string) => Object.fromEntries(voicingSites(t).map((s) => [`${s.ch}${s.i}`, s.voiced]));
    // «б» в конце «хлеб» звучит как [п] — не спрашиваем
    expect(v('хлеб')).toEqual({ л1: true });
    expect(v('сусед')).toEqual({ с0: false, с2: false });
    expect(v('кава')).toEqual({ к0: false });
    expect(v('дзень')).toEqual({});
  });
  it('лица местоимений', () => {
    expect([PERSON['я'], PERSON['ты'], PERSON['яны']]).toEqual([1, 2, 3]);
  });
  it('группы — как в учебнике', () => {
    expect(['з', 'с', 'ц'].every((c) => MANNER[c] === 'sib')).toBe(true);
    expect(['ж', 'ш', 'ч'].every((c) => MANNER[c] === 'hush')).toBe(true);
    expect([MANNER['р'], MANNER['л'], MANNER['н'], MANNER['м']]).toEqual(['liquid', 'liquid', 'nasal', 'nasal']);
    expect(['б', 'в', 'м', 'п', 'ф'].every((c) => PLACE[c] === 'lab')).toBe(true);
    expect(['г', 'ґ', 'к', 'х'].every((c) => PLACE[c] === 'gutt')).toBe(true);
    expect(PLACE['т']).toBe('ling');
  });
});

describe('§ 94: без / бяз', () => {
  it('по ударению следующего слова', () => {
    expect(expectedBez('хле́ба', 1)).toBe('бяз');
    expect(expectedBez('нас', 1)).toBe('бяз');
    // спорный случай (1918 — «бяз дзіця́ці», словарь яканье во 2-м слоге не делает): допустимы оба
    expect(expectedBez('дзіцяці', 2)).toBe('без/бяз');
    expect(expectedBez('мяне', 2)).toBe('без');
    expect(expectedBez('гаворкі', 2)).toBe('без');
    expect(expectedBez('верацяна', 4)).toBe('без');
  });
  it('в тексте, с большой буквы', () => {
    const st: Record<string, number> = { хлеба: 1, мяне: 2 };
    expect(checkNeNya('я без нас', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['бяз']);
    expect(checkNeNya('Без хлеба', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['Бяз']);
    expect(checkNeNya('бяз хлеба, без мяне', (w) => st[w] ?? 0)).toEqual([]);
    expect(checkNeNya('бяз мяне', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['без']);
  });
});

describe('§ 94: не / ня', () => {
  it('по ударению следующего слова', () => {
    expect(expectedNe('ве́даю', 1)).toBe('ня');
    expect(expectedNe('дам', 1)).toBe('ня');
    expect(expectedNe('была', 2)).toBe('не/ня');
    expect(checkNeNya('не была', () => 2, true)).toEqual([]);
    expect(checkNeNya('ня была', () => 2, true)).toEqual([]);
    expect(expectedNe('магу', 2)).toBe('не');
    expect(expectedNe('даведаўся', 3)).toBe('не');
  });
  it('в тексте', () => {
    const st: Record<string, number> = { пішуцца: 1, магу: 2 };
    expect(checkNeNya('ніколі не пішуцца', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['ня']);
    expect(checkNeNya('я не магу', (w) => st[w] ?? 0)).toEqual([]);
  });
  it('спорный случай: свои тексты пишут так, как приложение учит, — «не», «без»', () => {
    const st: Record<string, number> = { прыймя: 2, дзіцяці: 2, прыйшоў: 2 };
    expect(checkNeNya('ня прыймя', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['не']);
    expect(checkNeNya('Бяз дзіцяці', (w) => st[w] ?? 0).map((i) => i.expected)).toEqual(['Без']);
    expect(checkNeNya('ён не прыйшоў без дзіцяці', (w) => st[w] ?? 0)).toEqual([]);
  });
  it('перад літарай, часткай слова і словам у двукоссі', () => {
    const exp = (s: string) => checkNeNyaMarked(s).map((i) => i.expected);
    expect(exp('пі+шам {{ы}}, а не {{і}}')).toEqual(['ня']);
    expect(exp('пі+шам {{ў}}, а не {{в}}')).toEqual(['ня']);
    expect(exp('пі+шам {{-ар}}, а не {{-ор}}')).toEqual(['ня']);
    expect(exp('пі+шам {{-ар}}, а ня {{-ор}}; без «канца+»')).toEqual([]);
    expect(exp('ня «канца+», не «ка+жаш», бяз {{!далёка}}')).toEqual(['не', 'ня', 'без']);
    // у чужым слове без знака націску праверыць няма па чым
    expect(exp('а не {{!кресло}}, а ня {{!кресло}}')).toEqual([]);
  });
});

describe('линтер: ў/у на стыке слов (§ 101)', () => {
  it('ў после согласного — замечание, после гласного — нет', () => {
    expect(lintText('Брат ўжо дома').map((i) => i.code)).toContain('w_after_consonant');
    expect(lintText('Мы ўжо дома').map((i) => i.code)).not.toContain('w_after_consonant');
    expect(lintText('Мы ужо дома').map((i) => i.code)).toContain('u_after_vowel');
  });
});

// ---------- собранные данные раздела 1 ----------
const FILE = new URL('../public/data/course/s01.json', import.meta.url);
const s01: SectionData | null = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;

describe.skipIf(!s01)('данные раздела 1 (после npm run course)', () => {
  const sec = s01!;
  it('ничего со статусом needs_review', () => {
    for (const w of sec.words) expect(w.status).not.toBe('needs_review');
    for (const g of sec.gaps) expect(g.status).not.toBe('needs_review');
  });
  it('ударения указывают на гласные', () => {
    for (const w of sec.words) for (const i of w.be.s) expect('аеёіоуыэюяАЕЁІОУЫЭЮЯ').toContain(w.be.t[i]);
  });
  it('вставки: правильная буква стоит на месте пропуска', () => {
    for (const g of sec.gaps) expect(g.text.t.slice(g.at[0], g.at[1])).toBe(g.options[g.answer]);
    for (const f of sec.forms ?? []) {
      expect(f.options[f.answer], f.id).toBe(f.form.t);
      if (f.ctx) expect(f.ctx.t.slice(f.at![0], f.at![1]), f.id).toBe(f.form.t);
      expect(new Set(f.options.map((o) => o.toLowerCase())).size, f.id).toBe(f.options.length);
      for (const i of f.form.s) expect('аеёіоуыэюя', f.id).toContain(f.form.t[i]);
    }
    for (const w of sec.words) if (w.number) expect(['sg', 'pl', 'both'], w.id).toContain(w.number);
    // синонимы (ха́та — дом) засчитываются в задании «напиши по-белорусски»
    for (const w of sec.words) {
      if (!w.syn) continue;
      const t = inputTask(w, 'syn');
      if (t.kind === 'input') for (const s of w.syn) expect(t.accepted, w.id).toContain(s);
    }
  });

  const check = (tasks: Task[]) => {
    for (const t of tasks) {
      if (t.kind === 'choice' || t.kind === 'gap' || t.kind === 'drill') {
        expect(t.answer).toBeGreaterThanOrEqual(0);
        expect(t.answer).toBeLessThan(t.options.length);
        expect(new Set(t.options.map((o) => JSON.stringify(o))).size).toBe(t.options.length);
      }
      if (t.kind === 'choice') expect(t.options.length).toBe(4);
      if (t.kind === 'input') expect(checkAnswer(t.word.be.t, t.accepted).verdict).toBe('correct');
      if (t.kind === 'build') {
        const tiles = t.tiles.map((b) => b.t);
        for (const a of t.answer) expect(tiles).toContain(a);
      }
      if (t.kind === 'stress') expect(t.word.be.s).toContain(t.answer);
    }
  };

  it('каждый урок строится, задания корректны, лимит соблюдён', () => {
    for (const lesson of sec.lessons) {
      for (const seed of [1, 2, 3, 42, 2026]) {
        const tasks = lessonTasks({ section: sec, lesson, known: sec.words.filter((w) => w.lesson !== lesson.id), seed });
        const graded = tasks.filter((t) => t.kind !== 'intro');
        expect(graded.length).toBeGreaterThanOrEqual(lesson.words.length * 2);
        expect(graded.length).toBeLessThanOrEqual(MAX_GRADED);
        expect(tasks.filter((t) => t.kind === 'intro').length).toBe(lesson.words.length);
        // каждое новое слово: и узнавание, и вспоминание
        for (const id of lesson.words) expect(graded.filter((t) => t.card === `w:${id}`).length).toBeGreaterThanOrEqual(2);
        check(tasks);
      }
    }
  });
  it('одинаковый seed — одинаковый урок', () => {
    const l = sec.lessons[0]!;
    const a = lessonTasks({ section: sec, lesson: l, known: [], seed: 7 }).map((t) => t.id);
    const b = lessonTasks({ section: sec, lesson: l, known: [], seed: 7 }).map((t) => t.id);
    expect(a).toEqual(b);
  });
  it('повторение раздела, карточки и слабые места', () => {
    check(sectionReviewTasks(sec, 5));
    const t = cardTasks(['w:дзякуй', 'o:чысты-ы', 'w:нет такого'], bankOf([sec]), 3);
    expect(t.length).toBe(2);
    check(t);
    check(ruleTasks(['GRAPH-09', 'PHON-05'], materialOf([sec]), 9));
  });
  it('упражнения по правилам дают верный ответ', () => {
    const r = rng(11);
    for (const kind of ['syllables', 'jot', 'digraph', 'semivowel'] as const) {
      for (const t of drillTasks(kind, sec.words, 20, r, 'x')) {
        if (t.kind !== 'drill') continue;
        if (kind === 'syllables') expect(Number(t.options[t.answer]!.text)).toBe([...t.target!.t].filter((c) => 'аеёіоуыэюя'.includes(c.toLowerCase())).length);
        if (kind === 'semivowel') expect(['ў', 'й']).toContain(t.options[t.answer]!.text);
        if (kind === 'digraph') {
          expect(t.target!.t.slice(t.mark![0], t.mark![1]).toLowerCase()).toMatch(/^д[зж]$/);
          // два звука — только на стыке приставки и корня (ад-зна́ка), и тогда под словом есть подсказка
          const two = DIGRAPH_TWO.some(([w]) => w.replace('+', '') === t.target!.t);
          expect(t.answer, t.target!.t).toBe(two ? 1 : 0);
          expect(!!t.hint, t.target!.t).toBe(two);
        }
        if (kind === 'jot') {
          const i = t.mark![0];
          const prev = i ? t.target!.t[i - 1]!.toLowerCase() : '';
          const two = prev === '' || 'аеёіоуыэюяўйь’- '.includes(prev);
          expect(t.answer).toBe(two ? 1 : 0);
        }
      }
    }
  });
  it('«я, е, ё, ю»: два звука после гласной, ў, й, ь, апострофа и в начале слова', () => {
    const at = (w: string) => hasJot(w, w.search(/[яеёю][^яеёю]*$/)); // последняя такая буква
    for (const w of ['яма', 'мая', 'здароўе', 'салаўі ём', 'сям’я', 'альянс']) expect(at(w), w).toBe(true);
    for (const w of ['лён', 'мяса', 'неба', 'люты']) expect(at(w), w).toBe(false);
  });
  it('«дз, дж»: среди упражнений есть и один звук, и два', () => {
    const got = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) for (const t of drillTasks('digraph', sec.words, 3, rng(seed), 'x')) if (t.kind === 'drill') got.add(t.answer);
    expect([...got].sort()).toEqual([0, 1]);
  });
  it('фраза делится на плитки с ударениями', () => {
    const w = sec.words.find((x) => x.id === 'калі ласка')!;
    expect(splitBt(w.be)).toEqual([
      { t: 'калі', s: [3] },
      { t: 'ласка', s: [1] },
    ]);
  });
});

describe('итоги занятия → FSRS', () => {
  const a = (verdict: Answer['verdict'], retry = false, card = 'w:x'): Answer => ({ task: 't', kind: 'input', verdict, retry, card });
  it('оценки', () => {
    expect(ratingFor([a('correct'), a('correct')], true)).toBe(3);
    expect(ratingFor([a('typo'), a('correct')], true)).toBe(2);
    expect(ratingFor([a('wrong'), a('correct', true)], true)).toBe(2);
    expect(ratingFor([a('wrong'), a('wrong', true)], true)).toBe(1);
    expect(ratingFor([a('wrong'), a('correct', true)], false)).toBe(1);
  });
  it('новое слово после урока уходит в повторение по дням', () => {
    const now = Date.UTC(2026, 10, 29);
    const [c] = applySession(new Map(), [a('correct'), a('correct')], now);
    expect(c!.state).toBe('review');
    expect((c!.due - now) / 86_400_000).toBeGreaterThanOrEqual(3);
    const [bad] = applySession(new Map(), [a('wrong', false, 'w:y'), a('wrong', true, 'w:y')], now);
    expect(bad!.state).toBe('learning');
  });
  it('точность, ошибки, слабые места', () => {
    expect(accuracy([a('correct'), a('typo'), a('wrong'), a('correct', true)])).toBe(50);
    const ev = (ts: number, card: string, verdict: AnswerEvent['verdict'], rule = 'GRAPH-09'): AnswerEvent => ({ ts, card, verdict, rule, task: 't', kind: 'gap', ctx: 'test' });
    const events = [ev(1, 'o:a', 'wrong'), ev(2, 'o:a', 'correct'), ev(3, 'o:b', 'wrong'), ev(4, 'o:c', 'wrong', 'PHON-05')];
    expect(mistakeCards(events)).toEqual(['o:c', 'o:b']);
    expect(weakRules(events).map((w) => w.rule)).toEqual(['GRAPH-09']);
  });
});

// ---------- все собранные разделы ----------
import { splitValid } from '../src/core/course/split.ts';

describe('разам, асобна ці праз злучок (§ 102, 103)', () => {
  it('такая вставка — только из «», « », «-»', () => {
    expect(isSpacingGap(['', ' '])).toBe(true);
    expect(isSpacingGap(['-', ' ', ''])).toBe(true);
    expect(isSpacingGap(['е', 'э'])).toBe(false);
    expect(isSpacingGap(['', 'ь'])).toBe(false);
    expect(isSpacingGap([''])).toBe(false);
  });
  it('написание целиком: слова вокруг пропуска', () => {
    const t = 'Ідзі уперад!';
    expect(spacingSpan(t, [6, 6])).toEqual([5, 11]);
    expect(spacingVariant(t, [6, 6], '')).toBe('уперад');
    expect(spacingVariant(t, [6, 6], ' ')).toBe('у перад');
    const h = 'Кажы па-беларуску.';
    expect(spacingSpan(h, [7, 8])).toEqual([5, 17]);
    expect(spacingVariant(h, [7, 8], ' ')).toBe('па беларуску');
    expect(spacingVariant(h, [7, 8], '')).toBe('пабеларуску');
    // ударение едет вместе с буквами: «Ідзі́ упе́рад» → «у пе́рад», «па-белару́ску» → «пабелару́ску»
    const v = spacingVariantBt({ t: t, s: [3, 7] }, [6, 6], ' ');
    expect(v.t[v.s[0]!]).toBe('е');
    expect(v.s).toEqual([3]);
    const w = spacingVariantBt({ t: h, s: [1, 13] }, [7, 8], '');
    expect(w.t).toBe('пабеларуску');
    expect(w.s).toEqual([7]);
  });
});

describe('знакі прыпынку (§ 110)', () => {
  it('вставка знака — только из знаков и «бяз знака»', () => {
    expect(isPunctGap([',', ''])).toBe(true);
    expect(isPunctGap([':', ','])).toBe(true);
    expect(isPunctGap(['—', ''])).toBe(true);
    expect(isPunctGap(['?', '.', '!'])).toBe(true);
    // «разам ці асобна» и буквы — не знаки
    expect(isPunctGap(['', ' '])).toBe(false);
    expect(isPunctGap(['', '-'])).toBe(false);
    expect(isPunctGap(['е', 'э'])).toBe(false);
    expect(isPunctGap([''])).toBe(false);
    expect(isPunctGap([','])).toBe(false);
    for (const o of PUNCT_OPTIONS) expect(o.length).toBeLessThanOrEqual(1);
  });
});

describe('перенос по складам (§ 1)', () => {
  it('правильные и неправильные варианты', () => {
    for (const ok of ['ха-та', 'праў-да', 'вай-на', 'сшы-так', 'ву-ліца', 'вы-це-ра-біць']) expect(splitValid(ok), ok).toBe(true);
    for (const bad of ['хат-а', 'х-ата', 'пра-ўда', 'ва-йна', 'сшыт-ак', 'вул-іца', 'а-бы', 'сям-’я', 'пад-зе']) expect(splitValid(bad), bad).toBe(false);
  });
});

const UI_BE = JSON.parse(readFileSync(new URL('../src/app/i18n/be.json', import.meta.url), 'utf8')) as Record<string, string>;
const UI_RU = JSON.parse(readFileSync(new URL('../src/app/i18n/ru.json', import.meta.url), 'utf8')) as Record<string, string>;

const SECTIONS: SectionData[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]
  .map((n) => new URL(`../public/data/course/s${String(n).padStart(2, '0')}.json`, import.meta.url))
  .filter((u) => existsSync(u))
  .map((u) => JSON.parse(readFileSync(u, 'utf8')) as SectionData);

describe.skipIf(!SECTIONS.length)('фразы из плиток', () => {
  const phrases = SECTIONS.flatMap((s) => s.words).filter((w) => w.be.t.includes(' '));
  const verdict = (id: string, got: string) => checkBuild(got.split(' '), phrases.find((w) => w.id === id)!);

  it('другой порядок засчитывается там, где так говорят', () => {
    expect(verdict('добры дзень', 'Добры дзень')).toBe('exact');
    expect(['дзень добры', 'вечар добры'].map((x) => verdict(x.split(' ').reverse().join(' '), x))).toEqual(['order', 'order']);
    expect(verdict('у мяне ёсць', 'ёсць у мяне')).toBe('order');
    expect(verdict('пункт з коскай', 'кропка з коскай')).toBe('synonym');
    // ў в начале фразы не пишется: «устаю я», а не «ўстаю я»
    expect([verdict('я ўстаю', 'устаю я'), verdict('я ўстаю', 'ўстаю я'), verdict('я ўстаю', 'я устаю')]).toEqual(['order', 'wrong', 'wrong']);
  });

  it('а где так не говорят — нет', () => {
    for (const [id, got] of [['калі ласка', 'ласка калі'], ['дзень нараджэння', 'нараджэння дзень'], ['да пабачэння', 'пабачэння да'], ['два пункты', 'пункты два'], ['у мяне няма', 'няма у мяне'], ['наш дом', 'дом'], ['наш дом', 'наш сад']] as const) expect(verdict(id, got), got).toBe('wrong');
  });

  it('у каждого варианта порядка у и ў стоят по правилу, а предлог — при своём слове', () => {
    let n = 0;
    for (const w of phrases) for (const s of w.syn ?? []) if (checkBuild(s.split(' '), w) === 'order') {
      n++;
      expect(checkOrder(s.split(' '), w.be.t.split(' '), true), `${w.id} — ${s}`).toBe('other');
    }
    expect(n).toBeGreaterThanOrEqual(20);
  });
});

describe.each(SECTIONS.map((s) => [s.n, s] as const))('раздел %i: данные и уроки', (_n, sec) => {
  it('у слов уникальные ID, ударения на гласных, у вставок буква на месте пропуска', () => {
    expect(new Set(sec.words.map((w) => w.id)).size).toBe(sec.words.length);
    for (const w of sec.words) for (const i of w.be.s) expect('аеёіоуыэюяАЕЁІОУЫЭЮЯ', w.id).toContain(w.be.t[i]);
    for (const g of sec.gaps) expect(g.text.t.slice(g.at[0], g.at[1])).toBe(g.options[g.answer]);
    // «разам, асобна ці праз злучок»: правильное написание — то, что стоит в тексте; варианты различаются
    for (const g of sec.gaps.filter((x) => isSpacingGap(x.options))) {
      const [s, e] = spacingSpan(g.text.t, g.at);
      expect(spacingVariant(g.text.t, g.at, g.options[g.answer]!), g.id).toBe(g.text.t.slice(s, e));
      expect(new Set(g.options.map((o) => spacingVariant(g.text.t, g.at, o))).size, g.id).toBe(g.options.length);
      expect(g.kind, g.id).toBe('sentence');
    }
    for (const s of sec.splits ?? []) {
      expect(splitValid(s.options[s.answer]!), s.id).toBe(true);
      s.options.forEach((o, i) => i !== s.answer && expect(splitValid(o), o).toBe(false));
    }
    // знак прыпынку: правильный знак стоит в тексте; «бяз знака» — пустой пропуск; працяжнік — между пробелами и не бывает неверным вариантом
    for (const g of sec.gaps.filter((x) => isPunctGap(x.options))) {
      expect(g.kind, g.id).toBe('sentence');
      expect(new Set(g.options).size, g.id).toBe(g.options.length);
      const right = g.options[g.answer]!;
      if (right === '') expect(g.at[0], g.id).toBe(g.at[1]);
      if (right === '—') expect(g.text.t.charAt(g.at[0] - 1) + g.text.t.charAt(g.at[1]), g.id).toBe('  ');
      else expect(g.options.filter((o) => o !== right), g.id).not.toContain('—');
      if (right !== '—') expect(g.text.t[g.at[0] - 1], g.id).toMatch(/[\p{L}»)]/u);
    }
    // разбор сказа: ответ — один из вариантов, варианты — из списка для этого вопроса, выделение — внутри текста
    for (const p of sec.parses ?? []) {
      expect(p.choices, p.id).toContain(p.answer);
      for (const c of p.choices) expect(PARSE_CHOICES[p.ask], p.id).toContain(c);
      expect(p.choices.length, p.id).toBeGreaterThanOrEqual(2);
      if (p.ask === 'part') expect(p.at, p.id).toBeDefined();
      if (p.at) {
        expect(p.at[0], p.id).toBeLessThan(p.at[1]);
        expect(p.at[1], p.id).toBeLessThanOrEqual(p.text.t.length);
        expect(p.text.t.slice(p.at[0], p.at[1]).trim(), p.id).toBe(p.text.t.slice(p.at[0], p.at[1]));
      }
      expect(sec.lessons.find((l) => l.id === p.lesson)?.parses, p.id).toContain(p.id);
    }
  });
  it('уроки строятся при разных seed, ответы корректны', () => {
    for (const lesson of sec.lessons) {
      for (const seed of [3, 17, 2026]) {
        const tasks = lessonTasks({ section: sec, lesson, known: sec.words.filter((w) => w.lesson !== lesson.id), seed });
        expect(tasks.filter((t) => t.kind !== 'intro').length).toBeLessThanOrEqual(MAX_GRADED);
        for (const t of tasks) {
          if (t.kind === 'choice' || t.kind === 'gap' || t.kind === 'drill') expect(t.answer).toBeGreaterThanOrEqual(0);
          if (t.kind === 'choice') {
            // ни один неверный вариант не совпадает по переводу с правильным
            const right = t.options[t.answer]!;
            for (const o of t.options) if (o !== right) expect(JSON.stringify(o)).not.toBe(JSON.stringify(right));
          }
          if (t.kind === 'drill' && t.drill === 'gender') {
            const w = sec.words.find((x) => x.be.t === t.target!.t)!;
            expect(['m', 'f', 'n'][t.answer]).toBe(w.gender);
          }
          if (t.kind === 'drill' && t.drill === 'number') {
            const w = sec.words.find((x) => x.be.t === t.target!.t)!;
            expect(['sg', 'pl', 'both'][t.answer]).toBe(w.number);
          }
          if (t.kind === 'drill' && t.drill === 'hardsoft') {
            const site = consonantSites(t.target!.t).find((s) => s.i === t.mark![0])!;
            expect(t.answer, t.target!.t).toBe(site.soft ? 1 : 0);
          }
          if (t.kind === 'drill' && t.drill === 'voicing') {
            const site = voicingSites(t.target!.t).find((s) => s.i === t.mark![0])!;
            expect(t.answer, t.target!.t).toBe(site.voiced ? 0 : 1);
          }
          if (t.kind === 'drill' && t.drill === 'person') expect(t.answer + 1).toBe(PERSON[t.target!.t.toLowerCase()]);
          if (t.kind === 'drill' && t.drill === 'case') {
            // пытаньні — як у табліцы § 17
            const code = CASE_QUESTIONS.find(([, q]) => q.split('+').join('') === t.target!.t)![0];
            expect(t.options[t.answer]!.key).toBe(`drill.case.${code}`);
            expect(t.options.length).toBe(4);
          }
          if (t.kind === 'drill' && t.drill === 'conj') {
            const w = [...sec.words, ...SECTIONS.flatMap((s) => s.words)].find((x) => x.conj?.ty.t === t.target!.t)!;
            expect(t.answer + 1, t.target!.t).toBe(w.conj!.n);
            // признак спряжения виден в форме «ты …»: -еш/-аш — первое, -іш/-ыш — второе (§ 71)
            const end = t.target!.t.replace(/ся$|сься$/, '').slice(-2);
            if (['еш', 'аш', 'эш'].includes(end)) expect(w.conj!.n).toBe(1);
            if (['іш', 'ыш'].includes(end)) expect(w.conj!.n).toBe(2);
          }
          if (t.kind === 'drill' && t.drill === 'advq') {
            // слово могло прийти и из прошлых уроков (known)
            const w = sec.words.find((x) => x.be.t === t.target!.t)!;
            expect(ADVQ_ORDER[t.answer], t.target!.t).toBe(w.advq);
            expect(t.options.map((o) => o.key)).toEqual(ADVQ_ORDER.map((q) => `drill.advq.${q}`));
          }
          if (t.kind === 'drill' && t.drill === 'pos') {
            const w = sec.words.find((x) => x.be.t === t.target!.t)!;
            expect(t.options[t.answer]!.key).toBe(`drill.pos.${w.pos}`);
            expect(new Set(t.options.map((o) => o.key)).size).toBe(4);
          }
          if (t.kind === 'drill' && (t.drill === 'manner' || t.drill === 'place')) {
            const ch = t.target!.t[t.mark![0]]!.toLowerCase();
            const key = (t.drill === 'manner' ? MANNER : PLACE)[ch];
            expect(t.options[t.answer]!.key, `${t.target!.t}: ${ch}`).toBe(`drill.${t.drill}.${key}`);
          }
          if (t.kind === 'drill' && t.drill === 'parse') {
            // ответ — тот, что записан в разделе; все подписи есть в обоих языках интерфейса
            const p = sec.parses!.find((x) => `o:${x.id}` === t.card)!;
            expect(t.options[t.answer]!.key, p.id).toBe(`drill.${p.ask}.${p.answer}`);
            expect(t.prompt).toBe(`drill.${p.ask}`);
            for (const k of [t.prompt, ...t.options.map((o) => o.key!)]) {
              expect(UI_BE[k], k).toBeTruthy();
              expect(UI_RU[k], k).toBeTruthy();
            }
          }
          if (t.kind === 'drill' && t.drill === 'form') {
            // правильный вариант — форма (в предложении — то, что стоит на месте пропуска), варианты без знаков ударения
            if (t.gap) expect(t.options[t.answer]!.text).toBe(t.target!.t.slice(t.gap[0], t.gap[1]));
            else expect(t.options[t.answer]!.text).toBe(t.expected!.t);
            expect(t.prompt.startsWith('form.')).toBe(true);
          }
          if (t.kind === 'stress') expect(t.word.be.s).toContain(t.answer);
          if (t.kind === 'build') {
            // во фразе с не/ня, без/бяз среди плиток есть «двойник» (§ 94)
            const twin: Record<string, string> = { не: 'ня', ня: 'не', без: 'бяз', бяз: 'без' };
            for (const a of t.answer) if (twin[a]) expect(t.tiles.map((x) => x.t), t.word.id).toContain(twin[a]);
            // и у/ў в начале слова (§ 101): «яна ўстае» — среди плиток есть «устае»
            for (const a of t.answer) if (/^[уў]./.test(a)) expect(t.tiles.map((x) => x.t), t.word.id).toContain((a[0] === 'у' ? 'ў' : 'у') + a.slice(1));
          }
        }
      }
    }
    check(sectionReviewTasks(sec, 9));
  });
});

function check(tasks: Task[]) {
  for (const t of tasks) if (t.kind === 'choice' || t.kind === 'gap' || t.kind === 'drill') expect(t.answer).toBeLessThan(t.options.length);
}
