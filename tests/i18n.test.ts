/**
 * Строки интерфейса: обе локали заполнены на 100 %, беларусская проходит линтер тарашкевицы
 * и каждое слово есть в словаре; у каждого многосложного слова известно ударение.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lintText } from '../src/core/lint/tarask.ts';
import { countVowels } from '../src/core/text/normalize.ts';
import { checkNeNya } from '../src/core/lint/ne-nya.ts';
import { knownForms } from '../src/pipeline/known-forms.ts';
import { novyLists } from '../src/pipeline/novy-lists.ts';
import { manifestStrings } from '../src/pipeline/ui-strings.ts';

const be: Record<string, string> = JSON.parse(readFileSync(new URL('../src/app/i18n/be.json', import.meta.url), 'utf8'));
const ru: Record<string, string> = JSON.parse(readFileSync(new URL('../src/app/i18n/ru.json', import.meta.url), 'utf8'));
const stress: Record<string, number> = JSON.parse(readFileSync(new URL('../src/app/i18n/be.stress.json', import.meta.url), 'utf8'));

const dict = knownForms();
const lexicon = { has: (w: string) => dict.has(w) };
const NOVY = novyLists();
const course: Array<{ be: string }> = JSON.parse(readFileSync(new URL('../data/curated/course.json', import.meta.url), 'utf8')).sections;
const extraBe: Record<string, string> = Object.fromEntries([
  ...course.map((s, i) => ['course.' + (i + 1), s.be]),
  ...manifestStrings().map((m, i) => ['manifest.' + i, m]),
]);
const words = (s: string) => (s.replace(/\{[^}]*\}/g, ' ').match(/[\p{Script=Cyrillic}’]+/gu) ?? []).map((w) => w.toLowerCase());

describe('локализация', () => {
  it('одинаковые ключи в be и ru', () => {
    expect(Object.keys(be).sort()).toEqual(Object.keys(ru).sort());
  });
  it('нет пустых строк, плейсхолдеры совпадают', () => {
    for (const k of Object.keys(be)) {
      expect(be[k]!.trim(), k).not.toBe('');
      expect(ru[k]!.trim(), k).not.toBe('');
      const ph = (s: string) => (s.match(/\{[^}]+\}/g) ?? []).sort();
      expect(ph(be[k]!), k).toEqual(ph(ru[k]!));
    }
  });
  it('беларусские строки: линтер тарашкевицы и каждое слово в словаре', () => {
    const bad: string[] = [];
    for (const [k, v] of Object.entries({ ...be, ...extraBe })) {
      // одиночные буквы и окончания в объяснениях («-ы», «к, г, х») — не слова
      const text = v.replace(/\{[^}]*\}/g, ' ').replace(/«[^»]{1,3}»/g, ' ').replace(/(^|[\s,(])-[а-яёіўґ]{1,3}(?![\p{L}])/gu, '$1').replace(/(^|[\s,(])(?![ізуўа]\s\p{L})[а-яёіўґ](?=[\s,.)]|$)/giu, '$1');
      for (const is of lintText(text, { lexicon, requireKnown: true, novy: NOVY })) bad.push(`${k}: ${is.code} «${is.word}»${is.suggestion ? ' → ' + is.suggestion : ''}`);
    }
    expect(bad).toEqual([]);
  });
  it('у каждого многосложного беларусского слова есть ударение', () => {
    const missing = new Set<string>();
    for (const v of Object.values({ ...be, ...extraBe })) for (const w of words(v)) if (countVowels(w) >= 2 && !(w in stress)) missing.add(w);
    expect([...missing]).toEqual([]);
  });
});

describe('частица не/ня в строках интерфейса (§ 94)', () => {
  it('«ня» перед ударным первым слогом, иначе «не»', () => {
    const bad: string[] = [];
    for (const [k, s] of Object.entries({ ...be, ...extraBe })) {
      for (const i of checkNeNya(s.replace(/\{[^}]*\}/g, ' '), (w) => stress[w.toLowerCase()] ?? 0)) bad.push(`${k}: «${i.found} ${i.next}» → ${i.expected}`);
    }
    expect(bad).toEqual([]);
  });
});
