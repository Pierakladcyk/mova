/**
 * Сборка текстов для чтения: data/curated/practice/texts.json → public/data/texts.json.
 * Каждое слово текста получает подсказку: перевод, начальную форму и характеристику формы. Начальная форма и
 * характеристика берутся из грамматической базы; если вариантов несколько, верный для этого места указан вручную (pick).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';
import { parseMarked } from '../core/course/marked.ts';
import { gramKeys, posKey } from '../core/lexicon/gram.ts';
import type { Bi, Bt, ReadingText, TextsData, WordGloss } from '../core/course/types.ts';
import { checkedBt, type Lexeme, type PracticeCtx } from './practice.ts';

type Pair = [string, string];
interface SrcText {
  id: string;
  section: number;
  title: Pair;
  lines: Pair[];
  questions: Array<{ q: Pair; options: Pair[] }>;
  proof: { lines: number[]; wrong: Array<[string, string, string]> };
  /** Верное чтение неоднозначных форм: «форма=ТЕГ» или «форма=лемма/ТЕГ»; «форма#2=…» — второе такое слово в тексте;
   *  «!ТЕГ» — характеристика, которой у формы в грамматической базе нет (клічны склон, если он такой же, как назоўны). */
  pick?: string;
}
export interface TextsSource {
  /** Устойчивые выражения из слов курса: подсказка — на всё выражение сразу. */
  phrases: string[];
  /** Слова, которые в тексте стоят не как форма другого слова («яго сабака» — его, чей?) или у которых в грамматической базе
   *  нет пары («ня», «францускі»): [начальная форма, перевод, часть речи, тег формы]. В pick — «яго=@». */
  own: Record<string, [string, string, string, string?]>;
  /** Служебные слова и местоимения: одно и то же чтение во всех текстах (как в pick). */
  always: Record<string, string>;
  /** Слова, которых нет среди слов курса: [начальная форма с ударением, перевод]. */
  glossary: Pair[];
  texts: SrcText[];
}

export const readTexts = (): TextsSource => JSON.parse(readFileSync(resolve(P.curated, 'practice/texts.json'), 'utf8')) as TextsSource;

const WORD = /[\p{L}’]+(?:-[\p{L}’]+)*/gu;
const plain = (s: string) => parseMarked(s, 'be').bt.t;
/** Слова текста (строчными) — их формы нужны из грамматической базы. */
export const textWords = (src: TextsSource): string[] => src.texts.flatMap((t) => t.lines.flatMap(([be]) => [...plain(be).matchAll(WORD)].map((m) => m[0].toLowerCase())));

interface Reading { lemma: string; pos: string; ptag: string; tags: string[]; gloss: { l: Bt; ru: string; id?: string } }

