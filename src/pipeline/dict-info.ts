/**
 * Переводы и темы для раздела «Словарь»: data/curated/dict/*.txt + слова курса → public/data/dict/info.json.
 *
 * Файл списка:
 *   @ nature | Прырода | Природа          — тема (id, название по-беларусски и по-русски)
 *   1: лес; рака=река; замо+к=замок (на двери)   — слова темы: 1 самые нужные, 2 нужные, 3 реже
 *   «=» можно не писать, если по-русски слово пишется так же или перевод уже дан в другой теме. Несколько переводов — через «/».
 *   «@ -» — дальше только переводы, без темы.
 *   Уточнения, если в словаре несколько одинаковых статей: ударение «+» после гласной, части речи «:verb» или «:adv,part»
 *   (перевод получат обе статьи), статья «#g1016914».
 *   Слова-двойники с разным значением: «трус#g1184187=землетрясение» — у этой статьи свой перевод, и общий «трус=кролик»
 *   к ней уже не относится. «слово#g123=-» — значение статьи не установлено, перевода нет.
 * Слова, которых нет в словаре, — ошибка сборки: придуманных слов здесь быть не может.
 * Переводы сделаны при разработке приложения, статус ai_verified; темы и частота — «подбор не из источника».
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ROOT } from './paths.ts';
import { countVowels, stressFromPlus, stripStress } from '../core/text/normalize.ts';
import type { DictEngine, InfoMap, WordInfo } from '../core/dictionary/engine.ts';
import type { DictEntry } from '../core/dictionary/pack.ts';
import type { CourseWord } from '../core/course/types.ts';

export interface ThemeInfo {
  id: string;
  be: string;
  ru: string;
}
interface Item {
  at: string;
  theme: string;
  tier: 1 | 2 | 3;
  lemma: string;
  stress: number;
  pos?: string;
  id?: string;
  ru: string[];
  /** Перевода нет: слово пишется одинаково или переведено в другом месте. */
  bare: boolean;
  /** «=-»: значение двойника не установлено — перевод не показываем. */
  none?: true;
}

export function parseList(name: string, text: string): { themes: ThemeInfo[]; items: Item[]; errors: string[] } {
  const themes: ThemeInfo[] = [];
  const items: Item[] = [];
  const errors: string[] = [];
  let theme = '';
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    const at = `${name}:${n + 1}`;
    if (!line || line.startsWith('#')) return;
    if (/^@\s*-$/.test(line)) {
      theme = '-';
      return;
    }
    if (line.startsWith('@')) {
      const [id, be, ru] = line.slice(1).split('|').map((x) => x.trim());
      if (!id || !be || !ru) errors.push(`${at}: тема должна быть «@ id | па-беларуску | по-русски»`);
      else {
        theme = id;
        if (!themes.some((t) => t.id === id)) themes.push({ id, be, ru });
      }
      return;
    }
    const m = /^([123]):\s*(.+)$/.exec(line);
    if (!m || !theme) {
      errors.push(`${at}: не понял строку «${line.slice(0, 40)}»`);
      return;
    }
    for (const part of m[2]!.split(';').map((x) => x.trim()).filter(Boolean)) {
      const eq = part.indexOf('=');
      const left = (eq < 0 ? part : part.slice(0, eq)).trim();
      const lm = /^([\p{L}’+\- ]+?)(?::([a-z,]+))?(?:#([gw]\d+r?))?$/u.exec(left.replace(/'/g, '’'));
      if (!lm) {
        errors.push(`${at}: не понял слово «${part}»`);
        continue;
      }
      const lemma = stripStress(lm[1]!);
      if (eq >= 0 && part.slice(eq + 1).trim() === '-') {
        if (!lm[3]) errors.push(`${at}: «${part}» — без перевода можно оставить только статью с номером`);
        items.push({ at, theme, tier: Number(m[1]) as 1 | 2 | 3, lemma, stress: 0, ...(lm[3] ? { id: lm[3] } : {}), ru: [], bare: false, none: true });
        continue;
      }
      const ru = eq < 0 ? [lemma] : part.slice(eq + 1).split('/').map((x) => x.trim()).filter(Boolean);
      if (!ru.length || (eq >= 0 && ru.some((r) => /[іўґ’]/i.test(r)))) errors.push(`${at}: перевод «${part}» не по-русски`);
      items.push({ at, theme, tier: Number(m[1]) as 1 | 2 | 3, lemma, stress: stressFromPlus(lm[1]!)[0] ?? (countVowels(lemma) === 1 ? 1 : 0), ...(lm[2] ? { pos: lm[2] } : {}), ...(lm[3] ? { id: lm[3] } : {}), ru, bare: eq < 0 });
    }
  });
  return { themes, items, errors };
}

