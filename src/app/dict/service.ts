/** Работа со словарём: загрузка файлов и ответы на запросы. Выполняется в отдельном потоке (worker.ts). */
import { deckSizes, deckWords, type DeckSize } from '../../core/dictionary/decks.ts';
import { DictEngine, type Filter, type Hit, type InfoMap, type SearchResult } from '../../core/dictionary/engine.ts';
import type { PackedPatterns, PackedWords } from '../../core/dictionary/pack.ts';
import { relatedTo, type Related } from '../../core/dictionary/related.ts';
import type { PackedRu } from '../../core/dictionary/ru-text.ts';
import { ownTables, tableOf, type WordTable } from '../../core/dictionary/table.ts';
import type { Bt } from '../../core/course/types.ts';

export interface ThemeInfo {
  id: string;
  be: string;
  ru: string;
  /** Сколько слов с переводом. */
  n: number;
}
export interface DictStats {
  articles: number;
  translated: number;
  themes: ThemeInfo[];
}
export interface Example {
  be: Bt;
  ru: string;
}
export interface Variant {
  hit: Hit;
  table: WordTable;
  lines: number[];
}
export interface CardData {
  /** Статья и её «двойники» — то же слово с другими формами. */
  variants: Variant[];
  related: Related[];
  /** Другие слова, которые пишутся так же. */
  namesakes: Hit[];
  /** Слова с таким же переводом. */
  same: Hit[];
  opposite: Hit[];
  examples: Example[];
}
/** Что показать по нажатию на слово: статьи словаря или термин учебника 1918 г., которого в словаре нет. */
export interface Tip {
  hits: Hit[];
  term?: { ru: string; par: string };
}
interface InfoFile {
  words: InfoMap;
  themes: Array<{ id: string; be: string; ru: string }>;
  /** Пары слов с противоположным значением и семьи однокоренных слов — подобраны вручную. */
  ant?: Array<[string, string]>;
  fam?: string[][];
  /** Термины учебника, которых нет в словаре: форма, перевод, параграфы. */
  terms?: Array<[string, string, string]>;
}
interface ExamplesFile {
  /** Предложения: текст, индексы ударных гласных, перевод. */
  s: Array<[string, number[], string]>;
  w: Record<string, number[]>;
}

let base = '';
let engineP: Promise<DictEngine> | null = null;
let info: InfoFile = { words: {}, themes: [] };
const antonyms = new Map<string, string[]>();
const families = new Map<string, string[]>();
let examplesP: Promise<ExamplesFile> | null = null;

