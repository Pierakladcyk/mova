/** Раздел «Словарь»: упаковка статей, поиск, таблицы форм, колоды. Проверяется собранный словарь из public/data/dict. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkAnswer, isAnotherWord } from '../src/core/answer/check.ts';
import { DictEngine, queryKey, type Hit, type InfoMap } from '../src/core/dictionary/engine.ts';
import { entryOf, packDict, parsePattern, unpackRows, type DictEntry, type PackedPatterns, type PackedWords } from '../src/core/dictionary/pack.ts';
import { ownTables, tableOf, type Cell } from '../src/core/dictionary/table.ts';
import { relatedLemmas, relatedTo } from '../src/core/dictionary/related.ts';
import { correspondences, CORR } from '../src/core/dictionary/cognates.ts';
import { deckSizes, deckWords, mixThemes, parseDeck } from '../src/core/dictionary/decks.ts';
import type { PackedRu } from '../src/core/dictionary/ru-text.ts';
import { countVowels } from '../src/core/text/normalize.ts';
import { RULE_SIGNS } from '../src/core/search/rule-signs.ts';

const read = <T>(f: string): T => JSON.parse(readFileSync(`public/data/dict/${f}.json`, 'utf8')) as T;
const words = read<PackedWords>('words');
const info = read<{ themes: Array<{ id: string; be: string; ru: string }>; words: InfoMap }>('info');
const engine = new DictEngine(words, read<PackedPatterns>('patterns'), info.words, read<PackedRu>('ru').t);
const lemmas = (list: Hit[]) => list.map((h) => h.lemma);
const one = (lemma: string, pos?: string): Hit => engine.byLemma(lemma).find((h) => h.lemma === lemma && (!pos || h.pos === pos))!;

describe('упаковка словаря', () => {
  const entry = (e: Partial<DictEntry> & Pick<DictEntry, 'id' | 'lemma'>): DictEntry => ({ s: 1, pos: 'noun', ptag: 'NCIINF2', forms: [], flags: '', lines: [], ...e });
  const list: DictEntry[] = [
    entry({
      id: 'g100',
      lemma: 'вада',
      s: 2,
      lines: [5, 9],
      forms: [
        { f: 'вада', t: 'NS', s: 2, src: 'gdb' },
        { f: 'вады', t: 'GS', s: 2, src: 'gdb' },
        { f: 'воды', t: 'NP', s: 1, src: 'dict' },
        { f: 'вод', t: 'GP', s: 1, src: 'gdb' },
        { f: 'водом', t: 'DP', s: 1, src: 'rule' },
      ],
    }),
    entry({ id: 'g70', lemma: 'Менск', ptag: 'NPIINM1', lines: [2], forms: [{ f: 'Менск', t: 'NS', s: 1, src: 'gdb' }, { f: 'Менску', t: 'GS', s: 1, src: 'gdb' }] }),
    entry({ id: 'w31', lemma: 'БелАЗ', s: 0, flags: 'm', forms: [{ f: 'БелАЗ', t: 'NS', s: 0, src: 'model' }] }),
    entry({ id: 'w31r', lemma: 'баба', pos: '?', ptag: '', flags: 'or', forms: [{ f: 'баба', t: '?', s: 0, src: 'dict' }] }),
    entry({ id: 'w31n', lemma: 'інсынуявацца', pos: 'verb', ptag: 'V.BR1', flags: 'm', s: 0, forms: [{ f: 'інсынуявацца', t: '0', s: 0, src: 'model' }] }),
    entry({ id: 'w31nr', lemma: 'баба', pos: '?', ptag: '', flags: 'or', forms: [{ f: 'бабаю', t: '?', s: 0, src: 'dict' }] }),
  ];
  it('после распаковки статьи те же: регистр, ударения, теги, источники, строки', () => {
    const { words: w, patterns } = packDict(list);
    const pats = patterns.pats.split('\n').map(parsePattern);
    const back = unpackRows(w).map((r) => entryOf(r, pats[r.pat]!, w.ptags));
    const norm = (e: DictEntry) => ({ ...e, forms: [...e.forms].sort((a, b) => `${a.f}${a.t}`.localeCompare(`${b.f}${b.t}`)) });
    const byId = (a: DictEntry, b: DictEntry) => a.id.localeCompare(b.id);
    expect(back.map(norm).sort(byId)).toEqual(list.map(norm).sort(byId));
  });
});

describe('поиск по словарю', () => {
  it('по любой форме, с характеристикой формы', () => {
    const [h] = engine.search('вёсках').be;
    expect(h).toMatchObject({ lemma: 'вёска', card: 'w:вёска', via: { f: 'вёсках', s: 1, t: ['LP'] } });
  });
  it('по русскому переводу', () => {
    expect(lemmas(engine.search('аист').ru)).toContain('бусел');
    // «дом», «доля» пишутся одинаково: статья показана один раз, а «хата = дом» остаётся среди переводов
    for (const q of ['дом', 'доля', 'школа', 'шахматы', 'сад']) {
      const r = engine.search(q);
      const ids = [...r.be, ...r.ru].map((h) => h.id);
      expect(new Set(ids).size, q).toBe(ids.length);
      expect(r.be[0]?.lemma, q).toBe(q);
    }
    expect(lemmas(engine.search('дом').ru)).toContain('хата');
    expect(lemmas(engine.search('спички').ru).length + lemmas(engine.search('спичка').ru).length).toBeGreaterThan(0);
  });
  it('без учёта регистра, ударения и вида апострофа', () => {
    for (const q of ["СЯМ'Я", 'сям`я', 'сям’я', 'сямʼя', 'сям’я\u0301']) expect(engine.search(q).be[0]?.lemma, q).toBe('сям’я');
  });
  it('русские буквы вместо беларусских', () => {
    expect(queryKey('Мир')).toBe('мір');
    expect(engine.search('бусел').be[0]?.lemma).toBe('бусел');
    expect(engine.search('шчука').be[0]?.lemma ?? engine.search('шчука').maybe[0]?.lemma).toBeTruthy();
  });
  it('официальное и классическое написание приводит к нужному слову', () => {
    for (const [q, w] of [['план', 'плян'], ['сьнег', 'снег'], ['складанасьць', 'складанасць']] as const) {
      const r = engine.search(q);
      expect([...r.be, ...r.ru, ...r.maybe].map((h) => h.lemma), q).toContain(w);
    }
  });
  it('опечатка: «возможно, вы имели в виду»', () => {
    const r = engine.search('бузел');
    expect(r.be).toEqual([]);
    expect(r.maybe[0]?.lemma).toBe('бусел');
  });
  it('у в начале слова находит ў, и наоборот', () => {
    expect(engine.lookup('ўрок')[0]?.lemma).toBe('урок');
  });
  it('фильтры: часть речи, тема, частотность, раздел курса, список статей', () => {
    const all = (list: Hit[], ok: (h: Hit) => boolean) => list.length > 0 && list.every(ok);
    expect(all(engine.search('ба', { pos: 'verb' }).be, (h) => h.pos === 'verb')).toBe(true);
    expect(all(engine.search('', { theme: 'food' }).be, (h) => !!h.info?.themes?.includes('food'))).toBe(true);
    expect(all(engine.search('', { tier: 1 }).be, (h) => h.info?.tier === 1)).toBe(true);
    expect(all(engine.words({ section: 5 }), (h) => !!h.info?.lesson?.startsWith('5-'))).toBe(true);
    const id = one('бусел').id;
    expect(engine.search('', { ids: [id] }).be.map((h) => h.id)).toEqual([id]);
  });
  it('нажатие на слово: ударение различает за́мак и замо́к, палі́ и па́лі', () => {
    expect(engine.lookup('замак', 1)[0]?.lemma).toBe('замак');
    expect(engine.lookup('замок', 2)[0]?.lemma).toBe('замок');
    expect(engine.lookup('палі', 2)[0]?.lemma).toBe('поле');
    expect(lemmas(engine.lookup('палі', 1))).toContain('пасці');
  });
  it('пустой запрос без фильтров ничего не показывает', () => {
    expect(engine.search('')).toMatchObject({ be: [], ru: [] });
  });
});

describe('опечатка или другое слово', () => {
  const verdict = (typed: string, target: string) => {
    const v = checkAnswer(typed, [target], { allowTypo: true }).verdict;
    return v === 'typo' && isAnotherWord(lemmas(engine.lookup(typed)), target) ? 'wrong' : v;
  };
  it('одна неверная буква — опечатка, если такого слова нет или это форма того же слова', () => {
    expect(verdict('кніжа', 'кніга')).toBe('typo');
    expect(verdict('кнігу', 'кніга')).toBe('typo');
  });
  it('другое настоящее слово опечаткой не считается', () => {
    for (const [typed, target] of [['каса', 'каша'], ['хата', 'тата'], ['голас', 'волас'], ['добра', 'добры']] as const) expect(verdict(typed, target), typed).toBe('wrong');
  });
});

describe('карточки повторений', () => {
  it('у слова курса карточка общая с уроками, у остальных — по номеру статьи', () => {
    expect(one('хата').card).toBe('w:хата');
    expect(one('шчупак').card).toMatch(/^d:g\d+$/);
  });
  it('по карточке находится то же слово', () => {
    for (const h of engine.words()) {
      const id = engine.idOfCard(h.card);
      expect(id, h.lemma).toBeDefined();
      expect(engine.hitById(id!)!.card).toBe(h.card);
    }
  });
  it('статьи, одинаковые на вид, показываются один раз', () => {
    const bok = engine.lookup('бок').filter((h) => h.lemma === 'бок');
    expect(bok).toHaveLength(1);
    expect(bok[0]!.twins).toHaveLength(1);
  });
});

describe('таблица форм', () => {
  const section = (lemma: string, k: string, pos?: string) => tableOf(engine.entry(one(lemma, pos).id)!).sections.find((s) => s.k === k)!;
  const cells = (lemma: string, k: string, row: string, pos?: string) => section(lemma, k, pos).rows.find((r) => r.h === row)!.cells;
  const cut = (c: Cell) => `${c.f.slice(0, c.end)}|${c.f.slice(c.end)}`;
  it('существительное: шесть падежей, окончание и чередование', () => {
    expect(section('вёска', 'cases').rows.map((r) => r.h)).toEqual(['N', 'G', 'D', 'A', 'I', 'L']);
    const [sg] = cells('вёска', 'cases', 'D');
    expect(sg!.map(cut)).toEqual(['вёсц|ы']);
    expect(sg![0]!.f.slice(...sg![0]!.alt!)).toBe('ц');
  });
  it('глагол: лица, ударение переходит с окончания на основу', () => {
    const [p1] = cells('пісаць', 'pres', 'p1');
    const [p2] = cells('пісаць', 'pres', 'p2');
    expect([cut(p1![0]!), p1![0]!.s, cut(p2![0]!), p2![0]!.s]).toEqual(['піш|у', 2, 'піш|аш', 1]);
  });
  it('прилагательное: роды и множественное число', () => {
    expect(section('вялікі', 'cases', 'adj').cols).toEqual(['m', 'n', 'f', 'pl']);
    expect(cells('вялікі', 'cases', 'G', 'adj')[0]!.map(cut)).toEqual(['вялік|ага']);
  });
  it('у каждого слова с переводом таблица строится, а ударение не выходит за пределы слова', () => {
    for (const h of engine.words()) {
      const t = tableOf(engine.entry(h.id)!);
      const all = [...t.sections.flatMap((s) => s.rows.flatMap((r) => r.cells.flat())), ...t.other];
      expect(all.length, h.lemma).toBeGreaterThan(0);
      for (const c of all) expect(c.s >= 0 && c.s <= countVowels(c.f) && c.end >= 0 && c.end <= c.f.length, `${h.lemma}: ${c.f}`).toBe(true);
    }
  });
});

/**
 * Ошибки, которые в готовом словаре уже были и вернуться не должны: таблица слова собиралась из форм чужих слов,
 * двойники получали общий перевод, у имён не было части речи. Правильный ответ всюду — по словарю-источнику.
 */
