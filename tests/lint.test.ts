import { describe, it, expect } from 'vitest';
import { lintText, softnessSites, geminationSites, type Lexicon } from '../src/core/lint/tarask.ts';
import { APOSTROPHE, COMBINING_ACUTE } from '../src/core/text/normalize.ts';

// словарь в спрошчаным напісанні (как после конвертера core/convert/novy.ts)
const lex: Lexicon = (() => {
  const s = new Set(['снег', 'зьява', 'дзве', 'пытанне', 'жыццё', 'вёска', 'вада', 'у', 'ўжо', 'ужо', 'мы', 'зрабілі', 'аддзел', 'сказка', 'было', 'ў', 'бацькі', 'ўрок', 'плян']);
  return { has: (w: string) => s.has(w) };
})();
// тот же словарь в классическом написании — для режима проверки самого словаря
const classicLex: Lexicon = (() => {
  const s = new Set(['сьнег', 'зьява', 'дзьве', 'пытаньне', 'жыцьцё', 'вёска', 'вада']);
  return { has: (w: string) => s.has(w) };
})();
const codes = (t: string, o = {}) => lintText(t, { lexicon: lex, ...o }).map((i) => i.code);

describe('линтер тарашкевицы (спрошчанае напісанне)', () => {
  it('запрещённые буквы и латиница', () => {
    expect(codes('щавель')).toContain('forbidden_letter');
    expect(codes('вaда')).toContain('latin_in_cyrillic'); // латинская a
    expect(codes('пiсьмо')).toContain('latin_in_cyrillic'); // латинская i
  });
  it('слова из словаря проходят без замечаний', () => {
    expect(codes('снег')).toEqual([]);
    expect(codes('пытанне')).toEqual([]);
    expect(codes('зьява')).toEqual([]); // раздзяляльны ь (§ 7)
    expect(codes('аддзел')).toEqual([]); // приставка ад- + дзел законна
  });
  it('классическое написание ловится и даёт подсказку', () => {
    const sug = (w: string) => lintText(w, { lexicon: lex }).find((i) => i.code === 'classic_spelling')?.suggestion;
    expect(sug('сьнег')).toBe('снег');
    expect(sug('жыцьцё')).toBe('жыццё');
    expect(sug('пытаньне')).toBe('пытанне');
    expect(sug('дзьве')).toBe('дзве');
  });
  it('апостроф после з — ошибка в любом написании: з’ява → зьява', () => {
    for (const spelling of ['novy', 'classic'] as const) {
      const bad = lintText('з' + APOSTROPHE + 'ява, раз' + APOSTROPHE + 'езд', { spelling }).filter((i) => i.code === 'apostrophe_after_zs');
      expect(bad.map((i) => [i.severity, i.suggestion])).toEqual([['error', 'зьява'], ['error', 'разьезд']]);
    }
    expect(codes('аб' + APOSTROPHE + 'ява сям' + APOSTROPHE + 'я')).not.toContain('apostrophe_after_zs');
  });
  it('наркамаўская лексика ловится: план → плян', () => {
    expect(lintText('план', { lexicon: lex }).find((i) => i.code === 'narkam_word')?.suggestion).toBe('плян');
  });
  it('е вместо ё', () => {
    expect(lintText('веска', { lexicon: lex }).find((i) => i.code === 'yo_missing')?.suggestion).toBe('вёска');
  });
  it('неизвестное слово — ошибка только при requireKnown', () => {
    expect(codes('кракозябра')).toEqual([]);
    expect(codes('кракозябра', { requireKnown: true })).toContain('unknown_word');
  });
  it('апостроф и ударение', () => {
    expect(codes("аб'ява")).toContain('apostrophe_kind');
    expect(codes('вада' + COMBINING_ACUTE)).toContain('stress_in_text');
    expect(codes('вада' + COMBINING_ACUTE, { allowStress: true })).not.toContain('stress_in_text');
  });
  it('§ 101: у → ў после гласной', () => {
    expect(codes('было у бацькі')).toContain('u_after_vowel');
    expect(codes('было ў бацькі')).not.toContain('u_after_vowel');
    expect(codes('брат у хаце')).not.toContain('u_after_vowel');
  });
});

describe('режим classic (проверка самого словаря)', () => {
  it('наркамаўка в классике ловится, как раньше', () => {
    const r = lintText('снег', { lexicon: classicLex, spelling: 'classic' });
    expect(r.map((i) => i.code)).toContain('softness_missing');
    expect(r.find((i) => i.code === 'narkam_word')?.suggestion).toBe('сьнег');
    expect(lintText('пытанне', { lexicon: classicLex, spelling: 'classic' }).find((i) => i.code === 'narkam_word')?.suggestion).toBe('пытаньне');
    expect(lintText('з' + APOSTROPHE + 'ява', { lexicon: classicLex, spelling: 'classic' }).map((i) => i.code)).toContain('apostrophe_after_zs');
  });
  it('места мягкости и удвоения', () => {
    expect(softnessSites('снег')).toEqual([0]);
    expect(softnessSites('сказка')).toEqual([]);
    expect(softnessSites('дзве')).toEqual([1]);
    expect(geminationSites('пытанне')).toEqual([4]);
  });
  it('цепочки мягкости: через ц — да, через п — нет', () => {
    expect(softnessSites('сцвярдзіць')).toEqual([0, 1]);
    expect(softnessSites('сплю')).toEqual([]);
  });
});