const json = async <T>(name: string): Promise<T> => {
  const r = await fetch(`${base}${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return (await r.json()) as T;
};

function engine(): Promise<DictEngine> {
  engineP ??= (async () => {
    const [words, patterns, i, ru] = await Promise.all([
      json<PackedWords>('words.json'),
      json<PackedPatterns>('patterns.json'),
      json<InfoFile>('info.json'),
      // без большого списка переводов словарь тоже работает: формы, уроки и темы на месте
      json<PackedRu>('ru.json').catch(() => null),
    ]);
    info = i;
    antonyms.clear();
    families.clear();
    for (const [a, b] of i.ant ?? []) {
      antonyms.set(a, [...(antonyms.get(a) ?? []), b]);
      antonyms.set(b, [...(antonyms.get(b) ?? []), a]);
    }
    for (const f of i.fam ?? []) for (const id of f) families.set(id, [...new Set([...(families.get(id) ?? []), ...f.filter((x) => x !== id)])]);
    return new DictEngine(words, patterns, i.words, ru?.t);
  })();
  engineP.catch(() => (engineP = null));
  return engineP;
}

export const api = {
  async init(url: string): Promise<DictStats> {
    base = url;
    const e = await engine();
    const n = new Map<string, number>();
    const all = e.words();
    for (const h of all) {
      const w = h.info!;
      for (const t of w.themes ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    }
    return { articles: e.total, translated: e.withRu, themes: info.themes.map((t) => ({ ...t, n: n.get(t.id) ?? 0 })).filter((t) => t.n) };
  },
  async search(query: string, filter?: Filter, limit?: number): Promise<SearchResult> {
    return (await engine()).search(query, filter, limit);
  },
  async lookup(form: string, stress?: number, limit?: number): Promise<Hit[]> {
    return (await engine()).lookup(form, stress, limit);
  },
  async tip(form: string, stress?: number): Promise<Tip> {
    const e = await engine();
    const one = (w: string): Tip | null => {
      const hits = e.lookup(w, stress, 8);
      if (hits.length) return { hits };
      const t = info.terms?.find(([x]) => x === w.toLowerCase());
      return t ? { hits: [], term: { ru: t[1], par: t[2] } } : null;
    };
    // «стра-ха» — слово, разбитое на слоги: в словаре оно слитно
    return one(form) ?? (form.includes('-') ? one(form.split('-').join('')) : null) ?? { hits: [] };
  },
  async hits(ids: string[]): Promise<Hit[]> {
    const e = await engine();
    return ids.map((id) => e.hitById(id)).filter((h) => h !== undefined);
  },
  /** Статьи по карточкам повторений: «w:хата», «d:g123». Неизвестные пропускаются. */
  async idsOf(cards: string[]): Promise<string[]> {
    const e = await engine();
    return cards.map((c) => e.idOfCard(c)).filter((id) => id !== undefined);
  },
  /** Слова с переводом по теме, частоте или разделу курса. */
  async words(filter?: Filter): Promise<Hit[]> {
    return (await engine()).words(filter);
  },
  /** Готовая колода: «tier-1», «sec-3», «theme-food», «corr-dz». */
  async deck(id: string): Promise<Hit[]> {
    return deckWords(await engine(), id);
  },
  async deckSizes(known: string[]): Promise<Record<string, DeckSize>> {
    return deckSizes(await engine(), new Set(known));
  },
  /** Другие слова с тем же русским переводом: в карточке «напишите по-беларусски» их нельзя засчитать ошибкой. */
  async same(id: string): Promise<Hit[]> {
    const e = await engine();
    const h = e.hitById(id);
    return h?.ru ? e.sameRu(h, 60) : [];
  },
  /** Другое верное слово к заданию «Напишите по-беларусски»: «зярцала» вместо «люстэрка». */
  async alsoMeans(typed: string, ru: string): Promise<Hit | undefined> {
    return (await engine()).alsoMeans(typed, ru);
  },
  async card(id: string): Promise<CardData | null> {
    const e = await engine();
    const h = e.hitById(id);
    if (!h) return null;
    const all = [h.id, ...(h.twins ?? [])];
    // отметки «избранное» и «мои слова» хранятся под номером первой записи, даже если показана таблица другой
    const variants = ownTables(all.map((x) => e.entry(x)!)).map((entry, i) => ({ hit: { ...h, id: i ? entry.id : h.id, ptag: entry.ptag, flags: entry.flags }, table: tableOf(entry), lines: entry.lines }));
    examplesP ??= json<ExamplesFile>('examples.json').catch(() => ({ s: [], w: {} }));
    const ex = await examplesP;
    const ids = [...new Set(all.flatMap((x) => ex.w[x] ?? []))];
    const opposite = [...new Set(all.flatMap((x) => antonyms.get(x) ?? []))].map((x) => e.hitById(x)!).filter(Boolean);
    return {
      variants,
      related: relatedTo(e, h, [...new Set(all.flatMap((x) => families.get(x) ?? []))]),
      namesakes: e.namesakes(h),
      same: h.ru ? e.sameRu(h) : [],
      opposite,
      examples: ids.map((i) => ex.s[i]!).map(([t, s, ru]) => ({ be: { t, s }, ru })),
    };
  },
};
export type Api = typeof api;
