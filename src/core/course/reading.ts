/**
 * Чтение: текст раздела с подсказками, вопросы на понимание и «найди все ошибки» в этом же тексте.
 * Оценка за чтение не влияет на уроки и повторения: слова текста уже есть в курсе.
 */
import type { Bt, ReadingText } from './types.ts';
import { rng, shuffle, splitBt, type Task } from './generate.ts';

/** Кусок текста со своими ударениями. */
export const sliceBt = (b: Bt, [from, to]: [number, number]): Bt => ({ t: b.t.slice(from, to), s: b.s.filter((i) => i >= from && i < to).map((i) => i - from) });

/** Слово целиком: соседние символы — не буквы и не апостроф. */
const wordAt = (text: string, word: string): number => {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (!/[\p{L}’]/u.test(text[i - 1] ?? ' ') && !/[\p{L}’]/u.test(text[i + word.length] ?? ' ')) return i;
  }
  return -1;
};

/** «Найди все ошибки»: несколько строк текста, в которых испорчены слова из proof. Ударения сняты — иначе они выдавали бы ответ. */
export function proofTask(text: ReadingText): Task {
  const cells: Bt[] = [];
  const answer: number[] = [];
  const rules: string[] = [];
  const right: Bt[] = [];
  for (const n of text.proof.lines) {
    const { v } = text.lines[n]!;
    for (const cell of splitBt(v)) {
      const bad = text.proof.wrong.find((w) => wordAt(cell.t, w.right) >= 0);
      if (!bad) {
        cells.push({ t: cell.t, s: [] });
        continue;
      }
      const at = wordAt(cell.t, bad.right);
      answer.push(cells.length);
      rules.push(bad.rule);
      right.push({ t: bad.right, s: cell.s.map((i) => i - at) });
      cells.push({ t: cell.t.slice(0, at) + bad.wrong + cell.t.slice(at + bad.right.length), s: [] });
    }
  }
  const expected: Bt = { t: '', s: [] };
  for (const w of right) {
    if (expected.t) expected.t += ', ';
    expected.s.push(...w.s.map((i) => i + expected.t.length));
    expected.t += w.t;
  }
  return {
    id: `${text.id}-proof`,
    kind: 'taps',
    mode: 'proof',
    cells,
    can: cells.map((c) => /\p{L}/u.test(c.t)),
    answer,
    rules,
    expected,
    ru: text.proof.lines.map((n) => text.lines[n]!.ru).join(' '),
  };
}

export function readingTasks(text: ReadingText, seed: number): Task[] {
  const r = rng(seed);
  return [
    { id: text.id, kind: 'read', text },
    ...text.questions.map((q, i): Task => {
      const order = shuffle(q.options.map((_, k) => k), r);
      return { id: `${text.id}-q${i + 1}`, kind: 'drill', drill: 'read', prompt: 'read.question', q: q.q, passage: text, options: order.map((k) => ({ bi: q.options[k]! })), answer: order.indexOf(0) };
    }),
    proofTask(text),
  ];
}
