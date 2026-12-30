/** «Слоўнік (вучоба)»: очередь занятия, возврат забытых слов, варианты ответа, статусы. */
import { describe, expect, it } from 'vitest';
import { newCard, review, type Card, type Rating } from '../src/core/srs/fsrs.ts';
import { isCourseCard, isWordCard, statusOf } from '../src/core/srs/status.ts';
import { choicesFor, comeBack, nextDays, planStudy, SESSION_WORDS, spread, statusCounts, stepsOf, verdictOf, type Step } from '../src/core/srs/study.ts';
import { rng } from '../src/core/course/generate.ts';

const T0 = new Date(2026, 11, 24, 12).getTime();
const DAY = 86_400_000;
const after = (id: string, ...g: Rating[]): Card => g.reduce((c, r) => review(c, r, Math.max(c.due, T0)), newCard(id, T0));
const inReview = (id: string, due: number, stability = 5): Card => ({ ...after(id, 4), due, stability, lastReview: due - stability * DAY });
const map = (...cards: Card[]) => new Map(cards.map((c) => [c.id, c]));

describe('план занятия', () => {
  it('сначала повторения, новых — не больше дневного остатка', () => {
    const known = map(inReview('a', T0 - DAY), inReview('b', T0 - 2 * DAY), inReview('c', T0 + 9 * DAY));
    const p = planStudy(['a', 'b', 'c', 'n1', 'n2', 'n3'], known, 2, T0);
    expect(p).toMatchObject({ due: 2, fresh: 2, extra: false });
    expect(p.queue.filter((x) => x < 'c')).toEqual(['b', 'a']); // самое просроченное — первым
    expect(p.queue.filter((x) => x[0] === 'n')).toEqual(['n1', 'n2']);
    expect(p.queue).not.toContain('c');
  });
  it('не больше двадцати слов за раз, новые распределены между повторениями', () => {
    const known = map(...Array.from({ length: 15 }, (_, i) => inReview(`r${i}`, T0 - DAY)));
    const p = planStudy([...known.keys(), ...Array.from({ length: 30 }, (_, i) => `n${i}`)], known, 30, T0);
    expect(p.queue).toHaveLength(SESSION_WORDS);
    expect(p.queue.slice(0, 7).some((x) => x[0] === 'n')).toBe(true);
  });
  it('план выполнен — можно повторить заранее, ближайшие по сроку первыми', () => {
    const known = map(inReview('a', T0 + 5 * DAY), inReview('b', T0 + 2 * DAY));
    expect(planStudy(['a', 'b', 'n'], known, 0, T0)).toEqual({ queue: ['b', 'a'], due: 0, fresh: 0, extra: true });
  });
});

describe('шаги занятия', () => {
  it('новое слово сначала показывают, спрашивают через два шага', () => {
    const steps = stepsOf(['n1', 'n2', 'n3', 'r'], (id) => id[0] === 'n');
    const at = (id: string, kind: Step['kind']) => steps.findIndex((s) => s.id === id && s.kind === kind);
    for (const n of ['n1', 'n2', 'n3']) {
      expect(at(n, 'intro')).toBeGreaterThanOrEqual(0);
      expect(at(n, 'ask')).toBeGreaterThan(at(n, 'intro'));
    }
    expect(at('n1', 'ask') - at('n1', 'intro')).toBeGreaterThanOrEqual(2);
    expect(at('r', 'intro')).toBe(-1);
    expect(steps).toHaveLength(7);
  });
  it('забытое слово возвращается через четыре карточки, но не бесконечно', () => {
    const rest: Step[] = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, kind: 'ask' }));
    const wrong = after('x', 1);
    expect(comeBack(rest, 'x', wrong, 0).map((s) => s.id)).toEqual(['a', 'b', 'c', 'd', 'x', 'e']);
    expect(comeBack([], 'x', wrong, 0).map((s) => s.id)).toEqual(['x']);
    expect(comeBack(rest, 'x', wrong, 4)).toBe(rest);
    expect(comeBack(rest, 'x', after('x', 4), 0)).toBe(rest); // «лёгка» — слово выучено, сегодня не вернётся
  });
  it('только что показанное слово не спрашивают сразу, если есть другие карточки', () => {
    const s = (ids: string) => [...ids].map((id): Step => ({ id, kind: 'ask' }));
    const ids = (list: Step[]) => list.map((x) => x.id).join('');
    expect(ids(spread(s('xabc'), 'x'))).toBe('abxc');
    expect(ids(spread(s('xa'), 'x'))).toBe('ax');
    expect(ids(spread(s('x'), 'x'))).toBe('x');
    expect(ids(spread(s('axb'), 'x'))).toBe('axb');
  });
  it('под оценками видно, когда слово вернётся: чем легче, тем позже', () => {
    const d = nextDays(inReview('a', T0, 10), T0);
    expect(d[1]).toBe(0);
    expect(d[2]).toBeGreaterThanOrEqual(1);
    expect(d[3]).toBeGreaterThan(d[2]);
    expect(d[4]).toBeGreaterThan(d[3]);
  });
});

