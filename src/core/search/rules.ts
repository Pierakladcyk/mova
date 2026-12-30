/**
 * Поиск по справочнику: название правила, термин из объяснения или пример, на беларусском и русском.
 * Без учёта ударений, регистра и вида апострофа; слово запроса — начало любого слова правила.
 */
import { searchKey } from '../text/normalize.ts';

export interface RuleDoc {
  id: string;
  /** Параграфы учебника — ищутся по «§ 94» или «94». */
  pars: string[];
  /** Названия на обоих языках. */
  titles: string[];
  examples: string[];
  /** Объяснения на обоих языках. */
  texts: string[];
}
export interface RuleHit {
  id: string;
  score: number;
}

const words = (s: string) => searchKey(s).match(/[\p{L}\p{N}’-]+/gu) ?? [];

interface Entry {
  id: string;
  pars: Set<string>;
  title: string[];
  example: string[];
  text: string[];
}
export function ruleIndex(docs: RuleDoc[]): Entry[] {
  return docs.map((d) => ({
    id: d.id.toLowerCase(),
    pars: new Set(d.pars),
    title: d.titles.flatMap(words),
    example: d.examples.flatMap(words),
    text: d.texts.flatMap(words),
  }));
}

const WEIGHT = { id: 20, par: 12, title: 8, example: 4, text: 1 } as const;

/** Все слова запроса должны найтись; выше — совпадения в названии, потом в примерах, потом в тексте. */
export function searchRules(query: string, index: Entry[], docs: RuleDoc[]): RuleHit[] {
  const q = words(query.replace(/§/g, ' '));
  if (!q.length) return [];
  const hits: RuleHit[] = [];
  index.forEach((e, i) => {
    let score = 0;
    for (const t of q) {
      const has = (list: string[]) => (list.includes(t) ? 1.5 : list.some((w) => w.startsWith(t)) ? 1 : 0);
      const best = Math.max(e.id === t || e.id.startsWith(`${t}-`) ? WEIGHT.id : 0, e.pars.has(t) ? WEIGHT.par : 0, has(e.title) * WEIGHT.title, has(e.example) * WEIGHT.example, has(e.text) * WEIGHT.text);
      if (!best) return;
      score += best;
    }
    hits.push({ id: docs[i]!.id, score });
  });
  return hits.sort((a, b) => b.score - a.score);
}
