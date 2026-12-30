/**
 * Дополнения к карточкам слов: примеры из уроков и текстов, семьи однокоренных слов, пары-антонимы.
 * Примеры — только готовые проверенные предложения курса; семьи и антонимы — из data/curated/dict-*.txt.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ROOT } from './paths.ts';
import { countVowels, stressFromPlus, stripStress } from '../core/text/normalize.ts';
import type { DictEngine, Hit } from '../core/dictionary/engine.ts';
import type { Bt, PracticeData, SectionData, TextsData, WordGloss } from '../core/course/types.ts';

export interface Extra {
  fam: string[][];
  ant: Array<[string, string]>;
  examples: { s: Array<[string, number[], string]>; w: Record<string, number[]> };
  errors: string[];
  notes: string[];
}
const TOKEN = /[\p{Script=Cyrillic}’]+/gu;
/** Сколько примеров показывать у слова. */
const MAX_EXAMPLES = 4;

const read = <T>(path: string) => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8')) as T;
const lines = (path: string) => readFileSync(resolve(P.curated, path), 'utf8').split(/\r?\n/).map((l, n) => [n + 1, l.trim()] as const).filter(([, l]) => l && !l.startsWith('#'));

interface Sentence {
  be: Bt;
  ru: string;
  glosses?: WordGloss[];
}

/** Все предложения курса с переводом: задания на формы и вставки, примеры к правилам, тексты для чтения. */
export function sentencesForReview(): Sentence[] {
  const out = new Map<string, Sentence>();
  const add = (be: Bt, ru: string | undefined, glosses?: WordGloss[]) => {
    // f — в предложении есть вставка не нашей нормы (классическое написание, 1918 г.)
    if (!ru || be.f || !/[.!?…]$/.test(be.t.trim()) || !/^\p{Lu}/u.test(be.t.trim()) || (be.t.match(TOKEN) ?? []).length < 2) return;
    const old = out.get(be.t);
    if (!old || (glosses && !old.glosses)) out.set(be.t, { be, ru, ...(glosses ? { glosses } : {}) });
  };
  for (const t of read<TextsData>('public/data/texts.json').texts) for (const l of t.lines) add(l.v, l.ru, l.words);
  for (let n = 1; n <= 22; n++) {
    const s = read<SectionData>(`public/data/course/s${String(n).padStart(2, '0')}.json`);
    for (const f of s.forms) if (f.ctx) add(f.ctx, f.ru);
    for (const g of s.gaps) if (g.kind === 'sentence') add(g.text, g.ru);
  }
  const p = read<PracticeData>('public/data/practice.json');
  for (const c of p.commas) add(c.text, c.ru);
  for (const r of Object.values(p.rules)) for (const e of r.ex) add(e.v, typeof e.ru === 'string' ? e.ru : undefined);
  return [...out.values()];
}

/**
 * Слова-двойники («трус» — кролик и землетрясение): в курсе и в списках речь об обычном значении — это слово курса,
 * а если такого нет, то самое нужное (меньший номер частоты). undefined — выбрать нельзя.
 */
export function plainest(hits: Hit[]): Hit | undefined {
  if (hits.length < 2) return hits[0];
  const [first] = hits;
  if (hits.some((h) => h.lemma !== first!.lemma || h.pos !== first!.pos)) return undefined;
  const taught = hits.filter((h) => h.info?.word);
  if (taught.length) return taught.length === 1 ? taught[0] : undefined;
  const tier = Math.min(...hits.map((h) => h.info?.tier ?? 9));
  const best = hits.filter((h) => (h.info?.tier ?? 9) === tier);
  return best.length === 1 ? best[0] : undefined;
}