describe('таблица слова собрана только из его форм', () => {
  const entries = (lemma: string, pos?: string) => engine.byLemma(lemma).flatMap((h) => [h.id, ...(h.twins ?? [])]).map((id) => engine.entry(id)!).filter((e) => e.lemma === lemma && (!pos || e.pos === pos));
  /** Формы с пометой у всех слов с такой начальной формой. */
  const forms = (lemma: string, tag: string, pos?: string) => [...new Set(entries(lemma, pos).flatMap((e) => e.forms.filter((f) => f.t === tag).map((f) => f.f)))].sort();
  it('Родны множнага: гадоў, а не «гадаў»; дамоў, а не «дамаў»', () => {
    for (const [lemma, want] of [['год', 'гадоў'], ['дом', 'дамоў'], ['конь', 'коней'], ['поле', 'палёў'], ['рот', 'ратоў'], ['порт', 'партоў'], ['плот', 'платоў']] as const) expect(forms(lemma, 'GP', 'noun'), lemma).toEqual([want]);
    expect(forms('гульня', 'DP')).toEqual(['гульням']);
  });
  it('Родны адзіночнага: раздзелу, парку, шэрагу', () => {
    for (const [lemma, want] of [['раздзел', 'раздзелу'], ['парк', 'парку'], ['шэраг', 'шэрагу'], ['палон', 'палону']] as const) expect(forms(lemma, 'GS'), lemma).toEqual([want]);
  });
  it('«дзве галавы́», но «гало́вы»: форма при 2, 3, 4 стоит отдельно', () => {
    expect([forms('галава', 'NP'), forms('галава', 'QP')]).toEqual([['галовы'], ['галавы']]);
    expect(forms('чалавек', 'NP')).toEqual(['людзі']);
    const rows = tableOf(entries('галава')[0]!).sections[0]!.rows.map((r) => r.h);
    expect(rows).toEqual(['N', 'G', 'D', 'A', 'I', 'L', 'Q']);
  });
  it('за́мак и замо́к, ва́лка и вало́к не обмениваются формами', () => {
    expect(entries('замак').flatMap((e) => e.forms.map((f) => f.f))).not.toContain('замкоў');
    const valka = entries('валка').flatMap((e) => e.forms.map((f) => f.f));
    expect(['валкай', 'валком', 'валкоў'].map((f) => valka.includes(f))).toEqual([true, false, false]);
  });
  it('слов, собранных из чужих форм, в словаре нет', () => {
    for (const [lemma, pos] of [['адсадка', 'noun'], ['выбег', 'noun'], ['вітальны', 'noun'], ['вораны', 'noun'], ['хітруны', 'noun'], ['замерзці', 'verb'], ['таяць', 'verb'], ['каралёў', 'adj'], ['бекар', 'noun']] as const) {
      expect(entries(lemma, pos).map((e) => e.id), `${lemma} ${pos}`).toEqual([]);
    }
  });
  it('глагол не приклеен к другому: зламацца, абліпнуць, бражджаць', () => {
    expect(forms('зламацца', 'F3S')).toEqual(['зломіцца']);
    expect([forms('абліпнуць', 'F1S'), forms('абліпнуць', 'PMS')]).toEqual([['абліпну'], ['абліп']]);
    expect(forms('бражджаць', 'R3S')).toEqual(['бражджыць']);
    expect(forms('акумуляваць', 'PFS', 'verb')).toEqual(['акумулявала']);
  });
  it('часть речи и род: тымчасовы — прымета, палон и туфаль — мужчынскі род', () => {
    expect(entries('тымчасовы').map((e) => e.pos)).toEqual(['adj']);
    expect(['палон', 'туфаль', 'дактыль'].map((w) => entries(w, 'noun')[0]!.ptag[5])).toEqual(['M', 'M', 'M']);
    expect(entries('Падляшша')[0]!.ptag[5]).toBe('N');
  });
  it('живое и неживое: бачу філёзафа, бачу кампутар', () => {
    expect([forms('філёзаф', 'AS'), forms('кампутар', 'AS')]).toEqual([['філёзафа'], ['кампутар']]);
  });
  it('у двойников свои переводы и свои формы', () => {
    const trus = engine.byLemma('трус').map((h) => [h.info!.ru[0], engine.entry(h.id)!.forms.find((f) => f.t === 'GS')!.f, engine.entry(h.id)!.forms.find((f) => f.t === 'AS')!.f]);
    expect(trus.sort()).toEqual([['землетрясение', 'трусу', 'трус'], ['кролик', 'труса', 'труса']]);
    expect(engine.namesakes(engine.byLemma('трус')[0]!)).toHaveLength(1);
    expect(forms('літар', 'GS')).toEqual(['літра']);
    expect(one('літар').info!.ru).toEqual(['литр']);
  });
  it('имена и фамилии склоняются: Быкаў, Броўка, Лукашанец, Юрый', () => {
    expect([forms('Быкаў', 'MGS'), forms('Быкаў', 'FGS'), forms('Броўка', 'IS'), forms('Лукашанец', 'GS')]).toEqual([['Быкава'], ['Быкавай'], ['Броўкам'], ['Лукашанца']]);
    expect(lemmas(engine.lookup('Юры'))).toContain('Юрый');
  });
  it('тае — Родны слова «тая» и находится под «той»', () => {
    expect(forms('той', 'FGS')).toEqual(['тае', 'той']);
    expect(lemmas(engine.lookup('тае'))).toContain('той');
  });
  it('у прыметы Родны жаночага: новай и новае, но не «нова»', () => {
    for (const lemma of ['новы', 'стары', 'вялікі']) for (const f of forms(lemma, 'FGS', 'adj')) expect(f, lemma).toMatch(/[аоя][йе]$/);
  });
  it('каждое слово с переводом показывается один раз', () => {
    const seen = new Set<string>();
    for (const h of engine.words()) {
      expect(seen.has(h.id), h.id).toBe(false);
      seen.add(h.id);
    }
  });
});

