import { describe, it, expect } from 'vitest';
import { newCard, review, dueCards, intervalDays, retrievability, forecast } from '../src/core/srs/fsrs.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 29, 10);

describe('FSRS-4.5', () => {
  it('при удержанности 90 % интервал равен стабильности', () => {
    expect(intervalDays(10)).toBe(10);
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 3);
  });
  it('новая карточка: «памятаю» → учебный шаг, потом повторение через дни', () => {
    let c = newCard('w:дзякуй', T0);
    c = review(c, 3, T0);
    expect(c.state).toBe('learning');
    expect(c.due - T0).toBe(10 * 60_000);
    c = review(c, 3, c.due);
    expect(c.state).toBe('review');
    expect(Math.round((c.due - c.lastReview) / DAY)).toBeGreaterThanOrEqual(3);
  });
  it('«лёгка» сразу в долгое повторение, «не памятаю» — через минуту', () => {
    const easy = review(newCard('a', T0), 4, T0);
    expect(easy.state).toBe('review');
    expect((easy.due - T0) / DAY).toBeGreaterThanOrEqual(13);
    const again = review(newCard('b', T0), 1, T0);
    expect(again.state).toBe('learning');
    expect(again.due - T0).toBe(60_000);
  });
  it('забытая выученная карточка теряет стабильность и считается провалом', () => {
    let c = review(newCard('c', T0), 4, T0);
    const s = c.stability;
    c = review(c, 1, c.due);
    expect(c.state).toBe('relearning');
    expect(c.lapses).toBe(1);
    expect(c.stability).toBeLessThan(s);
  });
  it('успешное повторение увеличивает интервал', () => {
    let c = review(newCard('d', T0), 4, T0);
    const first = c.due - T0;
    c = review(c, 3, c.due);
    expect(c.due - c.lastReview).toBeGreaterThan(first);
  });
  it('очередь и прогноз', () => {
    const a = review(newCard('a', T0), 1, T0);
    const b = review(newCard('b', T0), 4, T0);
    expect(dueCards([a, b], T0 + 2 * 60_000).map((x) => x.id)).toEqual(['a']);
    expect(forecast([a, b], 7, T0)[0]).toBe(1);
  });
});

describe('прогноз по календарным дням', () => {
  it('карточка «через сутки» — это завтра, даже если сейчас на минуту позже', () => {
    const now = new Date(2026, 10, 29, 12, 0).getTime();
    const c = { ...review(newCard('z', now), 4, now), due: now + DAY };
    expect(forecast([c], 7, now + 60_000)[1]).toBe(1);
    const late = { ...c, due: new Date(2026, 10, 29, 23, 59).getTime() };
    expect(forecast([late], 7, now)[0]).toBe(1);
  });
});
