import { describe, it, expect } from 'vitest';
import { applyActivity, EMPTY_PROFILE } from '../src/app/state/profile.ts';
import { pluralForm } from '../src/app/i18n/i18n.tsx';

describe('серия дней и минуты', () => {
  const d = (s: string) => new Date(s + 'T12:00:00Z');
  it('первое занятие начинает серию', () => {
    const p = applyActivity(EMPTY_PROFILE, 10, 3, d('2026-11-29'));
    expect(p).toMatchObject({ xp: 10, streak: 1, todayMinutes: 3, lastActiveDate: '2026-11-29' });
  });
  it('вчера было занятие — серия растёт; второй раз за день — не растёт', () => {
    let p = applyActivity(EMPTY_PROFILE, 10, 3, d('2026-11-28'));
    p = applyActivity(p, 10, 2, d('2026-11-29'));
    expect(p.streak).toBe(2);
    p = applyActivity(p, 5, 4, d('2026-11-29'));
    expect(p).toMatchObject({ streak: 2, todayMinutes: 6, xp: 25 });
  });
  it('пропуск дня начинает серию заново', () => {
    let p = applyActivity(EMPTY_PROFILE, 10, 3, d('2026-11-26'));
    p = applyActivity(p, 10, 3, d('2026-11-29'));
    expect(p.streak).toBe(1);
  });
});

describe('формы числа (be, ru)', () => {
  it('1 дзень, 2 дні, 5 дзён, 11 дзён, 21 дзень, 22 дні', () => {
    expect([1, 2, 5, 11, 21, 22, 0, 14, 101].map(pluralForm)).toEqual(['one', 'few', 'many', 'many', 'one', 'few', 'many', 'many', 'one']);
  });
});
