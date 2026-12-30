import { describe, it, expect } from 'vitest';
import {
  APOSTROPHE,
  COMBINING_ACUTE,
  canon,
  stripStress,
  stressFromPlus,
  withStressMark,
  searchKeyU,
  countVowels,
} from '../src/core/text/normalize.ts';

const ACUTE = COMBINING_ACUTE;

describe('normalize', () => {
  it('канонический апостроф U+2019', () => {
    expect(APOSTROPHE.codePointAt(0)).toBe(0x2019);
    expect(canon("аб'ява")).toBe('аб' + APOSTROPHE + 'ява');
    expect(canon('аб' + String.fromCharCode(0x2bc) + 'ява')).toBe('аб' + APOSTROPHE + 'ява');
  });
  it('ударение снимается', () => {
    expect(stripStress('вада' + ACUTE)).toBe('вада');
    expect(stripStress('вада+')).toBe('вада');
  });
  it('ударение из грамматической базы', () => {
    expect(stressFromPlus('вада+')).toEqual([2]);
    expect(stressFromPlus('а+')).toEqual([1]);
    expect(stressFromPlus('во+ды')).toEqual([1]);
  });
  it('знак ударения для показа; над ё не ставится', () => {
    expect(withStressMark('вада', 2)).toBe('вада' + ACUTE);
    expect(withStressMark('вёска', 1)).toBe('вёска');
  });
  it('ключ поиска: ў в начале = у, регистр не важен', () => {
    expect(searchKeyU('Ўнівэрсытэт')).toBe('унівэрсытэт');
  });
  it('число гласных', () => {
    expect(countVowels('пытаньне')).toBe(3);
  });
});
