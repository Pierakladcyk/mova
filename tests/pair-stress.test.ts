/**
 * Ударения словаря: пара в официальном правописании, правила суффиксов и проверка готовых данных приложения.
 * Знак ударения в ожиданиях — номер ударной гласной.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addSuffixStress, avaStress, isClassicPair, ouvaStress, samePtag, skeleton, stressByPair, stressOfMarked, wantsStress,
  type PairWord,
} from '../src/pipeline/pair-stress.ts';
import { loanCandidates } from '../src/core/convert/official-to-tarask.ts';
import { DictEngine } from '../src/core/dictionary/engine.ts';
import type { PackedPatterns, PackedWords } from '../src/core/dictionary/pack.ts';

/** Статья из пар «форма·тег» или «форма·тег·ударение». */
const word = (lemma: string, ptag: string, forms: string): PairWord => ({
  id: 'w1',
  lemma,
  ptag,
  forms: forms.split(' ').map((x) => {
    const [f, t, s] = x.split('·') as [string, string, string?];
    return { f, t, s: s ?? '' };
  }),
});
const marks = (w: PairWord): string => w.forms.map((x) => `${x.f}/${x.s}`).join(' ');

describe('пара в официальном правописании', () => {
  it('системные различия стираются, разные слова не путаются', () => {
    for (const [a, b] of [
      ['суседзкі', 'суседскі'], ['вынаходзтва', 'вынаходства'], ['парыскі', 'парыжскі'], ['Ісьляндыя', 'Ісландыя'],
      ['прыяжджаць', 'прыязджаць'], ['партнэр', 'партнёр'], ['мантэр', 'манцёр'], ['лідэр', 'лідар'], ['нікатын', 'нікацін'],
      ['акварыюм', 'акварыум'], ['радыюс', 'радыус'], ['нэўтральны', 'нейтральны'], ['леўкацыт', 'лейкацыт'],
    ] as const) expect(`${a}: ${skeleton(a) === skeleton(b) && isClassicPair(a, b)}`).toBe(`${a}: true`);
  });
  it('пара берётся только в нужную сторону', () => {
    // «енка» — не «энка»: «э» бывает на месте официальной «е», а не наоборот
    expect(isClassicPair('енка', 'энка')).toBe(false);
    expect(isClassicPair('нікацін', 'нікатын')).toBe(false);
    expect(isClassicPair('дом', 'дым')).toBe(false);
  });
  it('часть речи, род и склонение должны совпадать; точка — «неизвестно»', () => {
    expect(samePtag('NC..NM1', 'NCIINM1')).toBe(true);
    expect(samePtag('NC..NF2', 'NCIINM1')).toBe(false);
    expect(samePtag('NP..NF2', 'NCIINF2')).toBe(false);
    expect(samePtag('V.M', 'VIMN1')).toBe(true);
    expect(samePtag('RA', 'ARP')).toBe(false);
  });
  it('номера ударных гласных; «ё» ударная и без знака', () => {
    expect(stressOfMarked('сусе+дскі')).toBe('2');
    expect(stressOfMarked('партнёр')).toBe('2');
    // второстепенное ударение: главное — на «ё», поэтому одного номера нет
    expect(stressOfMarked('бро+нетранспарцёр')).toBe('1,5');
  });
  it('ударение берётся, только если у пары есть почти все формы и ударение у всех пар одно', () => {
    const w = word('суседзкі', 'ARP', 'суседзкі·MNS суседзкага·MGS суседзкая·FNS');
    const base = [{ f: 'сусе+дскі', t: 'MNS' }, { f: 'сусе+дскага', t: 'MGS' }, { f: 'сусе+дская', t: 'FNS' }];
    expect(stressByPair(w, [base])).toEqual(['2', '2', '2']);
    expect(stressByPair(w, [base.slice(0, 1)])).toBe(null);
    const other = base.map((x) => ({ ...x, f: x.f.replace('сусе+дск', 'су+седск') }));
    expect(stressByPair(w, [base, other])).toBe(null);
  });
  it('знак нужен словам с двумя гласными и без «ё»', () => {
    expect(['дом', 'мова', 'лён', 'калёквіюм'].map(wantsStress)).toEqual([false, true, false, false]);
  });
});