export function buildTexts(src: TextsSource, stress: Record<string, number>, ctx: PracticeCtx & { formLexemes: (form: string) => Lexeme[]; formKeys: (word: string) => string[] }): TextsData {
  const { err, checkRu } = ctx;
  const bt = checkedBt(ctx, stress);
  const known = new Map<string, { l: Bt; ru: string; id?: string }>();
  src.glossary.forEach(([be, ru], i) => {
    const where = `texts.glossary[${i}]`;
    checkRu(where, ru);
    const l = bt(where, be, 'be').bt;
    if (known.has(l.t.toLowerCase())) err(where, `повтор «${l.t}»`);
    known.set(l.t.toLowerCase(), { l, ru });
  });
  const usedGlossary = new Set<string>();
  const inCourse = new Set<string>();
  for (const w of ctx.sections.flatMap((s) => s.words)) {
    const k = w.be.t.toLowerCase();
    if (inCourse.has(k)) continue; // омографы (ка́ра — кара́) в текстах не встречаются; первый — главный
    inCourse.add(k);
    if (known.has(k)) err('texts.glossary', `«${w.be.t}» уже есть среди слов курса`);
    known.set(k, { l: w.be, ru: w.ru.slice(0, 2).join(', '), id: w.id });
  }

  const phrases = src.phrases.flatMap((p) => {
    const gloss = known.get(p);
    if (!gloss) err('texts.phrases', `выражения «${p}» нет среди слов курса`);
    return gloss ? [{ t: p, gloss }] : [];
  });
  // у детёнышей в грамматической базе начальная форма на -ё (дзіцё, кацянё), в курсе — на -я
  const glossOf = (lemma: string) => known.get(lemma) ?? (lemma.endsWith('ё') ? known.get(lemma.slice(0, -1) + 'я') : undefined);

  const readings = (word: string): Reading[] => {
    const out: Reading[] = [];
    for (const k of ctx.formKeys(word))
      for (const x of ctx.formLexemes(k)) {
        // слово курса во множественном числе: «боты» (в грамматической базе — бот)
        const gloss = glossOf(x.lemma.toLowerCase()) ?? known.get(x.forms.find((f) => f.t === 'NP')?.f ?? '');
        if (!gloss) continue;
        const tags = [...new Set(x.forms.filter((f) => f.f === k).map((f) => f.t))];
        // «яна», «яно», «яны» в грамматической базе — формы слова «ён»; ученику показываем каждое отдельно
        if (x.lemma === 'ён' && x.pos === 'pron') {
          for (const [lemma, own] of [['ён', /^M/], ['яна', /^F/], ['яно', /^N/], ['яны', /P$/]] as const) {
            const mine = tags.filter((t) => own.test(t) && (lemma === 'яны') === t.endsWith('P'));
            if (mine.length) out.push({ lemma, pos: x.pos, ptag: x.ptag, tags: mine, gloss: known.get(lemma)! });
          }
          continue;
        }
        // «ёсць» — одна форма для всех лиц и чисел
        if (x.pos === 'verb' && ['R1S', 'R2S', 'R3S', 'R1P', 'R2P', 'R3P'].every((t) => tags.includes(t))) {
          out.push({ lemma: x.lemma, pos: x.pos, ptag: x.ptag, tags: ['R'], gloss });
          continue;
        }
        const same = out.find((r) => r.lemma === x.lemma && r.pos === x.pos);
        if (same) same.tags = [...new Set([...same.tags, ...tags])];
        else out.push({ lemma: x.lemma, pos: x.pos, ptag: x.ptag, tags, gloss });
      }
    return out;
  };

  const ids = new Set<string>();
  const open: string[] = [];
  const texts = src.texts.map((t): ReadingText => {
    const where = `texts.${t.id}`;
    if (ids.has(t.id)) err(where, 'повтор id');
    ids.add(t.id);
    const bi = (w: string, [be, ru]: Pair): Bi => {
      checkRu(`${where}.${w}`, ru);
      return { be: bt(`${where}.${w}`, be, 'be').bt, ru: { t: ru, s: [] } };
    };
    const picks = new Map((t.pick ?? '').split(/\s+/).filter(Boolean).map((p) => p.split('=') as Pair));
    const usedPicks = new Set<string>();
    const seen = new Map<string, number>();
    const lines = t.lines.map(([be, ru], i) => {
      checkRu(`${where}[${i}]`, ru);
      const v = bt(`${where}[${i}]`, be, 'be').bt;
      const low = v.t.toLowerCase();
      const whole = phrases.flatMap((p) => (low.includes(p.t) ? [{ at: [low.indexOf(p.t), low.indexOf(p.t) + p.t.length] as [number, number], ...p.gloss }] : []));
      const words = [...v.t.matchAll(WORD)].map((m): WordGloss | null => {
        const w = m[0].toLowerCase();
        const inside = whole.find((p) => m.index >= p.at[0] && m.index < p.at[1]);
        if (inside) return m.index === inside.at[0] ? { ...inside, pos: 'phrase', g: [] } : null;
        const no = (seen.get(w) ?? 0) + 1;
        seen.set(w, no);
        const key = picks.has(`${w}#${no}`) ? `${w}#${no}` : w;
        const pick = picks.get(key) ?? src.always[w];
        if (pick === '@') {
          usedPicks.add(key);
          const o = src.own[w];
          if (!o) err(`${where}[${i}]`, `в own нет слова «${w}»`);
          if (!o) return null;
          const l = bt(`texts.own.${w}`, o[0], 'be').bt;
          const id = known.get(l.t)?.id;
          return { at: [m.index, m.index + m[0].length], l, ru: o[1], pos: o[2], g: o[3] ? gramKeys(o[2], o[3]) : [], ...(id ? { id } : {}) };
        }
        let found = readings(w);
        if (!found.length) {
          const all = [...new Set(ctx.formKeys(w).flatMap((k) => ctx.formLexemes(k)).map((x) => `${x.lemma} (${x.pos})`))];
          err(`${where}[${i}]`, `нет перевода для «${m[0]}»: ${all.join(', ') || 'слова нет в грамматической базе'}`);
          return null;
        }
        // «гэта» в значении «это» — без склона и роду
        if (w === 'гэта') usedGlossary.add(w);
        if (w === 'гэта') return { at: [m.index, m.index + m[0].length], ...known.get('гэта')!, pos: 'pron', g: [] };
        if (pick !== undefined) {
          usedPicks.add(key);
          const [lemma, rawTag] = pick.includes('/') ? (pick.split('/') as Pair) : [undefined, pick];
          const forced = rawTag.startsWith('!');
          const tag = forced ? rawTag.slice(1) : rawTag;
          found = found.filter((r) => (!lemma || r.lemma.toLowerCase() === lemma || `${r.lemma.toLowerCase()}:${r.pos}` === lemma) && (!tag || forced || r.tags.includes(tag))).map((r) => ({ ...r, tags: tag ? [tag] : r.tags }));
          if (!found.length) {
            err(`${where}[${i}]`, `pick «${key}=${pick}»: такого чтения нет`);
            return null;
          }
        }
        // одинаковая характеристика у разных тегов — не разночтение
        const variants = new Map(found.flatMap((r) => r.tags.map((tag) => [`${r.lemma}|${r.pos}|${gramKeys(r.pos, tag).join('.')}`, { r, tag }] as const)));
        if (variants.size > 1) {
          open.push(`${t.id} «${v.t}» — ${m[0]}: ${[...variants.values()].map((x) => `${x.r.lemma}:${x.r.pos}/${x.tag}`).join(' ')}`);
          return null;
        }
        const { r, tag } = [...variants.values()][0]!;
        if (!r.gloss.id) usedGlossary.add(r.lemma.toLowerCase());
        if (r.pos === '?') err(`${where}[${i}]`, `«${m[0]}»: часть речи неизвестна — добавьте слово в own`);
        return { at: [m.index, m.index + m[0].length], l: r.gloss.l, ru: r.gloss.ru, pos: posKey(r.pos, r.ptag), g: gramKeys(r.pos, tag), ...(r.gloss.id ? { id: r.gloss.id } : {}) };
      });
      return { v, ru, words: words.filter((x) => x !== null) };
    });
    for (const k of picks.keys()) if (!usedPicks.has(k)) err(where, `pick «${k}»: такого слова в тексте нет`);
    if (lines.length < 5 || lines.length > 8) err(where, `предложений ${lines.length}, нужно 5–8`);

    const questions = t.questions.map((q, i) => {
      if (q.options.length !== 3) err(`${where}.questions[${i}]`, 'нужно 3 варианта');
      const options = q.options.map((o, j) => bi(`questions[${i}][${j}]`, o));
      if (new Set(options.map((o) => o.be.t)).size !== options.length) err(`${where}.questions[${i}]`, 'варианты повторяются');
      return { q: bi(`questions[${i}].q`, q.q), options };
    });
    if (questions.length < 3) err(where, 'нужно хотя бы 3 вопроса');

    // «найди все ошибки»: испорченное слово не должно быть настоящим словом или формой 1918 г.
    const proof = {
      lines: t.proof.lines,
      wrong: t.proof.wrong.map(([right, wrong, rule]) => {
        const w = `${where}.proof «${wrong}»`;
        if (!ctx.rules.has(rule)) err(w, `нет правила ${rule}`);
        const hits = t.proof.lines.flatMap((n) => [...(lines[n]?.v.t ?? '').matchAll(WORD)].filter((m) => m[0] === right));
        if (hits.length !== 1) err(w, `«${right}» встречается в выбранных строках ${hits.length} раз, нужно один`);
        if (right.toLowerCase() === wrong.toLowerCase()) err(w, 'ошибка только в регистре');
        if (!['у', 'ў', 'ня', 'не', 'устаю', 'ўся'].includes(wrong.toLowerCase())) {
          if (ctx.hasWord(wrong)) err(w, 'такое слово есть в словаре');
          ctx.checkWrong(w, wrong.toLowerCase());
        }
        return { right, wrong, rule };
      }),
    };
    return { id: t.id, section: t.section, title: bi('title', t.title), lines, questions, proof };
  });
  if (open.length) err('texts', `неоднозначных слов ${open.length} — нужен pick:\n    ${open.join('\n    ')}`);
  for (const [be] of src.glossary) if (!usedGlossary.has(plain(be).toLowerCase()) && !open.length) err('texts.glossary', `«${plain(be)}» не встречается в текстах`);
  const sections = new Set(ctx.sections.map((s) => s.n));
  for (const n of sections) if (texts.filter((t) => t.section === n).length !== 1) err('texts', `в разделе ${n} должен быть ровно один текст`);
  return { texts };
}