describe('несколько записей одного слова', () => {
  const e = (id: string, ptag: string, forms: string, lines: number[]): DictEntry => ({ id, lemma: 'раздзел', s: 2, pos: 'noun', ptag, flags: '', lines, forms: forms.split(' ').map((x) => ({ f: x.split(':')[1]!, t: x.split(':')[0]!, s: 2, src: 'gdb' })) });
  const act = e('g1', 'NCIINM1', 'NS:раздзел GS:раздзелу', [7]);
  const part = e('g2', 'NCIINM1', 'NS:раздзел GS:раздзелу NP:раздзелы', [5]);
  it('полная таблица встаёт на место короткой, строки словаря объединяются', () => {
    expect(ownTables([act, part]).map((x) => [x.id, x.forms.length, x.lines])).toEqual([['g2', 3, [5, 7]]]);
    expect(ownTables([part, act]).map((x) => x.id)).toEqual(['g2']);
    expect(ownTables([act, { ...act, id: 'g3' }]).map((x) => x.id)).toEqual(['g1']);
  });
  it('форма официальной нормы не помечается как «1918», если она есть у второй записи', () => {
    const old = { ...part, forms: part.forms.map((f) => (f.t === 'GS' ? { ...f, src: 'rule' as const } : f)) };
    const src = (list: DictEntry[]) => ownTables(list)[0]!.forms.find((f) => f.t === 'GS')!.src;
    expect([src([act, old]), src([old])]).toEqual(['gdb', 'rule']);
  });
  it('разные формы, другой род и другой вид остаются отдельно', () => {
    const other = e('g4', 'NCIINM1', 'NS:раздзел GS:раздзела', [9]);
    expect(ownTables([act, other]).map((x) => x.id)).toEqual(['g1', 'g4']);
    expect(ownTables([act, { ...part, ptag: 'NCIINF2' }])).toHaveLength(2);
  });
  it('в готовом словаре: у слова «раздзел» первой стоит таблица с множным лікам', () => {
    const h = one('раздзел');
    const tables = ownTables([h.id, ...(h.twins ?? [])].map((id) => engine.entry(id)!));
    expect(tables[0]!.forms.some((f) => f.t === 'NP' && f.f === 'раздзелы')).toBe(true);
  });
});