/** Часть речи, которую подсказывает русский перевод: «-ть» — глагол, «-ый» — прилагательное. */
function posGuess(ru: string): string[] {
  const w = ru.replace(/\s*\(.*?\)/g, '').trim();
  if (/(ть|ться|ти|тись|чь|чься)$/.test(w) && !/(ость|есть|сть|ечь|очь|ять|ать|кать|дь)$/.test(w)) return ['verb'];
  if (/(ать|ять|еть|ить|уть|ыть|оть|ться|тись|сти|зти|ечь|очь)$/.test(w)) return ['verb', 'noun'];
  if (/(ый|ий|ой|ийся|ущий|ащий)$/.test(w)) return ['adj', 'participle', 'noun', 'pron', 'num'];
  return [];
}
const ADJ_LIKE = new Set(['adj', 'participle']);
/** Служебные слова, наречия и числительные: «яшчэ» в словаре и прыслоўе, и часціца — перевод у них один. */
const SMALL = new Set(['adv', 'part', 'conj', 'prep', 'num', 'pron', 'intj', 'other']);

/** Статья под сомнением. Одна лишь неподписанная форма («руска» в строке «рускі») сомнений в самом слове не вызывает. */
const doubtful = (e: DictEntry): boolean => /[rn]/.test(e.flags) && e.flags !== 'rx';

/**
 * Статьи словаря для слова списка. Пустой список и причина — если слова нет или непонятно, какая статья нужна.
 * `own` — статьи, у которых в списках свой перевод (с номером «#g…»): общий перевод к ним не относится.
 */
