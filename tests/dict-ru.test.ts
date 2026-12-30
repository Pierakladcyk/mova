/** Большой список переводов: запись, упаковка, поиск по-русски и то, что перевод есть почти у каждого слова. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DictEngine, type Hit, type InfoMap } from '../src/core/dictionary/engine.ts';
import { entryOf, unpackRows, type PackedPatterns, type PackedWords } from '../src/core/dictionary/pack.ts';
import { packRu, ruKey, ruScore, RuText, ruWords, type PackedRu } from '../src/core/dictionary/ru-text.ts';
import { parseRu, readRu, ruFault, ruLines, type RuList } from '../src/pipeline/dict-ru.ts';

const read = <T>(f: string): T => JSON.parse(readFileSync(`public/data/dict/${f}.json`, 'utf8')) as T;
const words = read<PackedWords>('words');
const patterns = read<PackedPatterns>('patterns');
const info = read<{ words: InfoMap }>('info').words;
const text = read<PackedRu>('ru').t;
const engine = new DictEngine(words, patterns, info, text);
const lemmas = (list: Hit[]) => list.map((h) => h.lemma);

describe('строки переводов', () => {
  const ru = new RuText(packRu(['дом/здание', '', 'лук (оружие)', 'ёж', 'Лукаш', 'железная дорога', 'излучина/лук']).t);
  it('перевод достаётся по номеру строки', () => {
    expect(ru.size).toBe(7);
    expect([ru.get(0), ru.get(1), ru.get(2), ru.get(6)]).toEqual([['дом', 'здание'], undefined, ['лук (оружие)'], ['излучина', 'лук']]);
  });
  it('поиск: точный перевод выше похожих, «ё» и «е» — одно и то же, слово ищется с начала', () => {
    expect([...ru.find('лук')]).toEqual([[2, 900], [4, 600], [6, 900]]);
    expect([...ru.find('Еж')]).toEqual([[3, 900]]);
    expect([...ru.find('дорога')]).toEqual([[5, 500]]);
    expect([...ru.find('дорога железная')]).toEqual([[5, 500]]);
    expect([...ru.find('рога')]).toEqual([]);
    expect([...ru.find('лу')]).toEqual([]);
    expect([...ru.find(' — ')]).toEqual([]);
  });
  it('слова с таким же переводом', () => {
    expect(ru.same(new Set(['лук', 'здание']))).toEqual([0, 6]);
    expect(ru.same(new Set())).toEqual([]);
  });
  it('оценка совпадения', () => {
    const of = (q: string, r: string) => ruScore(ruKey(q), ruWords(q), r.split('/').map(ruKey), ruWords(r));
    expect([of('лук', 'лук (оружие)'), of('лук', 'лукавый'), of('оружие', 'лук (оружие)'), of('ору', 'лук (оружие)'), of('стрела', 'лук (оружие)')]).toEqual([900, 600, 500, 400, 0]);
  });
});

describe('список переводов', () => {
  it('ошибки записи замечаются', () => {
    expect(['дом/здание', '?', 'лук (оружие)', '-нибудь/-либо', '«Звезда» (газета)', 'кн. (книга, князь)'].map(ruFault)).toEqual(['', '', '', '', '', '']);
    expect(['дом/', 'дом / здание', 'лук (оружие', 'дзіўны', 'word', 'дом/дом', ''].map((x) => ruFault(x) !== '')).toEqual([true, true, true, true, true, true, true]);
    const list: RuList = { byId: new Map(), errors: [] };
    parseRu('# пояснение\n\ng1,g2\tхата\tдом\ng2\tхата\tизба\ng3\tхата', 'x.txt', list);
    expect(list.byId.get('g1')).toEqual({ lemma: 'хата', ru: 'дом' });
    expect(list.errors).toEqual(['x.txt:4: статья g2 («хата») уже переведена', 'x.txt:5: нужны три поля через табуляцию']);
  });
  it('перевод к другому слову или к исчезнувшей статье — ошибка', () => {
    const list: RuList = { byId: new Map([['g1', { lemma: 'хата', ru: 'дом' }], ['g2', { lemma: 'рака', ru: 'река' }], ['g3', { lemma: 'ох', ru: '?' }], ['g9', { lemma: 'лес', ru: 'лес' }]]), errors: [] };
    const r = ruLines([{ id: 'g1', lemma: 'хата' }, { id: 'g2', lemma: 'рак' }, { id: 'g3', lemma: 'ох' }, { id: 'g4', lemma: 'бор' }], list, (id) => id === 'g1');
    expect(r.lines).toEqual(['', 'река', '', '']);
    expect([r.translated, r.unknown]).toEqual([1, 1]);
    expect(r.errors).toEqual(['перевод статьи g2 записан к слову «рака», а в словаре это «рак»', 'перевод «лес» — статьи g9 в словаре нет']);
  });
  it('исходный список записан без ошибок и совпадает с собранным', () => {
    const list = readRu();
    const rows = unpackRows(words).map((r) => ({ id: r.id, lemma: entryOf(r, [], words.ptags).lemma }));
    const r = ruLines(rows, list, (id) => !!info[id]);
    expect(r.errors).toEqual([]);
    expect(packRu(r.lines).t).toBe(text);
    // каждое слово или переведено, или честно отмечено «?» (само или вместе с таким же на вид)
    const hit = (id: string) => engine.hitById(id)!;
    expect(rows.filter(({ id }) => !hit(id).ru && list.byId.get(id)?.ru !== '?' && list.byId.get(hit(id).id)?.ru !== '?').map((x) => x.lemma)).toEqual([]);
  });
});

describe('словарь с переводами всех слов', () => {
  it('перевод есть почти у каждого слова', () => {
    expect(engine.withRu / engine.total).toBeGreaterThan(0.985);
    expect(engine.byLemma('чарапаха')[0]!.ru).toEqual(['черепаха']);
  });
  it('любое слово находится по-русски, слова из уроков — раньше остальных', () => {
    expect(lemmas(engine.search('железная дорога').ru)[0]).toBe('чыгунка');
    expect(lemmas(engine.search('коростель').ru)).toContain('дзяркач');
    expect(lemmas(engine.search('лук').ru)[0]).toBe('цыбуля');
    const { ru } = engine.search('дом', undefined, 200);
    const known = ru.map((h) => !!h.info);
    expect(known.indexOf(false)).toBeGreaterThan(known.filter(Boolean).length / 2);
  });
  it('похожие с виду слова с разным значением показываются отдельно', () => {
    const kruk = engine.byLemma('крук').filter((h) => h.pos === 'noun').map((h) => h.ru!.join('/'));
    expect(kruk.length).toBeGreaterThan(1);
    expect(kruk.join(' ')).toMatch(/ворон/);
    expect(kruk.join(' ')).toMatch(/крюк/);
  });
  it('другое слово с тем же переводом — тоже верный ответ, слово с другим значением — нет', () => {
    expect(engine.alsoMeans('зярцала', 'зеркало')?.lemma).toBe('зярцала');
    expect(engine.alsoMeans(' Лістаноша ', 'почтальон')?.lemma).toBe('лістаноша');
    expect(engine.alsoMeans('лук', 'лук (растение)')).toBeUndefined();
    expect(engine.alsoMeans('акно', 'зеркало')).toBeUndefined();
    expect(engine.alsoMeans('зярцалаа', 'зеркало')).toBeUndefined();
    expect(engine.alsoMeans('', 'зеркало')).toBeUndefined();
  });
  it('перевод из уроков главнее большого списка', () => {
    for (const [id, x] of Object.entries(info)) expect(engine.hitById(id)!.ru, id).toEqual(engine.hitById(id)!.info?.ru ?? x.ru);
  });
  it('без списка или со списком от другой сборки словарь работает по-прежнему', () => {
    const none = new DictEngine(words, patterns, info);
    const wrong = new DictEngine(words, patterns, info, `${text}\nлишняя строка`);
    for (const e of [none, wrong]) {
      expect(lemmas(e.search('аист').ru)).toContain('бусел');
      expect(e.byLemma('чарапаха')[0]!.ru).toEqual(['черепаха']);
      expect(e.search('коростель').ru).toEqual([]);
      expect(e.withRu).toBeLessThan(6000);
    }
  });
});