describe('связанные слова', () => {
  it('по составу: напісаць — пісаць, ціхі — ціха', () => {
    expect(relatedLemmas('напісаць', 'verb')).toContainEqual({ k: 'base', pos: ['verb'], lemma: 'пісаць' });
    const rel = relatedTo(engine, one('ціхі', 'adj')).flatMap((r) => r.hits.map((h) => h.lemma));
    expect(rel).toContain('ціха');
  });
  it('само слово себе не родственник', () => {
    for (const w of ['пісаць', 'вялікі', 'ціха', 'складанасць']) for (const r of engine.byLemma(w)) expect(relatedTo(engine, r).some((g) => g.hits.some((h) => h.id === r.id))).toBe(false);
  });
});

describe('закономерные соответствия', () => {
  it('каждое соответствие узнаётся', () => {
    const cases: Array<[string, string, string]> = [
      ['ціхі', 'тихий', 'c'],
      ['дзень', 'день', 'dz'],
      ['вада', 'вода', 'a'],
      ['вясна', 'весна', 'ya'],
      ['шыць', 'шить', 'hard'],
      ['шчотка', 'щётка', 'shch'],
      ['воўк', 'волк', 'w'],
      ['варэнне', 'варенье', 'dbl'],
      ['возера', 'озеро', 'v'],
    ];
    for (const [be, ru, k] of cases) expect(correspondences(be, ru), be).toContain(k);
    expect(new Set(cases.map((c) => c[2]))).toEqual(new Set(CORR));
  });
  it('другие по корню слова в колоды не попадают', () => {
    for (const [be, ru] of [['бусел', 'аист'], ['хата', 'дом'], ['час', 'время'], ['дыван', 'ковёр']] as const) expect(correspondences(be, ru), be).toBeNull();
  });
});

