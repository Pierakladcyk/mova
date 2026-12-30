/**
 * Ударения и теги, которых нет в грамматической базе: data/curated/dict-forms.txt и два правила —
 * единственная гласная ударная; «ё» ударная (кроме длинных сложных слов вроде «радыёаматарскі»).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';
import { applyFix, parseFixes } from './source-fixes.ts';
import { countVowels, stressFromPlus, stripStress } from '../core/text/normalize.ts';
import type { DictForm } from '../core/dictionary/pack.ts';

export interface RawLexeme {
  id: string;
  lemma: string;
  pos: string;
  ptag: string;
  gdbLemma?: string;
  lines: number[];
  forms: Array<{ f: string; t: string; s: string; src: DictForm['src'] }>;
  status: string;
  why?: string[];
}

const VOWELS = 'аеёіоуыэюя';

/** Ударение, которое видно по самому слову: 0 — не видно. */
export function plainStress(word: string): number {
  const w = word.toLowerCase();
  const n = countVowels(w);
  if (n === 1) return 1;
  const yo = [...w].filter((c) => c === 'ё').length;
  if (yo !== 1) return 0;
  const at = countVowels(w.slice(0, w.indexOf('ё') + 1));
  return n - at <= 2 ? at : 0;
}

const stemOf = (fs: string[]): string => {
  let stem = fs[0] ?? '';
  for (const f of fs) while (!f.startsWith(stem)) stem = stem.slice(0, -1);
  return stem;
};

/** Теги по образцу: у образца и у слова одинаковые окончания после общей основы. */
function likeTags(x: RawLexeme, models: RawLexeme[]): Map<string, string[]> {
  const tags = new Map<string, Set<string>>();
  for (const m of models) {
    const fs = m.forms.map((f) => f.f.toLowerCase());
    const stem = stemOf(fs);
    m.forms.forEach((f, i) => {
      if (f.t === '?') return;
      const e = fs[i]!.slice(stem.length);
      (tags.get(e) ?? tags.set(e, new Set()).get(e)!).add(f.t);
    });
  }
  const stem = stemOf(x.forms.map((f) => f.f.toLowerCase()));
  return new Map(x.forms.map((f) => [f.f, [...(tags.get(f.f.toLowerCase().slice(stem.length)) ?? [])]]));
}

/**
 * Живое или нет: от этого зависит Вінавальны склон (бачу філёзафаў, але бачу кампутары), а по окончаниям это не видно.
 * AP — люди, AI — животные, II — предметы и понятия.
 */
export function setAnimacy(x: RawLexeme, kind: string): void {
  x.ptag = `${x.ptag.slice(0, 2)}${kind}${x.ptag.slice(4)}`;
  const same = (to: string, from: string) => {
    if (!x.forms.some((f) => f.t === to)) x.forms.push(...x.forms.filter((f) => f.t === from).map((f) => ({ ...f, t: to })));
  };
  same('AP', kind[0] === 'A' ? 'GP' : 'NP');
  if (x.ptag.endsWith('M1')) same('AS', kind[0] === 'A' ? 'GS' : 'NS');
}

/** Пометы личной формы по окончанию; time — «F» (зробіць) или «R» (робіць). */
export function personTags(form: string, lemma: string, time: string): string[] {
  const w = form.replace(/цца$/, 'ц').replace(/ся$/, '');
  const tags = form === lemma ? ['0'] : [];
  const who = /[ую]$/.test(w) ? '1S' : /(ш|сь)$/.test(w) ? '2S' : /м$/.test(w) ? '1P' : /ц[её]$/.test(w) ? '2P'
    : /([еэая]|[іы]ць|[еэіы]ц)$/.test(w) ? '3S' : /[уюая]ць?$/.test(w) ? '3P' : '';
  return who ? [...tags, time + who] : tags;
}
/** Пометы косвенной формы мужскага роду по окончанию: Эґіпта, Эґіпту, Эґіптам, Эґіпце. */
const caseTag = (form: string): string => (/[ая]$/.test(form) ? 'GS' : /[ую]$/.test(form) ? 'DS' : /[аоеё]м$/.test(form) ? 'IS' : /[еі]$/.test(form) ? 'LS' : '?');