describe('варианты перевода', () => {
  const w = (id: string, pos: string, theme: string, ...ru: string[]) => ({ id, ru, pos, themes: [theme] });
  const target = w('рука', 'noun', 'body', 'рука');
  const pool = [w('нага', 'noun', 'body', 'нога'), w('вока', 'noun', 'body', 'глаз'), w('вуха', 'noun', 'body', 'ухо'), w('бегчы', 'verb', 'motion', 'бежать'), w('далонь', 'noun', 'body', 'ладонь', 'рука'), target];
  it('четыре разных варианта, среди них правильный; похожие по теме и части речи', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { options, answer } = choicesFor(target, pool, rng(seed));
      expect(options[answer]).toBe('рука');
      expect([...options].sort()).toEqual(['глаз', 'нога', 'рука', 'ухо']);
    }
  });
  it('перевод, который тоже подходит, неправильным вариантом не становится', () => {
    const { options } = choicesFor(target, pool.slice(3), rng(1));
    expect(options).not.toContain('ладонь');
  });
  it('слово, которое пишется так же, неправильным вариантом не становится: прочитать его можно и так, и так', () => {
    const flour = { ...w('мука-1', 'noun', 'food', 'мука'), be: 'мука' };
    const pain = { ...w('мука-2', 'noun', 'food', 'мучение'), be: 'мука' };
    for (let seed = 1; seed < 20; seed++) expect(choicesFor(flour, [pain, ...pool], rng(seed)).options).not.toContain('мучение');
  });
  it('«замо́к (на двери)» и «замок» — один и тот же ответ', () => {
    const { options } = choicesFor(w('замок', 'noun', 'home', 'замок (на двери)'), [w('замак', 'noun', 'city', 'замок')], rng(1));
    expect(options).toEqual(['замок (на двери)']);
  });
});

describe('статусы слов', () => {
  it('новое → изучаю → знаю → выучено; забытое снова «изучаю»', () => {
    expect(statusOf(undefined)).toBe('new');
    expect(statusOf(newCard('a'))).toBe('new');
    expect(statusOf(after('a', 3))).toBe('learning');
    expect(statusOf(inReview('a', T0, 4))).toBe('learning');
    expect(statusOf(inReview('a', T0, 8))).toBe('known');
    expect(statusOf(inReview('a', T0, 30))).toBe('learned');
    expect(statusOf(review(inReview('a', T0, 30), 1, T0))).toBe('learning');
  });
  it('счёт по колоде', () => {
    expect(statusCounts(['a', 'b', 'c'], map(inReview('a', T0, 30), after('b', 1)))).toEqual({ new: 1, learning: 1, known: 0, learned: 1 });
  });
  it('слова из словаря не попадают в повторения курса, а слова курса — в обоих местах', () => {
    expect([isCourseCard('w:хата'), isCourseCard('o:x'), isCourseCard('d:g1')]).toEqual([true, true, false]);
    expect([isWordCard('w:хата'), isWordCard('d:g1'), isWordCard('o:x'), isWordCard('r:x')]).toEqual([true, true, false, false]);
  });
  it('оценка → запись в журнале', () => {
    expect(([1, 2, 3, 4] as const).map(verdictOf)).toEqual(['wrong', 'typo', 'correct', 'correct']);
  });
});