describe('колоды «Слоўніка (вучобы)»', () => {
  const sizes = deckSizes(engine, new Set(['w:хата']));
  it('размер колоды совпадает с числом слов в ней, слова не повторяются', () => {
    for (const [id, x] of Object.entries(sizes)) {
      const list = deckWords(engine, id);
      expect(list.length, id).toBe(x.n);
      expect(new Set(list.map((h) => h.card)).size, id).toBe(x.n);
    }
  });
  it('слово-двойник с редким значением в готовые колоды не попадает', () => {
    for (const id of ['tier-1', 'tier-2', 'tier-3', ...info.themes.map((t) => `theme-${t.id}`)]) for (const h of deckWords(engine, id)) expect(h.info!.twin, `${id}: ${h.lemma}`).toBeUndefined();
  });
  it('есть все виды колод: частотность, темы, разделы курса, соответствия', () => {
    for (const id of ['tier-1', 'tier-2', 'tier-3', ...CORR.map((c) => `corr-${c}`), ...info.themes.map((t) => `theme-${t.id}`), 'sec-1', 'sec-13']) expect(sizes[id]?.n, id).toBeGreaterThan(0);
  });
  it('выученное слово учтено во всех своих колодах', () => {
    expect(sizes['tier-1']!.known).toBe(1);
    expect(sizes[`theme-${one('хата').info!.themes![0]}`]!.known).toBe(1);
  });
  it('в частотной колоде темы перемешаны, порядок внутри темы сохранён', () => {
    const list = deckWords(engine, 'tier-1');
    expect(new Set(list.slice(0, 10).map((h) => h.info!.themes![0])).size).toBeGreaterThanOrEqual(9);
    const h = (id: string, theme: string) => ({ id, info: { themes: [theme] } }) as unknown as Hit;
    const mixed = mixThemes([h('a1', 'a'), h('a2', 'a'), h('a3', 'a'), h('a4', 'a'), h('b1', 'b'), h('b2', 'b')]).map((x) => x.id);
    expect(mixed).toEqual(['a1', 'b1', 'a2', 'a3', 'b2', 'a4']);
  });
  it('номера колод разбираются', () => {
    expect(parseDeck('corr-dz')).toEqual({ kind: 'corr', id: 'dz' });
    expect(parseDeck('my')).toBeNull();
    expect(deckWords(engine, 'my')).toEqual([]);
  });
});