/**
 * Формы первой статьи — на самом деле формы второй: «абліпну, абліпне…» и «абліпнуць». `mark` — вид глагола (P или M),
 * помета с ударением (FGS/2) или «?», если подписать нельзя.
 */
export function mergeInto(from: RawLexeme, to: RawLexeme, mark: string, stress: number): void {
  const lemma = to.lemma.toLowerCase();
  const verb = from.pos === 'verb' || to.pos === 'verb' || /(ць|цца|ці)$/.test(lemma);
  const exact = /^(\w{2,3}|0)\/(\d)$/.exec(mark);
  // склоны фамилии «Лукашанца, Лукашанцам…» уже подписаны (name-lines.ts)
  const male = from.ptag === 'NPAPNM1';
  if (verb && !exact) {
    if (to.pos === '?') {
      to.pos = 'verb';
      to.ptag = 'V..N1';
      to.forms = to.forms.map((f) => ({ ...f, t: f.f.toLowerCase() === lemma ? '0' : f.t, src: 'model' as const }));
    }
    if (/^[PM]$/.test(mark)) to.ptag = `${to.ptag.slice(0, 2)}${mark}${to.ptag.slice(3)}`;
  } else if (to.pos === '?' && !exact) {
    to.pos = 'noun';
    to.ptag = male ? from.ptag : /^\p{Lu}/u.test(to.lemma) ? 'NP..NM1' : 'NC..NM1';
    to.forms = to.forms.map((f) => ({ ...f, t: f.f.toLowerCase() === lemma ? 'NS' : f.t, src: 'model' as const }));
  }
  const time = to.ptag[2] === 'P' ? 'F' : 'R';
  const second = from.forms.some((f) => /[іы](ць|цца)$/.test(f.f) && f.f.toLowerCase() !== lemma);
  for (const f of from.forms) {
    const w = f.f.toLowerCase();
    const tags = mark === '?' ? ['?'] : exact ? [exact[1]!]
      : !verb ? [male || from.pos === 'num' ? f.t : caseTag(w)]
      : f.t !== '?' ? [f.t, ...(second && f.t === 'I2P' ? [`${time}2P`] : [])]
      : personTags(w, lemma, time);
    const s = exact ? exact[2]! : Number(f.s) ? f.s : stress ? String(stress) : '';
    const known = to.forms.filter((x) => x.f === f.f);
    for (const t of tags.length ? tags : ['?']) {
      if (known.some((x) => x.t === t) || (t === '?' && known.length)) continue;
      to.forms.push({ ...f, t, s, src: t === '?' ? 'dict' : 'model' });
    }
  }
  to.lines = [...new Set([...to.lines, ...from.lines])].sort((a, b) => a - b);
  if (to.status === 'needs_review' && !to.forms.some((f) => f.t === '?')) {
    to.status = 'generated_by_rule';
    to.why = [WHY_HAND];
  }
}

export const WHY_HAND = 'нет пары в грамматической базе: формы подписаны по образцу слов с такими же окончаниями';

