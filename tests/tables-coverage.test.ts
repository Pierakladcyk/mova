/**
 * 1) TBL-52 (§ 11): все примеры удвоений из учебника проходят линтер, а официальное
 *    написание конвертер превращает в написание учебника.
 * 2) Покрытие: у каждой из 53 таблиц учебника есть эталон в тестах или в данных-источнике.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lintText } from '../src/core/lint/tarask.ts';
import { baseCandidates } from '../src/core/convert/official-to-tarask.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

describe('TBL-52 (§ 11): удвоенные согласные', () => {
  const words = [
    'вясельле', 'купальле', 'гальлё', 'Ільля', 'ральля', 'сольлю', 'кольле',
    'здарэньне', 'сумленьне', 'пытаньне', 'гразьзю', 'мазьзю', 'зазьзяць',
    'касьсё', 'валосьсе', 'калосьсе', 'судзьдзя', 'жыцьцё', 'багацьце', 'куцьця',
    'збожжа', 'лыччо', 'суччо', 'запечча', 'печчу', 'ваччу', 'зацішша', 'вушшу', 'раскошшу',
  ];
  it('линтер не находит пропущенного ь ни в одном примере', () => {
    for (const w of words) {
      const codes = lintText(w).map((i) => i.code);
      expect(codes, w).not.toContain('gemination_missing');
      expect(codes, w).not.toContain('softness_missing');
    }
  });
  it('официальное написание → написание учебника', () => {
    const pairs: Array<[string, string]> = [
      ['вясе+лле', 'вясельле'], ['пыта+нне', 'пытаньне'], ['жыццё+', 'жыцьцё'],
      ['суддзя+', 'судзьдзя'], ['калоссе', 'калосьсе'], ['збо+жжа', 'збожжа'], ['заці+шша', 'зацішша'],
    ];
    for (const [off, tar] of pairs) expect(baseCandidates(off).map((c) => c.text), off).toContain(tar);
  });
});

describe('курс покрывает все правила учебника', () => {
  it('каждое из 202 правил входит хотя бы в один раздел курса, неизвестных ID нет', () => {
    const rules: string[] = read('../data/curated/rules.json').map((r: { id: string }) => r.id);
    const course: Array<{ rules: string[] }> = read('../data/curated/course.json').sections;
    const inCourse = new Set(course.flatMap((s) => s.rules));
    expect(rules.filter((id) => !inCourse.has(id))).toEqual([]);
    expect([...inCourse].filter((id) => !rules.includes(id))).toEqual([]);
  });
});

describe('покрытие таблиц учебника эталонами', () => {
  it('каждая из 53 таблиц чем-то покрыта', () => {
    const all: string[] = read('../data/curated/tables.json').map((t: { id: string }) => t.id);
    const covered = new Set<string>([
      ...read('./fixtures/textbook-nouns.json').tables.map((t: { id: string }) => t.id),
      ...read('./fixtures/textbook-verbs.json').tables.map((t: { id: string }) => t.id),
      ...read('../data/curated/textbook-closed.json').tables.map((t: { id: string }) => t.id),
      'TBL-18', 'TBL-19', 'TBL-20', // приметы — tests/textbook-tables.test.ts
      'TBL-50', 'TBL-51', 'TBL-53', // произношение — tests/pronounce.test.ts
      'TBL-52', // удвоения — этот файл
    ]);
    const missing = all.filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
    expect(all.length).toBe(53);
  });
});