describe('переводы и темы', () => {
  const list = Object.entries(info.words);
  it('перевод есть только у статей словаря и написан по-русски', () => {
    expect(list.length).toBeGreaterThan(5000);
    for (const [id, x] of list) {
      expect(engine.entry(id), id).toBeDefined();
      expect(x.ru.length > 0 && x.ru.every((r) => r.trim() === r && r && !/[іўґ’a-z]/i.test(r)), `${id}: ${x.ru.join('/')}`).toBe(true);
    }
  });
  it('ложные друзья из задания переведены верно', () => {
    for (const [be, ru] of [['час', 'время'], ['гадзіна', 'час'], ['дыван', 'ковёр'], ['вясёлка', 'радуга']] as const) expect(one(be).info!.ru, be).toEqual([ru]);
  });
  it('в колоде ложных друзей у каждого слова сказано, с чем его путают', () => {
    const deck = deckWords(engine, 'theme-falsefriends');
    expect(deck.length).toBeGreaterThan(90);
    for (const h of deck) {
      expect(h.info!.trap, h.lemma).toBeDefined();
      const { ru, also, be } = h.info!.trap!;
      // русское слово не может быть верным переводом, если не сказано «значит не только»
      if (!also) expect(h.info!.ru.map((x) => x.toLowerCase()), h.lemma).not.toContain(ru);
      if (be) expect(engine.byLemma(be[0]).some((x) => x.lemma === be[0] && x.s === be[1]), be[0]).toBe(true);
    }
    for (const [, x] of list) if (x.trap) expect(x.themes).toContain('falsefriends');
  });
});

it('у каждой группы справочника есть знак, и слова в знаках — из словаря', () => {
  const groups = new Set((JSON.parse(readFileSync('data/curated/rules.json', 'utf8')) as Array<{ group: string }>).map((r) => r.group));
  expect(Object.keys(RULE_SIGNS).sort()).toEqual([...groups].sort());
  // «[а]» и «Ўў» — звук и буква, «пад-» — приставка, «ня» — частица: остальное — слова
  for (const [g, sign] of Object.entries(RULE_SIGNS))
    for (const w of sign.match(/\p{L}+/gu) ?? []) if (!['PHON', 'GRAPH', 'WF'].includes(g)) expect(engine.search(w, {}, 5).be.map((h) => (h.via?.f ?? h.lemma).toLowerCase()), `${g}: ${w}`).toContain(w.toLowerCase());
});
