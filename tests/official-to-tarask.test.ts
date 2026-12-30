import { describe, it, expect } from 'vitest';
import { baseCandidates, loanCandidates } from '../src/core/convert/official-to-tarask.ts';

const texts = (xs: { text: string }[]) => xs.map((x) => x.text);
const find = (xs: { text: string; stress: number[] }[], t: string) => xs.find((x) => x.text === t);

describe('официальное → кандидаты тарашкевицы', () => {
  it('ассимилятивная мягкость (§ 99)', () => {
    expect(texts(baseCandidates('сне+г'))).toContain('сьнег');
    expect(texts(baseCandidates('дзве+'))).toContain('дзьве');
    expect(texts(baseCandidates('цвёрды+'))).toContain('цьвёрды');
    expect(texts(baseCandidates('сцяна+'))).toContain('сьцяна');
    expect(texts(baseCandidates('не+сці'))).toContain('несьці');
  });
  it('перед к, г, х мягкость не обозначается', () => {
    expect(texts(baseCandidates('ска+зка'))).toEqual(['сказка']);
  });
  it('удвоения (§ 11)', () => {
    expect(texts(baseCandidates('пыта+нне'))).toContain('пытаньне');
    expect(texts(baseCandidates('жыццё+'))).toContain('жыцьцё');
    expect(texts(baseCandidates('стаго+ддзе'))).toContain('стагодзьдзе');
    expect(texts(baseCandidates('вясе+лле'))).toContain('вясельле');
  });
  it('апостроф после з, с → ь', () => {
    expect(texts(baseCandidates("з'я+ва"))).toContain('зьява');
  });
  it('ударение переносится по номеру гласной', () => {
    expect(find(baseCandidates('пыта+нне'), 'пытаньне')?.stress).toEqual([2]);
    expect(find(baseCandidates('вада+'), 'вада')?.stress).toEqual([2]);
  });
  it('заимствования: э, ы, мягкое л, вставное а, -іраваць', () => {
    expect(texts(loanCandidates('газе+та'))).toContain('газэта');
    expect(texts(loanCandidates('сігна+л'))).toContain('сыгнал');
    expect(texts(loanCandidates('пла+н'))).toContain('плян');
    expect(texts(loanCandidates('тэа+тр'))).toContain('тэатар');
    expect(find(loanCandidates('тэа+тр'), 'тэатар')?.stress).toEqual([2]);
    expect(texts(loanCandidates('фармірава+ць'))).toContain('фармаваць');
    expect(find(loanCandidates('фармірава+ць'), 'фармаваць')?.stress).toEqual([3]);
  });
});
