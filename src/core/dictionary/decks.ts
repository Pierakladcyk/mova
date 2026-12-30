/** Готовые колоды «Слоўніка (вучобы)»: по частотности, по разделам курса, по темам и по соответствиям с русским. */
import { CORR, correspondences, type Corr } from './cognates.ts';
import { sameOnce, type DictEngine, type Hit } from './engine.ts';

export type DeckKind = 'tier' | 'sec' | 'theme' | 'corr';

/** «tier-1», «sec-12», «theme-food», «corr-dz». */
export function parseDeck(id: string): { kind: DeckKind; id: string } | null {
  const m = /^(tier|sec|theme|corr)-(.+)$/.exec(id);
  return m ? { kind: m[1] as DeckKind, id: m[2]! } : null;
}

const cache = new WeakMap<DictEngine, Map<Corr, Hit[]>>();

/** Слова, которые отличаются от русского перевода только закономерными заменами; сначала — с одной заменой. */
function corrDecks(engine: DictEngine): Map<Corr, Hit[]> {
  const old = cache.get(engine);
  if (old) return old;
  const found: Array<{ h: Hit; c: Corr[] }> = [];
  for (const h of engine.words()) {
    // «замок (на двери)» — пояснение в скобках к слову не относится
    const best = h.info!.ru
      .map((r) => correspondences(h.lemma, r.replace(/ \(.*\)$/, '')))
      .filter((c) => c !== null)
      .sort((a, b) => a.length - b.length)[0];
    if (best?.length) found.push({ h, c: best });
  }
  found.sort((a, b) => a.c.length - b.c.length);
  const out = new Map(CORR.map((k) => [k, found.filter((x) => x.c.includes(k)).map((x) => x.h)]));
  cache.set(engine, out);
  return out;
}

/** У «малады» две статьи (прилагательное и имя), а карточка одна — в колоде это одно слово. */
function uniq(list: Hit[]): Hit[] {
  const seen = new Set<string>();
  return list.filter((h) => !seen.has(h.card) && seen.add(h.card));
}

/**
 * Равномерно перемешать темы, сохранив порядок внутри каждой. Слова одной темы подряд («цётка, дзядзька,
 * пляменнік…») легко перепутать, поэтому новые слова на день берутся из разных тем.
 */
export function mixThemes(list: Hit[]): Hit[] {
  const themes = new Map<string, Hit[]>();
  for (const h of list) {
    const t = h.info?.themes?.[0] ?? '';
    themes.set(t, [...(themes.get(t) ?? []), h]);
  }
  return [...themes.values()]
    .flatMap((words) => words.map((h, i) => ({ h, at: (i + 0.5) / words.length })))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.h);
}

export function deckWords(engine: DictEngine, deck: string): Hit[] {
  const d = parseDeck(deck);
  if (!d) return [];
  if (d.kind === 'tier') return mixThemes(uniq(engine.words({ tier: Number(d.id) })));
  if (d.kind === 'sec') return uniq(engine.words({ section: Number(d.id) }));
  if (d.kind === 'theme') return uniq(engine.words({ theme: d.id }));
  return uniq(corrDecks(engine).get(d.id as Corr) ?? []);
}

export interface DeckSize {
  n: number;
  /** Сколько из них ученик уже знает (карточки из списка known). */
  known: number;
}

/** Размеры всех готовых колод и сколько слов в каждой уже выучено. */
export function deckSizes(engine: DictEngine, known: ReadonlySet<string>): Record<string, DeckSize> {
  const decks = new Map<string, Hit[]>();
  const add = (deck: string, h: Hit) => (decks.get(deck) ?? decks.set(deck, []).get(deck)!).push(h);
  for (const h of engine.translated()) {
    const w = h.info!;
    add(`tier-${w.tier}`, h);
    if (w.lesson) add(`sec-${w.lesson.split('-')[0]}`, h);
    for (const t of w.themes ?? []) add(`theme-${t}`, h);
  }
  for (const [k, list] of corrDecks(engine)) decks.set(`corr-${k}`, list);
  // слово считается в каждой колоде один раз — так же, как оно в ней показывается (deckWords)
  return Object.fromEntries([...decks].filter(([, list]) => list.length).map(([k, list]) => {
    const words = uniq(sameOnce(list));
    return [k, { n: words.length, known: words.filter((h) => known.has(h.card)).length }];
  }));
}
