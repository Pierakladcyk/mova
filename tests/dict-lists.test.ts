/** Списки переводов data/curated/dict/*.txt и ложных друзей: разбор строк и выбор нужной статьи словаря. */
import { describe, expect, it } from 'vitest';
import { joinRu, parseList, parseTraps, resolveItem } from '../src/pipeline/dict-info.ts';
import { plainStress } from '../src/pipeline/dict-forms.ts';
import type { DictEntry } from '../src/core/dictionary/pack.ts';

const e = (id: string, lemma: string, s: number, pos: string, ptag = ''): DictEntry => ({ id, lemma, s, pos, ptag, forms: [], flags: '', lines: [] });
const index = (...list: DictEntry[]) => {
  const m = new Map<string, DictEntry[]>();
  for (const x of list) m.set(x.lemma.toLowerCase(), [...(m.get(x.lemma.toLowerCase()) ?? []), x]);
  return m;
};

describe('список переводов', () => {
  it('тема, частотность, ударение, часть речи, номер статьи, несколько переводов', () => {
    const r = parseList('t.txt', "@ home | Дом | Дом\n# заметка\n1: замо+к=замок (на двери); ці:conj,part=или/ли\n2: люстра#g19=люстра; сям'я=семья; дом\n");
    expect(r.errors).toEqual([]);
    expect(r.themes).toEqual([{ id: 'home', be: 'Дом', ru: 'Дом' }]);
    expect(r.items.map(({ lemma, stress, pos, id, ru, tier, bare }) => ({ lemma, stress, pos, id, ru, tier, bare }))).toEqual([
      { lemma: 'замок', stress: 2, pos: undefined, id: undefined, ru: ['замок (на двери)'], tier: 1, bare: false },
      { lemma: 'ці', stress: 1, pos: 'conj,part', id: undefined, ru: ['или', 'ли'], tier: 1, bare: false },
      { lemma: 'люстра', stress: 0, pos: undefined, id: 'g19', ru: ['люстра'], tier: 2, bare: false },
      { lemma: 'сям’я', stress: 0, pos: undefined, id: undefined, ru: ['семья'], tier: 2, bare: false },
      { lemma: 'дом', stress: 1, pos: undefined, id: undefined, ru: ['дом'], tier: 2, bare: true },
    ]);
  });
  it('«@ -» — дальше только переводы без темы', () => {
    const r = parseList('t.txt', '@ home | Дом | Дом\n1: хата=дом\n@ -\n1: час=время');
    expect(r.items.map((x) => x.theme)).toEqual(['home', '-']);
    expect(r.themes.map((t) => t.id)).toEqual(['home']);
  });
  it('беларусские буквы в переводе, непонятные строки — ошибки', () => {
    expect(parseList('t.txt', '@ a | А | А\n1: ліст=ліст').errors).toHaveLength(1);
    expect(parseList('t.txt', '@ a | А | А\nхата=дом').errors).toHaveLength(1);
    expect(parseList('t.txt', '1: хата=дом').errors).toHaveLength(1); // нет темы
  });
});

describe('выбор статьи словаря', () => {
  const pal = index(e('g1', 'памяць', 1, 'noun'), e('g2', 'памяць', 2, 'verb'), e('g3', 'замак', 1, 'noun'), e('g4', 'замок', 2, 'noun'), e('g5', 'хворы', 1, 'adj'), e('g6', 'хворы', 1, 'noun', 'NCAINM5'));
  const ids = (lemma: string, ru: string, more = {}) => resolveItem({ lemma, stress: 0, ru: [ru], ...more }, pal).hits.map((x) => x.id);
  it('слова нет — ошибка, а не ближайшее похожее', () => {
    expect(resolveItem({ lemma: 'выдумка', stress: 0, ru: ['выдумка'] }, pal)).toEqual({ hits: [], why: 'нет в словаре' });
  });
  it('памяць — память или помять: без уточнения не угадывает', () => {
    expect(ids('памяць', 'память')).toEqual([]);
    expect(ids('памяць', 'память', { pos: 'noun' })).toEqual(['g1']);
    expect(ids('памяць', 'помять', { stress: 2 })).toEqual(['g2']);
  });
  it('хворы — и прилагательное, и «больной» человек', () => {
    expect(ids('хворы', 'больной').sort()).toEqual(['g5', 'g6']);
  });
  it('у двойника свой перевод: общий к нему не относится', () => {
    const trus = index(e('g1', 'трус', 1, 'noun', 'NCAINM1'), e('g2', 'трус', 1, 'noun', 'NCIINM1'));
    const it = { lemma: 'трус', stress: 0, ru: ['кролик'] };
    expect(resolveItem(it, trus).hits.map((x) => x.id)).toEqual(['g1', 'g2']);
    expect(resolveItem(it, trus, new Set(['g2'])).hits.map((x) => x.id)).toEqual(['g1']);
    expect(resolveItem({ ...it, id: 'g2', ru: ['землетрясение'] }, trus, new Set(['g2'])).hits.map((x) => x.id)).toEqual(['g2']);
    expect(resolveItem(it, trus, new Set(['g1', 'g2']))).toMatchObject({ hits: [], why: expect.stringContaining('укажите номер') });
    expect(resolveItem({ ...it, id: 'g9' }, trus).hits).toEqual([]);
  });
  it('«=-»: значение двойника не установлено, перевода нет', () => {
    const r = parseList('t.txt', '@ a | А | А\n1: раўніна#g18=-; дом');
    expect(r.errors).toEqual([]);
    expect(r.items.map((x) => [x.lemma, x.id, x.ru.length ? x.ru : 'нет'])).toContainEqual(['раўніна', 'g18', 'нет']);
  });
  it('перевод с пояснением вытесняет такой же без пояснения', () => {
    expect(joinRu(['замок'], ['замок (на двери)'])).toEqual(['замок (на двери)']);
    expect(joinRu(['число'], ['счёт', 'число'])).toEqual(['число', 'счёт']);
  });
});

describe('ложные друзья', () => {
  it('русское слово, пометка «не только», правильный перевод', () => {
    const r = parseTraps('# заметка\nдыван = диван : канапа\nгуляць = + гулять\nбуйны+ = буйный : бу+йны\nліст = лист (бумаги) : аркуш\n');
    expect(r.errors).toEqual([]);
    expect(r.list.map(({ lemma, stress, ru, also, be }) => [lemma, stress, ru, also, be])).toEqual([
      ['дыван', 0, 'диван', false, 'канапа'],
      ['гуляць', 0, 'гулять', true, undefined],
      ['буйны', 2, 'буйный', false, 'бу+йны'],
      ['ліст', 0, 'лист (бумаги)', false, 'аркуш'],
    ]);
  });
  it('непонятная строка и беларусское слово вместо русского — ошибки', () => {
    expect(parseTraps('дыван диван').errors).toHaveLength(1);
    expect(parseTraps('дыван = дывін').errors).toHaveLength(1);
  });
});

describe('ударение, которое видно по самому слову', () => {
  it('один слог или «ё»', () => {
    expect(plainStress('дом')).toBe(1);
    expect(plainStress('сёлы')).toBe(1);
    expect(plainStress('мёд')).toBe(1);
    expect(plainStress('вада')).toBe(0);
    expect(plainStress('радыёаматарскі')).toBe(0); // длинное сложное слово: «ё» может быть побочным
  });
});