export function resolveItem(it: { lemma: string; stress: number; pos?: string; id?: string; ru: string[] }, byLemma: Map<string, DictEntry[]>, own: ReadonlySet<string> = new Set()): { hits: DictEntry[]; why?: string } {
  const same = (byLemma.get(it.lemma.toLowerCase()) ?? []).filter((e) => e.lemma.toLowerCase() === it.lemma.toLowerCase());
  if (!same.length) return { hits: [], why: 'нет в словаре' };
  if (it.id) {
    const e = same.find((x) => x.id === it.id);
    return e ? { hits: [e] } : { hits: [], why: `нет статьи ${it.id}: есть ${same.map((x) => x.id).join(', ')}` };
  }
  const all = same.filter((e) => !own.has(e.id));
  if (!all.length) return { hits: [], why: `у всех статей свои переводы, укажите номер: ${same.map((x) => `#${x.id}`).join(', ')}` };
  let c = all;
  const want = it.pos?.split(',');
  if (want) c = c.filter((e) => want.includes(e.pos));
  if (it.stress) {
    const known = c.filter((e) => e.s === it.stress);
    c = known.length ? known : c.filter((e) => !e.s);
  }
  // «Ян» и «ян», «роза» и «Роза»: регистр — как написано в списке
  const sameCase = c.filter((e) => e.lemma === it.lemma);
  if (sameCase.length) c = sameCase;
  if (c.length > 1 && !want) {
    const guess = posGuess(it.ru[0] ?? '');
    // «памяць» — и память, и помять; «лапаць» — и лапоть, и лапать: по окончанию «-ть» не отличить
    if (guess[0] === 'verb' && guess.length > 1 && c.some((e) => e.pos === 'verb') && c.some((e) => e.pos === 'noun' || e.pos === 'num')) return { hits: [], why: `и глагол, и имя: ${c.map((e) => `${e.id} ${e.pos}`).join('; ')}` };
    for (const p of guess) {
      const q = c.filter((e) => e.pos === p || (ADJ_LIKE.has(p) && ADJ_LIKE.has(e.pos)));
      if (q.length) {
        c = q;
        break;
      }
    }
  }
  // запись без части речи нужна, только если другой нет
  const known = c.filter((e) => e.pos !== '?');
  if (known.length) c = known;
  const clean = c.filter((e) => !doubtful(e));
  if (clean.length) c = clean;
  if (!c.length) return { hits: [], why: 'нет статьи с таким ударением или частью речи' };
  // «хворы=больной» — и прилагательное, и человек; «трэці=третий» — и прилагательное, и числительное: перевод общий
  if (!want && c.some((e) => ADJ_LIKE.has(e.pos)) && /(ый|ий|ой|ая|ое)$/.test((it.ru[0] ?? '').replace(/\s*\(.*?\)/g, ''))) {
    const s = c[0]!.s;
    const wide = all.filter((e) => e.s === s && !doubtful(e) && (ADJ_LIKE.has(e.pos) || e.pos === 'num' || e.pos === 'pron' || (e.pos === 'noun' && /5$/.test(e.ptag))));
    if (wide.length && c.every((e) => e.s === s)) return { hits: wide };
  }
  // при нескольких частях речи в списке («ці» — злуч и часціца) перевод общий; ударение должно быть одно
  const kinds = new Set(c.map((e) => (want ? '' : ADJ_LIKE.has(e.pos) ? 'adj' : SMALL.has(e.pos) ? 'small' : e.pos) + e.s));
  if (kinds.size > 1) return { hits: [], why: `несколько статей: ${c.map((e) => `${e.id} ${e.pos} ударение ${e.s}`).join('; ')}` };
  return { hits: c };
}

/** Объединить переводы: «замок» и «замок (на двери)» — одно и то же, остаётся вариант с пояснением. */
export function joinRu(a: string[], b: string[]): string[] {
  const all = [...new Set([...a, ...b])];
  return all.filter((x) => !all.some((y) => y !== x && y.startsWith(`${x} (`)));
}

/** Ложные друзья: data/curated/dict-traps.txt → подсказка в карточке и колода «Ілжывыя сябры». */
export function parseTraps(text: string): { list: Array<{ at: string; lemma: string; stress: number; pos?: string; id?: string; ru: string; also: boolean; be?: string }>; errors: string[] } {
  const list: ReturnType<typeof parseTraps>['list'] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const at = `dict-traps.txt:${n + 1}`;
    const m = /^([\p{L}’+]+)(?::([a-z,]+))?(?:#([gw]\d+))?\s*=\s*(\+ )?([^:]+?)(?:\s*:\s*([\p{L}’+]+))?$/u.exec(line);
    if (!m) {
      errors.push(`${at}: не понял строку «${line}»`);
      return;
    }
    if (/[іўґ’]/i.test(m[5]!)) errors.push(`${at}: «${m[5]}» — не русское слово`);
    list.push({
      at,
      lemma: stripStress(m[1]!),
      stress: stressFromPlus(m[1]!)[0] ?? 0,
      ...(m[2] ? { pos: m[2] } : {}),
      ...(m[3] ? { id: m[3] } : {}),
      ru: m[5]!,
      also: !!m[4],
      ...(m[6] ? { be: m[6] } : {}),
    });
  });
  return { list, errors };
}
const TRAPS = 'falsefriends';

export interface InfoFile {
  v: 1;
  themes: ThemeInfo[];
  words: InfoMap;
}

