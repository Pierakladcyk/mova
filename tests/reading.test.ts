/** Тексты для чтения: подсказки к каждому слову, вопросы, «найди все ошибки». */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { proofTask, readingTasks, sliceBt } from '../src/core/course/reading.ts';
import { gramKeys } from '../src/core/lexicon/gram.ts';
import type { CourseIndex, SectionData, TextsData } from '../src/core/course/types.ts';
import be from '../src/app/i18n/be.json';
import ru from '../src/app/i18n/ru.json';

const url = (p: string) => new URL(`../public/data/${p}`, import.meta.url);
const read = <T>(p: string): T | null => (existsSync(url(p)) ? (JSON.parse(readFileSync(url(p), 'utf8')) as T) : null);
const data = read<TextsData>('texts.json');
const index = read<CourseIndex>('course/index.json');
const WORD = /[\p{L}’]+(?:-[\p{L}’]+)*/gu;

describe('подписи форм', () => {
  it('имя, прыметнік, дзеяслоў, прыслоўе', () => {
    expect(gramKeys('noun', 'GS')).toEqual(['G', 'sg']);
    expect(gramKeys('adj', 'FAS')).toEqual(['A', 'f', 'sg']);
    expect(gramKeys('adj', 'PNP')).toEqual(['N', 'pl']);
    expect(gramKeys('verb', 'R3S')).toEqual(['pres', 'p3', 'sg']);
    expect(gramKeys('verb', 'PXP')).toEqual(['past', 'pl']);
    expect(gramKeys('verb', 'I2P')).toEqual(['imp', 'pl']);
    expect(gramKeys('verb', '0')).toEqual(['inf']);
    expect(gramKeys('adv', 'C')).toEqual(['comp']);
    expect(gramKeys('prep', 'P')).toEqual([]);
  });
  it('у каждой подписи есть строка на двух языках', () => {
    const all = ['N', 'G', 'D', 'A', 'I', 'L', 'V', 'sg', 'pl', 'm', 'f', 'n', 'inf', 'pres', 'past', 'fut', 'p1', 'p2', 'p3', 'imp', 'ger', 'comp', 'sup'];
    for (const k of all) {
      expect((be as Record<string, string>)[`gram.${k}`], k).toBeTruthy();
      expect((ru as Record<string, string>)[`gram.${k}`], k).toBeTruthy();
    }
  });
});

describe.skipIf(!data || !index)('тексты для чтения', () => {
  const texts = data!.texts;
  it('в каждом разделе — один текст, и он есть в оглавлении курса', () => {
    for (const s of index!.sections) {
      const mine = texts.filter((t) => t.section === s.n);
      expect(mine.length, `раздел ${s.n}`).toBe(1);
      expect(s.text?.id).toBe(mine[0]!.id);
    }
  });
  it('у каждого слова текста есть подсказка с переводом', () => {
    for (const t of texts)
      for (const l of t.lines) {
        expect(l.ru).toBeTruthy();
        for (const m of l.v.t.matchAll(WORD)) {
          const hint = l.words.find((w) => m.index >= w.at[0] && m.index < w.at[1]);
          expect(hint, `${t.id}: ${m[0]}`).toBeTruthy();
          expect(hint!.ru, `${t.id}: ${m[0]}`).toBeTruthy();
          expect((be as Record<string, string>)[`drill.pos.${hint!.pos}`], hint!.pos).toBeTruthy();
        }
      }
  });
  it('почти все слова текста уже были в уроках этого или предыдущих разделов', () => {
    const known = new Map<string, number>();
    for (const s of index!.sections) {
      const sec = read<SectionData>(`course/s${String(s.n).padStart(2, '0')}.json`)!;
      for (const w of sec.words) if (!known.has(w.id)) known.set(w.id, s.n);
    }
    for (const t of texts) {
      const late = new Set(t.lines.flatMap((l) => l.words).filter((w) => w.id && known.get(w.id)! > t.section).map((w) => w.id));
      expect(late.size, `${t.id}: ${[...late].join(', ')}`).toBeLessThanOrEqual(5);
    }
  });
  it('вопросы: три варианта, верный — первый в данных, а в задании стоит на разных местах', () => {
    const places = new Set<number>();
    for (const t of texts)
      for (let seed = 1; seed <= 5; seed++) {
        const tasks = readingTasks(t, seed);
        expect(tasks[0]!.kind).toBe('read');
        expect(tasks.length).toBe(t.questions.length + 2);
        t.questions.forEach((q, i) => {
          const d = tasks[i + 1]!;
          if (d.kind !== 'drill') throw new Error('ожидался вопрос');
          expect(d.options.length).toBe(3);
          expect(d.options[d.answer]!.bi).toEqual(q.options[0]);
          expect(d.passage?.id).toBe(t.id);
          places.add(d.answer);
        });
      }
    expect([...places].sort()).toEqual([0, 1, 2]);
  });
  it('«найди все ошибки»: испорчены ровно нужные слова, ударения не выдают ответ', () => {
    for (const t of texts) {
      const p = proofTask(t);
      if (p.kind !== 'taps') throw new Error('ожидалось taps');
      expect(p.answer.length, t.id).toBe(t.proof.wrong.length);
      expect(p.rules!.length).toBe(p.answer.length);
      expect(p.cells.every((c) => c.s.length === 0)).toBe(true);
      const right = t.proof.lines.flatMap((n) => t.lines[n]!.v.t.split(/\s+/));
      expect(p.cells.length).toBe(right.length);
      p.cells.forEach((c, i) => {
        if (p.answer.includes(i)) expect(c.t, t.id).not.toBe(right[i]);
        else expect(c.t).toBe(right[i]);
      });
      for (const i of p.answer) expect(p.can[i]).toBe(true);
      // правильные слова в разборе — с ударением, если оно есть в тексте
      for (const w of t.proof.wrong) expect(p.expected.t).toContain(w.right);
    }
  });
  it('sliceBt сохраняет ударение слова', () => {
    expect(sliceBt({ t: 'Гэта мая хата', s: [1, 8, 10] }, [9, 13])).toEqual({ t: 'хата', s: [1] });
  });
});