export function buildExtra(engine: DictEngine): Extra {
  const errors: string[] = [];
  const notes: string[] = [];
  /** Слова списков, у которых в словаре несколько статей: что выбрано. */
  const choice = new Set<string>();

  /** Слово списка → статья-представитель. */
  const find = (at: string, raw: string): string | undefined => {
    const m = /^([\p{Script=Cyrillic}’+-]+)(?::([a-z]+))?$/u.exec(raw.trim().replace(/'/g, '’'));
    if (!m) {
      errors.push(`${at}: не понял «${raw}» (латинская буква?)`);
      return undefined;
    }
    const lemma = stripStress(m[1]!);
    const stress = stressFromPlus(m[1]!)[0] ?? 0;
    // «стары» — и прилагательное, и существительное: берём слово с переводом, потом прилагательное, глагол, наречие
    const order = ['adj', 'verb', 'adv', 'num', 'noun'];
    const rank = (h: Hit) => (h.info ? 0 : 100) + (h.info?.tier ?? 0) + (order.includes(h.pos) ? order.indexOf(h.pos) / 10 : 1);
    const hits = engine
      .byLemma(lemma)
      .filter((h) => h.lemma === lemma && (!m[2] || h.pos === m[2]) && (!stress || !h.s || h.s === stress) && !/[uobn]/.test(h.flags))
      .sort((a, b) => rank(a) - rank(b));
    if (!hits.length) {
      errors.push(`${at}: ${raw} — нет в словаре`);
      return undefined;
    }
    const twins = hits.filter((h) => h.info && h.pos === hits[0]!.pos && h.s === hits[0]!.s);
    if (twins.length > 1) {
      const h = plainest(twins);
      if (!h) notes.push(`${at}: ${raw} — непонятно, какое из слов: ${twins.map((x) => `${x.id} «${x.info!.ru.join('/')}»`).join(', ')}`);
      return (h ?? twins[0]!).id;
    }
    const kinds = new Set(hits.filter((h) => !!h.info === !!hits[0]!.info).map((h) => `${h.pos}${h.s}`));
    if (kinds.size > 1) choice.add(`${lemma} → ${hits[0]!.pos} «${hits[0]!.info?.ru.join('/') ?? ''}» (ещё: ${hits.slice(1).map((h) => `${h.pos} ${h.s} «${h.info?.ru.join('/') ?? ''}»`).join(', ')})`);
    return hits[0]!.id;
  };

  const fam: string[][] = [];
  for (const [n, l] of lines('dict-families.txt')) {
    const ids = [...new Set(l.split(/\s+/).map((w) => find(`dict-families.txt:${n}`, w)).filter((x) => x !== undefined))];
    if (ids.length > 1) fam.push(ids);
  }
  for (const f of read<PracticeData>('public/data/practice.json').families) {
    const ids = [...new Set(f.map((w) => engine.lookup(w.t, w.s.length ? countVowels(w.t.slice(0, w.s[0]! + 1)) : 0, 1)[0]?.id).filter((x) => x !== undefined))];
    if (ids.length > 1) fam.push(ids);
  }

  const ant: Array<[string, string]> = [];
  const seen = new Set<string>();
  const pair = (at: string, a: string, b: string) => {
    const x = find(at, a);
    const y = find(at, b);
    if (!x || !y || seen.has(`${x}|${y}`) || seen.has(`${y}|${x}`)) return;
    seen.add(`${x}|${y}`);
    ant.push([x, y]);
  };
  for (const [n, l] of lines('dict-antonyms.txt')) for (const p of l.split(';')) {
    const [a, b] = p.split('–');
    if (a && b) pair(`dict-antonyms.txt:${n}`, a, b);
    else errors.push(`dict-antonyms.txt:${n}: не понял «${p}»`);
  }

  if (process.argv.includes('--choice')) notes.push(`выбор статьи в списках (${choice.size}): ${[...choice].join('\n      ')}`);

  // --- примеры ---
  const picksFile = resolve(P.curated, 'dict-examples.json');
  /** Для омографов: «форма|ударение» → статья, а «предложение ⇒ форма» — исключение для одного предложения. */
  const picks = (existsSync(picksFile) ? JSON.parse(readFileSync(picksFile, 'utf8')) : {}) as Record<string, string>;
  const usedPicks = new Set<string>();
  const all = sentencesForReview();
  const where = new Map<string, number[]>();
  const unclear = new Map<string, { n: number; hits: Hit[]; at: string }>();
  const doubt = new Set<string>();
  all.forEach((s, i) => {
    for (const m of s.be.t.matchAll(TOKEN)) {
      const from = m.index ?? 0;
      const form = m[0];
      const at = s.be.s.find((k) => k >= from && k < from + form.length);
      const stress = at === undefined ? (countVowels(form) === 1 ? 1 : 0) : countVowels(form.slice(0, at - from + 1));
      const gloss = s.glosses?.find((g) => g.at[0] === from);
      let hits = engine.lookup(form, stress, 12).filter((h) => h.info);
      if (gloss) {
        const exact = hits.filter((h) => h.lemma.toLowerCase() === gloss.l.t.toLowerCase() && (h.pos === gloss.pos || !gloss.pos));
        const near = hits.filter((h) => h.lemma.toLowerCase() === gloss.l.t.toLowerCase());
        hits = exact.length ? exact : near.length ? near : hits;
      }
      if (hits.length > 1) {
        const key = `${form.toLowerCase()}|${stress}`;
        const special = `${s.be.t} ⇒ ${form}`;
        const pick = picks[special] ?? picks[key];
        if (pick) {
          usedPicks.add(picks[special] ? special : key);
          const chosen = pick === '-' ? undefined : hits.find((h) => `${h.lemma}:${h.pos}` === pick || h.id === pick);
          if (pick !== '-' && !chosen) errors.push(`dict-examples.json: «${key}» → ${pick}: такого варианта нет (${hits.map((h) => `${h.lemma}:${h.pos}`).join(', ')})`);
          hits = chosen ? [chosen] : [];
        } else if (plainest(hits)) {
          hits = [plainest(hits)!];
        } else {
          const u = unclear.get(key) ?? { n: 0, hits, at: s.be.t };
          u.n++;
          unclear.set(key, u);
          continue;
        }
      }
      const h = hits[0];
      if (!h) continue;
      // «дамоў» — форма слова «дом», но есть и наречие «дамоў» без перевода: проверить, что пример про то слово
      if (h.lemma.toLowerCase() !== form.toLowerCase() && !gloss) {
        const other = engine.lookup(form, stress, 12).find((x) => !x.info && x.lemma.toLowerCase() === form.toLowerCase() && !/[uobn]/.test(x.flags));
        if (other) doubt.add(`${form}|${stress} → ${h.lemma}:${h.pos}, а есть ${other.lemma}:${other.pos} — ${s.be.t}`);
      }
      const list = where.get(h.id) ?? where.set(h.id, []).get(h.id)!;
      if (!list.includes(i)) list.push(i);
    }
  });
  for (const k of Object.keys(picks)) if (!usedPicks.has(k)) notes.push(`dict-examples.json: «${k}» не понадобилось`);
  if (unclear.size) notes.push(`слова в примерах, где непонятно, какая статья (${unclear.size}): ${[...unclear].sort((a, b) => b[1].n - a[1].n).map(([k, u]) => `${k}×${u.n} [${u.hits.map((h) => `${h.lemma}:${h.pos}`).join(' / ')}] ${u.at}`).join('\n      ')}`);

  if (process.argv.includes('--choice') && doubt.size) notes.push(`проверить (${doubt.size}): ${[...doubt].join('\n      ')}`);
  const size = (i: number) => (all[i]!.be.t.match(TOKEN) ?? []).length;
  const kept = new Map<number, number>();
  const s: Extra['examples']['s'] = [];
  const w: Extra['examples']['w'] = {};
  for (const [id, list] of where) {
    // понятнее всего предложения из 4–8 слов
    const best = [...list].sort((a, b) => Math.abs(size(a) - 5) - Math.abs(size(b) - 5) || a - b).slice(0, MAX_EXAMPLES);
    w[id] = best.map((i) => {
      let n = kept.get(i);
      if (n === undefined) {
        n = s.length;
        kept.set(i, n);
        s.push([all[i]!.be.t, all[i]!.be.s, all[i]!.ru]);
      }
      return n;
    });
  }
  return { fam, ant, examples: { s, w }, errors, notes };
}