/** Дописывает ударения и теги. Возвращает ошибки: слово из списка не нашлось или правка не понадобилась. */
export function applyForms(lexemes: RawLexeme[], novy: (s: string) => string): { errors: string[]; stressed: number } {
  const errors: string[] = [];
  let stressed = 0;
  const byLemma = new Map<string, RawLexeme[]>();
  for (const x of lexemes) {
    const k = novy(x.lemma).toLowerCase();
    const list = byLemma.get(k);
    if (list) list.push(x);
    else byLemma.set(k, [x]);
  }
  const drop = (i: number) => {
    const [x] = lexemes.splice(i, 1);
    const list = byLemma.get(novy(x!.lemma).toLowerCase())!;
    list.splice(list.indexOf(x!), 1);
  };
  const text = readFileSync(resolve(P.curated, 'dict-forms.txt'), 'utf8');
  for (const [id, fix] of parseFixes(text).fixes) {
    if (id[0] === 'g') continue;
    const x = lexemes.find((y) => y.id === id);
    if (!x || novy(x.lemma) !== fix.word) {
      errors.push(`${fix.at}: статьи ${id} «${fix.word}» нет`);
      continue;
    }
    const done = applyFix(x.forms.map((f) => ({ form: f.f, tag: f.t, stress: f.s, rule: '' })), fix, (form, listed) => novy(form).toLowerCase() === listed.toLowerCase());
    errors.push(...done.errors);
    x.forms = done.items.map((y) => ({ ...x.forms.find((f) => f.f === y.form)!, t: y.tag, s: y.stress }));
    if (fix.ptag) x.ptag = fix.ptag;
  }
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.replace(/#.*/, '').trim();
    // описки источника исправляет сборщик статей (source-fixes.ts), статьи w… исправлены выше
    if (!line || line.startsWith('=')) return;
    const at = `dict-forms.txt:${n + 1}`;
    const gone = /^-\s*([gw]\d+\w*)\s+([\p{L}’]+)\s*:\s*\S/u.exec(line);
    if (gone) {
      // статьи грамматической базы убирает уже сборщик статей, статьи словаря — здесь
      const i = lexemes.findIndex((x) => x.id === gone[1]);
      if (gone[1]![0] === 'g') {
        if (i >= 0) errors.push(`${at}: статья ${gone[1]} «${gone[2]}» осталась — соберите словарь заново: npm run lexemes`);
      } else if (i < 0 || novy(lexemes[i]!.lemma) !== gone[2]) errors.push(`${at}: статьи ${gone[1]} «${gone[2]}» нет — удалите строку`);
      else drop(i);
      return;
    }
    const merge = /^>\s*([gw]\d+\w*)\s+([\p{L}’+]+)\s*:\s*([gw]\d+\w*)\s+([\p{L}’]+)(?:\s+(\S+))?$/u.exec(line);
    if (merge) {
      const [i, j] = [lexemes.findIndex((x) => x.id === merge[1]), lexemes.findIndex((x) => x.id === merge[3])];
      const word = stripStress(merge[2]!);
      if (i < 0 || novy(lexemes[i]!.lemma) !== word) errors.push(`${at}: статьи ${merge[1]} «${word}» нет`);
      else if (j < 0 || novy(lexemes[j]!.lemma) !== merge[4]) errors.push(`${at}: статьи ${merge[3]} «${merge[4]}» нет`);
      else {
        mergeInto(lexemes[i]!, lexemes[j]!, merge[5] ?? '', stressFromPlus(merge[2]!)[0] ?? 0);
        drop(i);
      }
      return;
    }
    const same = /^~\s*(g\d+)\s+([\p{L}’]+)\s*:\s*(g\d+)\s+([\p{L}’]+)$/u.exec(line);
    if (same) {
      const [x, y] = [lexemes.find((z) => z.id === same[1]), lexemes.find((z) => z.id === same[3])];
      if (!x || !y || novy(x.lemma) !== same[2] || novy(y.lemma) !== same[4]) errors.push(`${at}: статей ${same[1]} и ${same[3]} нет`);
      else x.forms = y.forms.filter((f) => /^[NGDAIL]P$/.test(f.t)).map((f) => ({ ...f, src: 'model' as const }));
      return;
    }
    const broken = /^!\s*(w\d+\w*)\s+([\p{L}’]+)\s*:\s*\S/u.exec(line);
    if (broken) {
      const x = lexemes.find((z) => z.id === broken[1]);
      if (!x || novy(x.lemma) !== broken[2]) errors.push(`${at}: статьи ${broken[1]} «${broken[2]}» нет`);
      else {
        x.pos = '?';
        x.ptag = '';
        x.forms = [...new Set(x.forms.map((f) => f.f))].map((f) => ({ f, t: '?', s: '', src: 'dict' as const }));
        x.status = 'needs_review';
        x.why = ['нет пары в грамматической базе: часть речи, теги и ударение неизвестны'];
      }
      return;
    }
    const alive = /^@\s*(AP|AI|II)\s*:\s*(.+)$/u.exec(line);
    if (alive) {
      for (const w of alive[2]!.split(',').map((x) => x.trim())) {
        const hits = (byLemma.get(w.toLowerCase()) ?? []).filter((x) => novy(x.lemma) === w && x.pos === 'noun' && x.ptag.slice(2, 4) === '..');
        if (!hits.length) errors.push(`${at}: «${w}» — нет существительного, о котором неизвестно, живое ли оно`);
        for (const x of hits) setAnimacy(x, alive[1]!);
      }
      return;
    }
    const m = /^([\p{L}’+-]+)\s*(\*)?\s*(?:~\s*([\p{L}’, -]+))?(?::\s*(\w+)\s+(\S+))?$/u.exec(line);
    if (!m) {
      errors.push(`${at}: не понял «${line}»`);
      return;
    }
    const lemma = stripStress(m[1]!);
    const stress = stressFromPlus(m[1]!)[0] ?? 0;
    const targets = (byLemma.get(lemma.toLowerCase()) ?? []).filter((x) => novy(x.lemma) === lemma && (x.pos === '?' || !x.forms.some((f) => f.f.toLowerCase() === x.lemma.toLowerCase() && Number(f.s))));
    if (!targets.length) {
      errors.push(`${at}: статьи «${lemma}» без ударения или без части речи нет`);
      return;
    }
    for (const x of targets) {
      // часть речи и формы уже подписаны по образцу — из списка берём только ударение
      if ((m[3] || m[4]) && x.pos === '?') {
        if (m[3]) {
          const models = m[3].split(',').flatMap((w) => (byLemma.get(w.trim()) ?? []).filter((y) => y.pos === 'adj' || y.pos === 'noun').slice(0, 1));
          if (!models.length) {
            errors.push(`${at}: нет образца «${m[3]}»`);
            continue;
          }
          const tags = likeTags(x, models);
          x.pos = models[0]!.pos;
          x.ptag = models[0]!.ptag;
          x.forms = x.forms.flatMap((f) => (tags.get(f.f)!.length ? tags.get(f.f)!.map((t) => ({ ...f, t, src: 'model' as const })) : [f]));
        } else {
          x.pos = m[4]!;
          x.ptag = m[5]!;
          const start = m[4] === 'noun' ? ['NS'] : m[4] === 'num' ? ['PNP', 'PAP'] : [''];
          x.forms = x.forms.flatMap((f) => (f.f.toLowerCase() === x.lemma.toLowerCase() ? start : [f.t]).map((t) => ({ ...f, t, src: 'model' as const })));
        }
        x.status = 'generated_by_rule';
        x.why = [WHY_HAND, ...(x.forms.some((f) => f.t === '?') ? ['есть формы словаря без тега'] : [])];
      }
      if (!stress) continue;
      // общая часть до ударной гласной включительно: «Ві» в «Вільня, Вільні, Вільняй»
      let cut = 0;
      for (let v = 0; cut < lemma.length && v < stress; cut++) if (VOWELS.includes(lemma[cut]!.toLowerCase())) v++;
      const head = lemma.slice(0, cut).toLowerCase();
      for (const f of x.forms) {
        if (Number(f.s)) continue;
        const w = novy(f.f).toLowerCase();
        if (m[2] ? w === lemma.toLowerCase() : w.startsWith(head)) {
          f.s = String(stress);
          stressed++;
        }
      }
    }
  });

  // «ґанак» и «ганак» — одно слово: ударение и теги у них общие
  for (const x of lexemes) {
    if (!/ґ/i.test(x.lemma)) continue;
    const plain = (s: string) => s.toLowerCase().replace(/ґ/g, 'г');
    const twin = byLemma.get(novy(x.lemma).toLowerCase().replace(/ґ/g, 'г'))?.find((y) => y !== x && (x.pos === '?' || y.pos === x.pos) && x.forms.every((f) => y.forms.some((g) => plain(g.f) === plain(f.f))));
    if (!twin) continue;
    if (x.pos === '?' && twin.pos !== '?') {
      x.pos = twin.pos;
      x.ptag = twin.ptag;
      const list = x.forms;
      x.forms = twin.forms.flatMap((g) => list.filter((f) => plain(f.f) === plain(g.f)).slice(0, 1).map((f) => ({ ...f, t: g.t, s: g.s, src: 'model' as const })));
      x.status = 'generated_by_rule';
      x.why = [WHY_HAND];
      stressed += x.forms.length;
      continue;
    }
    for (const f of x.forms) {
      if (Number(f.s)) continue;
      const g = twin.forms.find((y) => plain(y.f) === plain(f.f) && (y.t === f.t || f.t === '?') && Number(y.s));
      if (g) {
        f.s = g.s;
        stressed++;
      }
    }
  }

  for (const x of lexemes) {
    for (const f of x.forms) {
      if (Number(f.s)) continue;
      const s = plainStress(f.f);
      if (s) {
        f.s = String(s);
        stressed++;
      }
    }
  }
  return { errors, stressed };
}
