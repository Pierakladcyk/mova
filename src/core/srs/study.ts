/**
 * «Слоўнік (вучоба)»: из каких слов собирается занятие. Сначала то, что пора повторить, между повторениями —
 * новые слова (не больше дневного лимита). Забытое слово возвращается через несколько карточек.
 */
import { dueCards, review, type Card, type Rating } from './fsrs.ts';
import { STATUSES, statusOf, type WordStatus } from './status.ts';
import type { Verdict } from '../answer/check.ts';

export type StudyMode = 'be-ru' | 'ru-be' | 'choice' | 'input';
export const STUDY_MODES: readonly StudyMode[] = ['be-ru', 'ru-be', 'choice', 'input'];
/** Сколько разных слов в одном занятии. */
export const SESSION_WORDS = 20;
/** Через сколько карточек возвращается слово, пока оно не запомнилось. */
const COMEBACK = 4;
/** Новое слово сначала показывают с переводом, а спрашивают через столько карточек. */
const ASK_AFTER = 2;
const MAX_REPEATS = 4;

export interface StudyPlan {
  /** Карточки по порядку. */
  queue: string[];
  due: number;
  fresh: number;
  /** Ни срока, ни новых слов: повторение сверх плана. */
  extra: boolean;
}

export function planStudy(deck: string[], known: Map<string, Card>, newLeft: number, now = Date.now(), max = SESSION_WORDS): StudyPlan {
  const have = deck.map((id) => known.get(id)).filter((c) => c !== undefined);
  const due = dueCards(have, now).slice(0, max).map((c) => c.id);
  const fresh = deck.filter((id) => (known.get(id)?.state ?? 'new') === 'new').slice(0, Math.max(0, Math.min(newLeft, max - due.length)));
  if (!due.length && !fresh.length) {
    // повторить раньше срока: сначала то, что скоро забудется
    const soon = have
      .filter((c) => c.state !== 'new')
      .sort((a, b) => a.due - b.due)
      .slice(0, max)
      .map((c) => c.id);
    return { queue: soon, due: 0, fresh: 0, extra: true };
  }
  // новые слова — равномерно между повторениями
  const queue: string[] = [];
  const step = (due.length + 1) / (fresh.length + 1);
  let f = 0;
  due.forEach((id, i) => {
    while (f < fresh.length && (f + 1) * step <= i) queue.push(fresh[f++]!);
    queue.push(id);
  });
  return { queue: [...queue, ...fresh.slice(f)], due: due.length, fresh: fresh.length, extra: false };
}

/** Шаг занятия: intro — новое слово открыто вместе с переводом, ask — нужно вспомнить. */
export interface Step {
  id: string;
  kind: 'intro' | 'ask';
}

/** Очередь карточек → шаги: новые слова показываются по два-три и сразу спрашиваются. */
export function stepsOf(queue: string[], isNew: (id: string) => boolean): Step[] {
  const out: Step[] = [];
  const waiting: Array<{ id: string; at: number }> = [];
  const ask = (all: boolean) => {
    while (waiting.length && (all || waiting[0]!.at <= out.length)) out.push({ id: waiting.shift()!.id, kind: 'ask' });
  };
  for (const id of queue) {
    ask(false);
    if (isNew(id)) {
      out.push({ id, kind: 'intro' });
      waiting.push({ id, at: out.length + ASK_AFTER });
    } else out.push({ id, kind: 'ask' });
  }
  ask(true);
  return out;
}

/** Слово ещё на учебных шагах — вернуть его через несколько карточек. repeats — сколько раз оно уже возвращалось. */
export function comeBack(rest: Step[], id: string, card: Card, repeats: number): Step[] {
  if (card.state === 'review' || repeats >= MAX_REPEATS) return rest;
  const at = Math.min(COMEBACK, rest.length);
  return [...rest.slice(0, at), { id, kind: 'ask' }, ...rest.slice(at)];
}

/** Только что показанное слово сразу не спрашивают: сначала одна-две другие карточки, если они ещё есть. */
export function spread(rest: Step[], last: string): Step[] {
  const [first, ...others] = rest;
  if (!first || first.id !== last || !others.length) return rest;
  const at = Math.min(ASK_AFTER, others.length);
  return [...others.slice(0, at), first, ...others.slice(at)];
}

/** Когда слово вернётся при каждой из четырёх оценок: дни, 0 — ещё в этом занятии. */
export function nextDays(card: Card, now = Date.now()): Record<Rating, number> {
  const days = (g: Rating) => {
    const c = review(card, g, now);
    return c.state === 'review' ? Math.max(1, Math.round((c.due - now) / 86_400_000)) : 0;
  };
  return { 1: days(1), 2: days(2), 3: days(3), 4: days(4) };
}

export interface ChoiceWord {
  id: string;
  /** Само слово: перевод двойника («трус» — кролик и землетрясение) неправильным вариантом быть не может. */
  be?: string;
  ru: string[];
  pos: string;
  themes?: string[] | undefined;
}

/**
 * Варианты перевода: правильный и похожие по смыслу или хотя бы той же части речи. Перевод, который подходит
 * и к самому слову, вариантом не становится.
 */
export function choicesFor(target: ChoiceWord, pool: ChoiceWord[], rnd: () => number, n = 4): { options: string[]; answer: number } {
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/ \(.*\)$/, '').trim();
  const right = target.ru[0]!;
  const taken = new Set(target.ru.map(norm));
  const same = (w: ChoiceWord) => (w.pos === target.pos ? 2 : 0) + (w.themes?.some((t) => target.themes?.includes(t)) ? 1 : 0);
  const wrong: string[] = [];
  for (const { w } of pool
    .filter((w) => w.id !== target.id && w.ru.length)
    .map((w) => ({ w, k: same(w) + rnd() * 0.9 }))
    .sort((a, b) => b.k - a.k)) {
    if (wrong.length >= n - 1) break;
    if ((w.be && w.be === target.be) || w.ru.some((r) => taken.has(norm(r)))) continue;
    taken.add(norm(w.ru[0]!));
    wrong.push(w.ru[0]!);
  }
  const answer = Math.floor(rnd() * (wrong.length + 1));
  return { options: [...wrong.slice(0, answer), right, ...wrong.slice(answer)], answer };
}

/** Оценка → запись в журнале ответов. */
export const verdictOf = (g: Rating): Verdict => (g === 1 ? 'wrong' : g === 2 ? 'typo' : 'correct');

/** Сколько слов колоды в каждом статусе. */
export function statusCounts(deck: string[], known: Map<string, Card>): Record<WordStatus, number> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<WordStatus, number>;
  for (const id of deck) out[statusOf(known.get(id))]++;
  return out;
}
