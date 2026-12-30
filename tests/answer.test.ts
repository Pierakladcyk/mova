import { describe, it, expect } from 'vitest';
import { checkAnswer, editDistance } from '../src/core/answer/check.ts';
import { COMBINING_ACUTE } from '../src/core/text/normalize.ts';

describe('проверка ответа', () => {
  it('регистр, пробелы, апостроф и ударение не важны', () => {
    expect(checkAnswer('  Вёскі ', ['вёскі']).verdict).toBe('correct');
    expect(checkAnswer("аб'ява", ['аб’ява']).verdict).toBe('correct');
    expect(checkAnswer('вада' + COMBINING_ACUTE, ['вада']).verdict).toBe('correct');
  });
  it('е/ё — орфография, с правилом', () => {
    const r = checkAnswer('вескі', ['вёскі']);
    expect(r.verdict).toBe('wrong');
    expect(r.rule).toBe('GRAPH-02');
  });
  it('пропущенный ь — правило § 99', () => {
    const r = checkAnswer('снег', ['сьнег']);
    expect(r.verdict).toBe('wrong');
    expect(r.rule).toBe('ORTH-19');
  });
  it('разделительный знак: после з — ь, после других твёрдых — апостроф (§ 7)', () => {
    const rule = (user: string, expected: string) => { const r = checkAnswer(user, [expected], { allowTypo: true }); return [r.verdict, r.rule]; };
    expect(rule('з’явіцца', 'зьявіцца')).toEqual(['wrong', 'GRAPH-05']);
    expect(rule('зявіцца', 'зьявіцца')).toEqual(['wrong', 'GRAPH-05']);
    expect(rule("раз'езд", 'разьезд')).toEqual(['wrong', 'GRAPH-05']);
    expect(rule('мілён', 'мільён')).toEqual(['wrong', 'GRAPH-05']);
    expect(rule('абьява', 'аб’ява')).toEqual(['wrong', 'GRAPH-06']);
    expect(rule('абява', 'аб’ява')).toEqual(['wrong', 'GRAPH-06']);
    expect(rule('зьявіцца', 'зьявіцца')).toEqual(['correct', undefined]);
  });
  it('у вместо ў — § 101', () => {
    expect(checkAnswer('было у бацькі', ['было ў бацькі']).rule).toBe('ORTH-27');
  });
  it('буквы и, щ, ъ — мягкая подсказка', () => {
    expect(checkAnswer('вески', ['вёскі']).letterHints).toEqual(['и']);
    expect(checkAnswer('еще', ['яшчэ']).letterHints).toEqual(['щ']);
  });
  it('опечатка засчитывается только там, где разрешено', () => {
    expect(checkAnswer('кніга', ['кніжка']).verdict).toBe('wrong');
    expect(checkAnswer('малако', ['малако']).verdict).toBe('correct');
    expect(checkAnswer('млако', ['малако'], { allowTypo: true }).verdict).toBe('typo');
    expect(checkAnswer('млако', ['малако']).verdict).toBe('wrong');
  });
  it('задание на ударение сравнивает знак ударения', () => {
    expect(checkAnswer('вада' + COMBINING_ACUTE, ['ва' + COMBINING_ACUTE + 'да'], { stressTask: true }).verdict).toBe('wrong');
  });
  it('расстояние Дамерау–Левенштейна', () => {
    expect(editDistance('вада', 'ваад')).toBe(1);
    expect(editDistance('кот', 'кот')).toBe(0);
  });
});
