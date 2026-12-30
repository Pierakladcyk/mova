/**
 * Автотесты: движок в норме '1918' обязан воспроизвести таблицы-образцы учебника.
 * Сравниваются написание всех форм слота и ударение там, где его отмечает учебник.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { declineNoun, parseStressed, type NounLexeme, type Slot } from '../src/core/morph/noun.ts';
import { declineAdj, type AdjLexeme, type AdjSlot } from '../src/core/morph/adj.ts';

const lex = JSON.parse(readFileSync(new URL('../data/curated/textbook-lexemes.json', import.meta.url), 'utf8')) as {
  nouns: NounLexeme[];
  adjectives: AdjLexeme[];
};
const fx = JSON.parse(readFileSync(new URL('./fixtures/textbook-nouns.json', import.meta.url), 'utf8')) as {
  tables: Array<{ id: string; lemma: string; forms: Record<string, string> }>;
};

describe('таблицы учебника: имена (норма 1918)', () => {
  for (const t of fx.tables) {
    it(`${t.id} ${t.lemma}`, () => {
      const lx = lex.nouns.find((n) => n.lemma === t.lemma);
      expect(lx, `нет лексемы ${t.lemma}`).toBeTruthy();
      const forms = declineNoun(lx!, '1918');
      for (const [slot, exp] of Object.entries(t.forms)) {
        const expected = exp.split('|').map(parseStressed);
        const got = forms.filter((f) => f.slot === (slot as Slot));
        expect(got.map((g) => g.form).sort(), `${t.lemma} ${slot}`).toEqual(expected.map((e) => e.form).sort());
        for (const e of expected) {
          if (e.stress === 0) continue;
          const g = got.find((x) => x.form === e.form);
          expect(g?.stress, `ударение ${t.lemma} ${slot} ${e.form}`).toBe(e.stress);
        }
      }
    });
  }
});

const ADJ_EXPECTED: Record<string, Record<string, string>> = {
  сьвяты: {
    'm.N': 'сьвяты', 'm.G': 'сьвятога', 'm.D': 'сьвятому', 'm.I': 'сьвятым', 'm.L': 'сьвятым',
    'f.N': 'сьвятая', 'f.G': 'сьвятое|сьвятой', 'f.D': 'сьвятой', 'f.A': 'сьвятую', 'f.I': 'сьвятою|сьвятой', 'f.L': 'сьвятой',
    'n.N': 'сьвятое', 'n.G': 'сьвятога', 'n.D': 'сьвятому', 'n.A': 'сьвятое', 'n.I': 'сьвятым', 'n.L': 'сьвятым',
    'p.N': 'сьвятыя', 'p.G': 'сьвятых', 'p.D': 'сьвятым', 'p.I': 'сьвятымі', 'p.L': 'сьвятых',
  },
  босы: {
    'm.N': 'босы', 'm.G': 'босага', 'm.D': 'босаму', 'm.I': 'босым', 'm.L': 'босым',
    'f.N': 'босая', 'f.G': 'босае|босай', 'f.D': 'босай', 'f.A': 'босую', 'f.I': 'босаю|босай', 'f.L': 'босай',
    'n.N': 'босае', 'n.G': 'босага', 'n.D': 'босаму', 'n.A': 'босае', 'n.I': 'босым', 'n.L': 'босым',
    'p.N': 'босыя', 'p.G': 'босых', 'p.D': 'босым', 'p.I': 'босымі', 'p.L': 'босых',
  },
  сіні: {
    'm.N': 'сіні', 'm.G': 'сіняга', 'm.D': 'сіняму', 'm.I': 'сінім', 'm.L': 'сінім',
    'f.N': 'сіняя', 'f.G': 'сіняе|сіняй', 'f.D': 'сіняй', 'f.A': 'сінюю', 'f.I': 'сіняю|сіняй', 'f.L': 'сіняй',
    'n.N': 'сіняе', 'n.G': 'сіняга', 'n.D': 'сіняму', 'n.A': 'сіняе', 'n.I': 'сінім', 'n.L': 'сінім',
    'p.N': 'сінія', 'p.G': 'сініх', 'p.D': 'сінім', 'p.I': 'сінімі', 'p.L': 'сініх',
  },
};

describe('таблицы учебника: приметы TBL-18…20 (норма 1918)', () => {
  for (const a of lex.adjectives) {
    it(a.lemma, () => {
      const forms = declineAdj(a, '1918');
      for (const [slot, exp] of Object.entries(ADJ_EXPECTED[a.lemma]!)) {
        const got = forms.filter((f) => f.slot === (slot as AdjSlot)).map((f) => f.form).sort();
        expect(got, `${a.lemma} ${slot}`).toEqual(exp.split('|').sort());
      }
    });
  }
});

import { conjugate, type VerbLexeme, type VerbSlot } from '../src/core/morph/verb.ts';

const vfx = JSON.parse(readFileSync(new URL('./fixtures/textbook-verbs.json', import.meta.url), 'utf8')) as {
  tables: Array<{ id: string; verb: string; forms: Record<string, string> }>;
};
const verbs = (lex as unknown as { verbs: VerbLexeme[] }).verbs;

describe('таблицы учебника: дзеясловы (норма 1918)', () => {
  for (const t of vfx.tables) {
    it(`${t.id} ${t.verb}`, () => {
      const lx = verbs.find((v) => v.inf === t.verb);
      expect(lx, `нет лексемы ${t.verb}`).toBeTruthy();
      const forms = conjugate(lx!, '1918');
      for (const [slot, exp] of Object.entries(t.forms)) {
        const expected = exp.split('|').map(parseStressed);
        const got = forms.filter((f) => f.slot === (slot as VerbSlot));
        expect(got.map((g) => g.form).sort(), `${t.verb} ${slot}`).toEqual(expected.map((e) => e.form).sort());
        for (const e of expected) {
          if (e.stress === 0) continue;
          const g = got.find((x) => x.form === e.form);
          expect(g?.stress, `ударение ${t.verb} ${slot} ${e.form}`).toBe(e.stress);
        }
      }
    });
  }
});
