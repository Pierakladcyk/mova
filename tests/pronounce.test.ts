import { describe, it, expect } from 'vitest';
import { pronounce, VOICED_TO_VOICELESS } from '../src/core/phon/pronounce.ts';

describe('TBL-51 (§ 4): пары звонкий — глухой', () => {
  it('восемь пар, как в учебнике', () => {
    expect(VOICED_TO_VOICELESS).toEqual({ б: 'п', д: 'т', ґ: 'к', г: 'х', з: 'с', ж: 'ш', дз: 'ц', дж: 'ч' });
  });
});

describe('TBL-53 (§ 14): «пішацца — вымаўляецца»', () => {
  const cases: Array<[string, string]> = [
    ['рэдка', 'рэтка'], ['ножка', 'ношка'], ['гразка', 'граска'], ['абхапіць', 'апхапіць'],
    ['боб', 'боп'], ['лёд', 'лёт'], ['дождж', 'дошч'],
    ['касьба', 'казьба'], ['малацьба', 'маладзьба'],
  ];
  for (const [w, p] of cases) it(`${w} → ${p}`, () => expect(pronounce(w)).toBe(p));
});

describe('TBL-50 (§ 100): «чуваць — пішацца»', () => {
  const cases: Array<[string, string]> = [
    ['матцы', 'маццы'], ['дачцы', 'даццы'], ['загадчык', 'загаччык'],
    ['людзкі', 'люцкі'], ['швэдзкі', 'швэцкі'],
  ];
  for (const [w, p] of cases) it(`${w} → ${p}`, () => expect(pronounce(w)).toBe(p));
  it('§ 98: «просьба» → «прозьба», «пяцьдзесят» → «пядзьдзесят»', () => {
    expect(pronounce('просьба')).toBe('прозьба');
    expect(pronounce('пяцьдзесят')).toBe('пядзьдзесят');
  });
});