export function buildInfo(engine: DictEngine, entries: DictEntry[]): { file: InfoFile; errors: string[]; notes: string[] } {
  const errors: string[] = [];
  const notes: string[] = [];
  const byLemma = new Map<string, DictEntry[]>();
  for (const e of entries) {
    const k = e.lemma.toLowerCase();
    const list = byLemma.get(k);
    if (list) list.push(e);
    else byLemma.set(k, [e]);
  }
  const words: InfoMap = {};
  const themes: ThemeInfo[] = [];
  const from = new Map<string, string>();

  const same = new Set<string>();
  const lists: Item[] = [];
  const dir = resolve(P.curated, 'dict');
  // слова, которые по-русски пишутся так же: список просмотрен человеком, иначе «выбар» без перевода сойдёт за русское слово
  const okSame = new Set(JSON.parse(readFileSync(resolve(dir, 'same.json'), 'utf8')) as string[]);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
    const r = parseList(f, readFileSync(resolve(dir, f), 'utf8'));
    errors.push(...r.errors);
    for (const t of r.themes) if (!themes.some((x) => x.id === t.id)) themes.push(t);
    lists.push(...r.items);
  }
  const own = new Set(lists.filter((x) => x.id && !x.bare).map((x) => x.id!));
  // сначала слова с переводом: «сонца» без перевода в теме «Погода» — то же «сонца=солнце» из «Природы»
  {
    for (const it of [...lists.filter((x) => !x.bare), ...lists.filter((x) => x.bare)]) {
      const { hits, why } = resolveItem(it, byLemma, own);
      if (!hits.length) {
        const like = why === 'нет в словаре' ? engine.suggest(it.lemma.toLowerCase(), undefined, 5).map((h) => h.lemma) : [];
        errors.push(`${it.at}: ${it.lemma} = ${it.ru.join('/')} — ${why}${like.length ? ` (похожие: ${[...new Set(like)].join(', ')})` : ''}`);
        continue;
      }
      if (it.none) continue;
      for (const e of hits) {
        const old = words[e.id];
        if (old && it.theme !== '-' && !old.themes!.includes(it.theme)) old.themes!.push(it.theme);
        if (old && it.bare) {
          old.tier = Math.min(old.tier, it.tier) as WordInfo['tier'];
          continue;
        }
        if (it.bare) {
          if (!okSame.has(it.lemma)) errors.push(`${it.at}: ${it.lemma} — нет перевода (если по-русски пишется так же — добавьте в dict/same.json)`);
          same.add(it.lemma);
        }
        if (old) {
          if (old.ru.join() !== it.ru.join()) notes.push(`${it.at}: ${it.lemma} уже есть (${from.get(e.id)}): «${old.ru.join('/')}» и «${it.ru.join('/')}»`);
          old.ru = joinRu(old.ru, it.ru);
          old.tier = Math.min(old.tier, it.tier) as WordInfo['tier'];
          continue;
        }
        from.set(e.id, it.at);
        words[e.id] = { ru: it.ru, tier: it.tier, themes: it.theme === '-' ? [] : [it.theme] };
      }
    }
  }

  if (process.argv.includes('--same')) notes.push(`пишутся одинаково (${same.size}): ${[...same].join(', ')}`);

  // слова курса: перевод из урока главный, тема и частота — из списков
  const links = JSON.parse(readFileSync(resolve(P.curated, 'dict/course-links.json'), 'utf8')) as Record<string, string | null>;
  for (let n = 1; n <= 22; n++) {
    const sec = JSON.parse(readFileSync(resolve(ROOT, `public/data/course/s${String(n).padStart(2, '0')}.json`), 'utf8')) as { words: CourseWord[] };
    for (const w of sec.words) {
      if (/\s/.test(w.id)) continue;
      const link = links[w.id];
      if (link === null) continue;
      const stress = w.be.s.length ? countVowels(w.be.t.slice(0, w.be.s[0]! + 1)) : 0;
      const r = resolveItem({ lemma: w.be.t, stress, ru: w.ru, ...(link?.startsWith(':') ? { pos: link.slice(1) } : link ? { id: link } : {}) }, byLemma, own);
      if (!r.hits.length) {
        errors.push(`курс, урок ${w.lesson}: ${w.id} = ${w.ru.join('/')} — ${r.why}`);
        continue;
      }
      for (const e of r.hits) {
        const old = words[e.id];
        if (old?.word && old.word !== w.id) notes.push(`курс: статья ${e.lemma} ${e.id} — сразу для «${old.word}» и «${w.id}»`);
        if (old && !old.ru.some((x) => w.ru.includes(x))) notes.push(`курс ${w.lesson}: ${w.id} — в уроке «${w.ru.join('/')}», в списке «${old.ru.join('/')}»`);
        words[e.id] = { ru: joinRu(w.ru, old?.ru ?? []), tier: old ? old.tier : n <= 8 ? 1 : n <= 16 ? 2 : 3, ...(old?.themes ? { themes: old.themes } : {}), word: w.id, lesson: w.lesson };
      }
    }
  }
  const traps = parseTraps(readFileSync(resolve(P.curated, 'dict-traps.txt'), 'utf8'));
  errors.push(...traps.errors);
  for (const x of traps.list) {
    const hits = (byLemma.get(x.lemma) ?? []).filter(
      (e) => words[e.id] && (x.id ? e.id === x.id : !own.has(e.id)) && (!x.pos || x.pos.split(',').includes(e.pos)) && (!x.stress || e.s === x.stress),
    );
    if (!hits.length) errors.push(`${x.at}: ${x.lemma} — нет такого слова с переводом`);
    if (new Set(hits.map((e) => words[e.id]!.ru.join())).size > 1) errors.push(`${x.at}: ${x.lemma} — несколько слов с разными переводами, нужно уточнить`);
    let be: [string, number] | undefined;
    if (x.be) {
      const lemma = stripStress(x.be);
      const s = stressFromPlus(x.be)[0] ?? 0;
      const found = (byLemma.get(lemma) ?? []).filter((e) => e.lemma === lemma && (s ? e.s === s : e.s > 0));
      const stress = new Set(found.map((e) => e.s));
      if (!found.length) errors.push(`${x.at}: ${x.be} — нет в словаре`);
      else if (stress.size > 1) errors.push(`${x.at}: ${x.be} — нужно указать ударение (${[...stress].join(', ')})`);
      else be = [lemma, found[0]!.s];
    }
    for (const e of hits) {
      const w = words[e.id]!;
      if (w.ru.includes(x.ru) && (!x.also || w.ru.length === 1)) errors.push(`${x.at}: ${x.lemma} — «${x.ru}» указано и как верный перевод`);
      w.trap = { ru: x.ru, ...(x.also ? { also: true } : {}), ...(be ? { be } : {}) };
      w.themes = [...(w.themes ?? []).filter((t) => t !== TRAPS), TRAPS];
    }
  }
  // слова, которые пишутся одинаково: на карточке видно, что есть и другое; редкое значение в колоды не идёт
  for (const list of byLemma.values()) {
    const known = list.filter((e) => words[e.id]);
    if (known.length < 2) continue;
    for (const e of known) {
      const w = words[e.id]!;
      const others = known.filter((y) => y !== e && y.lemma === e.lemma && !words[y.id]!.ru.some((r) => w.ru.includes(r)));
      const also = [...new Set(others.map((y) => words[y.id]!.ru[0]!))];
      if (also.length) w.also = also;
      if (own.has(e.id) && !w.word && known.some((y) => y !== e && y.lemma === e.lemma && y.pos === e.pos && (words[y.id]!.word || words[y.id]!.tier < w.tier))) w.twin = true;
    }
  }
  for (const [id, w] of Object.entries(words)) if (w.themes && !w.themes.length && !w.twin) notes.push(`${from.get(id)}: ${entries.find((e) => e.id === id)?.lemma} — без темы`);
  return { file: { v: 1, themes, words }, errors, notes };
}
