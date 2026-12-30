/** Календарные дни по местному времени и «пора повторить». */
import { describe, expect, it } from 'vitest';
import { dayKey, dayStart, daysBetween, shiftDay } from '../src/core/day.ts';
import { dueCards, forecast, isDue, newCard, review, type Card } from '../src/core/srs/fsrs.ts';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

describe('дни', () => {
  it('число — местное, а не по Гринвичу', () => {
    expect(dayKey(at(24, 0, 10))).toBe('2026-12-24');
    expect(dayKey(at(24, 23, 50))).toBe('2026-12-24');
  });
  it('соседние дни — через месяц, год и перевод часов', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
    let k = '2026-01-01';
    for (let i = 0; i < 730; i++) {
      const next = shiftDay(k, 1);
      expect(daysBetween(k, next)).toBe(1);
      expect(shiftDay(next, -1)).toBe(k);
      k = next;
    }
    expect(k).toBe('2028-01-01');
  });
  it('начало дня', () => {
    expect(dayKey(dayStart(at(24, 23)))).toBe('2026-12-24');
    expect(new Date(dayStart(at(24, 23))).getHours()).toBe(0);
  });
});

describe('пора повторить', () => {
  const card = (due: number, lastReview: number): Card => ({ ...review(newCard('a', lastReview), 4, lastReview), due });
  it('повторение с сегодняшним числом доступно с утра', () => {
    const c = card(at(24, 21), at(20, 21));
    expect(isDue(c, at(24, 8))).toBe(true);
    expect(isDue(c, at(23, 23))).toBe(false);
    expect(forecast([c], 7, at(24, 8))[0]).toBe(1);
  });
  it('занятие около полуночи не возвращает слово через десять минут', () => {
    const c = card(at(25, 23, 55), at(24, 23, 55));
    expect(isDue(c, at(25, 0, 5))).toBe(false);
    expect(isDue(c, at(25, 14))).toBe(true);
  });
  it('учебные шаги — по минутам', () => {
    const c = review(newCard('a', at(24, 10)), 3, at(24, 10));
    expect(isDue(c, at(24, 10, 5))).toBe(false);
    expect(isDue(c, at(24, 10, 11))).toBe(true);
  });
  it('новые карточки не ждут повторения', () => {
    expect(dueCards([newCard('a', 0)], at(24, 10))).toEqual([]);
  });
});