describe('ударение по суффиксу', () => {
  it('-ава́ць, -у́ю', () => {
    expect(['мантаваць', 'мантую', 'мантуеш', 'мантуйце', 'мантаваў', 'мантавалі', 'мантаваныя', 'мантаваньнем'].map(avaStress))
      .toEqual(['3', '2', '2', '2', '3', '3', '3', '3']);
    // «ава» в корне — не суффикс
    expect(avaStress('авансуецца')).toBe('3');
    expect(avaStress('кава')).toBe('');
  });
  it('-о́ўваць', () => {
    expect(['замаскоўвацца', 'перабазоўваю', 'выпрацоўвалі'].map(ouvaStress)).toEqual(['3', '4', '3']);
  });
  it('недостающие формы дописываются, известные ударения не меняются', () => {
    const w = word('дрэйфаваць', 'VIMN1', 'дрэйфаваць·0·3 дрэйфую·R1S·2 дрэйфуй·I2S');
    addSuffixStress([w]);
    expect(marks(w)).toBe('дрэйфаваць/3 дрэйфую/2 дрэйфуй/2');
  });
  it('исконные и короткие глаголы, «вы-» и «-ства-» правило не трогает', () => {
    const list = [
      word('каваць', 'VTMN1', 'каваць·0·2 кую·R1S·2'), word('перакаваць', 'V..', 'перакаваць·0 перакую·F1S'),
      word('радаваць', 'VTMN1', 'радаваць·0·1 радую·R1S·1'), word('парадаваць', 'V..', 'парадаваць·0 парадую·F1S'),
      word('вымураваць', 'V..', 'вымураваць·0 вымурую·F1S'), word('паплаваць', 'V..', 'паплаваць·0 паплаваю·F1S'),
      word('марадэрстваваць', 'V..', 'марадэрстваваць·0 марадэрствую·R1S'),
    ];
    const before = list.map(marks);
    addSuffixStress(list);
    expect(list.map(marks)).toEqual(before);
  });
  it('причастие и имя — только рядом с глаголом на -ава́ць', () => {
    const verb = word('мантаваць', 'V..', 'мантаваць·0 мантую·R1S');
    const known = word('мантаваны', 'PPP', 'мантаваны·MNS мантавана·R');
    const alone = word('памілаваны', 'PPP', 'памілаваны·MNS');
    addSuffixStress([known, alone, verb]);
    expect([known, alone, verb].map(marks)).toEqual(['мантаваны/3 мантавана/3', 'памілаваны/', 'мантаваць/3 мантую/2']);
  });
  it('-і́зм, -а́цыя и другие постоянные суффиксы', () => {
    const list = [word('сымбалізм', 'NC..NM1', 'сымбалізм·NS сымбалізму·GS'), word('экранізацыя', 'NC..NF2', 'экранізацыя·NS экранізацый·GP'), word('акатыст', 'NC..NM1', 'акатыст·NS')];
    addSuffixStress(list);
    expect(list.map(marks)).toEqual(['сымбалізм/3 сымбалізму/3', 'экранізацыя/4 экранізацый/4', 'акатыст/']);
  });
});

describe('глаголы на -і́раваць', () => {
  const find = (w: string, want: string) => loanCandidates(w).find((c) => c.text === want)?.stress;
  it('ударный слог выпал — ударение встаёт на -ава́ць, -у́ю', () => {
    expect(find('дазі+раваць', 'дазаваць')).toEqual([3]);
    expect(find('дазі+рую', 'дазую')).toEqual([2]);
    expect(find('анексі+раваны', 'анэксаваны')).toEqual([4]);
    expect(find('армі+раванне', 'армаваньне')).toEqual([3]);
  });
  it('другое ударение остаётся на месте', () => {
    expect(find('вы+фарміраваць', 'выфармаваць')).toEqual([1]);
    expect(find('фарміру+ю', 'фармую')).toEqual([2]);
  });
});

describe('готовый словарь', () => {
  const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../public/data/dict/${f}`, import.meta.url), 'utf8')) as T;
  const packed = read<PackedWords>('words.json');
  const dict = new DictEngine(packed, read<PackedPatterns>('patterns.json'), {});
  const vowels = (w: string): number => [...w.toLowerCase()].filter((c) => 'аеёіоуыэюя'.includes(c)).length;
  /** Все слова словаря — один проход на весь набор проверок: слово → его ударения. */
  const hits = Array.from({ length: packed.n }, (_, i) => dict.hit(i));
  const stresses = new Map<string, Set<number>>();
  for (const h of hits) stresses.set(h.lemma, (stresses.get(h.lemma) ?? new Set()).add(h.s));
  it('ударение слова не расходится с ударением его начальной формы', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const h of hits) {
      if (vowels(h.lemma) < 2) continue;
      const own = dict.entry(h.id)!.forms.filter((f) => f.f.toLowerCase() === h.lemma.toLowerCase());
      if (!own.length) continue;
      seen++;
      // у «за́мак» и «замо́к» статьи разные; внутри одной статьи начальная форма ударяется так же, как в заголовке
      if (!own.some((f) => f.s === h.s)) bad.push(`${h.lemma}: ${h.s} и ${own.map((f) => f.s).join(', ')}`);
    }
    expect(seen).toBeGreaterThan(120_000);
    expect(bad).toEqual([]);
  }, 60_000);
  it('после «з» — разделительный мягкий знак, а не апостроф (§ 7)', () => {
    expect([...stresses.keys()].filter((w) => /[зс]’[яеёю]/i.test(w))).toEqual([]);
    for (const w of ['зьява', 'зьезд', 'разьезд', 'зьесці', 'зьявіцца', 'аб’ява', 'сям’я']) expect(stresses.has(w), w).toBe(true);
  });
  it('частые слова, которых база в таком написании не знает', () => {
    const want: Record<string, number> = {
      суседзкі: 2, швэдзкі: 1, Ісляндыя: 2, вынаходзтва: 3, прыяжджаць: 3, партнэр: 2, лідэр: 1, катэр: 1, крыза: 1, 'матар’ял': 3,
      вакуўм: 1, нэўтральны: 2, радыюс: 1, сымболь: 1, мініятура: 4, дазаваць: 3, армаваць: 3, мантаваць: 3, замаскоўвацца: 3,
      сямсот: 2, васямсот: 3, вакно: 2,
    };
    expect(Object.fromEntries(Object.keys(want).map((w) => [w, [...(stresses.get(w) ?? [])]]))).toEqual(Object.fromEntries(Object.entries(want).map(([w, s]) => [w, [s]])));
  });
});
