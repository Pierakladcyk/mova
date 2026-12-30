/**
 * «Слоўнік (вучоба)»: карточки слов (общие с курсом), сколько новых слов взято сегодня и последний выбранный режим.
 * kv: 'studyDay', 'studyMode', 'studyLast'. Каждая оценка сохраняется сразу: занятие можно прервать в любой момент.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Hit } from '../../core/dictionary/engine.ts';
import { dueCards, newCard, review, type Card, type Rating } from '../../core/srs/fsrs.ts';
import { isWordCard } from '../../core/srs/status.ts';
import { STUDY_MODES, verdictOf, type StudyMode } from '../../core/srs/study.ts';
import { dict } from '../dict/client.ts';
import { eventsAdd, kvGet, kvSet, srsAll, srsPut } from './db.ts';
import { sessionMinutes, today } from './profile.ts';
import { logActivity } from './progress.ts';
import type { WordMarks } from './words.ts';

export interface StudyDay {
  /** Число, к которому относится счёт. */
  d: string;
  /** Новых слов начато сегодня. */
  fresh: number;
  /** Сколько новых слов добавлено сегодня сверх обычного числа. */
  extra: number;
}
const freshDay = (): StudyDay => ({ d: today(), fresh: 0, extra: 0 });
export async function getStudyDay(): Promise<StudyDay> {
  const s = await kvGet<StudyDay>('studyDay');
  return s?.d === today() ? s : freshDay();
}
export async function addExtra(n: number): Promise<void> {
  const s = await getStudyDay();
  await kvSet('studyDay', { ...s, extra: s.extra + n });
}
/** Сколько новых слов ещё можно начать сегодня. */
export const newLeft = (day: StudyDay, perDay: number): number => Math.max(0, perDay + day.extra - day.fresh);

/** Режим занятия запоминается и подставляется в следующий раз. */
export const setMode = (m: StudyMode): Promise<void> => kvSet('studyMode', m);
export const setLast = (deck: string): Promise<void> => kvSet('studyLast', deck);
export async function getMode(): Promise<StudyMode> {
  const m = await kvGet<StudyMode>('studyMode');
  return m && STUDY_MODES.includes(m) ? m : 'be-ru';
}

export interface StudyState {
  /** Карточки слов (и слов курса, и слов словаря). */
  cards: Map<string, Card>;
  day: StudyDay;
  mode: StudyMode;
  last: string;
}
export async function loadStudy(): Promise<StudyState> {
  const [cards, day, mode, last] = await Promise.all([srsAll(), getStudyDay(), getMode(), kvGet<string>('studyLast')]);
  return { cards: new Map(cards.filter((c) => isWordCard(c.id)).map((c) => [c.id, c])), day, mode, last: last ?? 'tier-1' };
}
export function useStudy(): { state: StudyState | null; reload: () => void } {
  const [state, setState] = useState<StudyState | null>(null);
  const reload = useCallback(() => void loadStudy().then(setState), []);
  useEffect(reload, [reload]);
  return { state, reload };
}

/** Перевод слова: из уроков и тем, вписанный учеником или из большого списка словаря. */
export const ruOf = (h: Hit, notes: Record<string, string>): string[] => h.info?.ru ?? (notes[h.id] ? [notes[h.id]!] : (h.ru ?? []));

/** Слова из своих колод, которые ученик ещё не начал учить: он сам их выбрал, поэтому они идут первыми. */
export const ownNew = (marks: WordMarks, cards: Map<string, Card>, hits: Hit[]): Hit[] => {
  const own = new Set(marks.decks.flatMap((d) => d.words));
  return hits.filter((h) => own.has(h.id) && (cards.get(h.card)?.state ?? 'new') === 'new' && ruOf(h, marks.notes).length > 0);
};

/**
 * Слова колоды. «due» — все слова, которые пора повторить; «today» — они же, новые слова из своих колод, а потом
 * из последней колоды; свои колоды и избранное — из отметок ученика.
 */
export async function deckHits(id: string, marks: WordMarks, cards: Map<string, Card>, last = 'tier-1'): Promise<Hit[]> {
  if (id === 'today') {
    const [due, own, from] = await Promise.all([deckHits('due', marks, cards), dict.hits(marks.decks.flatMap((d) => d.words)), deckHits(last, marks, cards)]);
    const first = [...due, ...ownNew(marks, cards, own)];
    const have = new Set(first.map((h) => h.id));
    return [...first, ...from.filter((h) => !have.has(h.id) && (cards.get(h.card)?.state ?? 'new') === 'new')];
  }
  if (id === 'due') return dict.hits(await dict.idsOf(dueCards([...cards.values()]).map((c) => c.id)));
  if (id === 'fav') return dict.hits(marks.fav);
  const own = marks.decks.find((d) => d.id === id);
  if (own) return dict.hits(own.words);
  return dict.deck(id);
}

export interface Rated {
  card: Card;
  /** Слово начали учить этим ответом. */
  isNew: boolean;
}
/** Новое состояние карточки после оценки. Запись в базу — saveRating: экран её не ждёт. */
export function rate(old: Card | undefined, id: string, g: Rating, now = Date.now()): Rated {
  return { card: review(old ?? newCard(id, now), g, now), isNew: !old || old.state === 'new' };
}

let saving: Promise<void> = Promise.resolve();
/** Оценки пишутся по очереди: иначе два быстрых ответа испортили бы счётчик новых слов. */
export function saveRating(r: Rated, g: Rating, mode: StudyMode): Promise<void> {
  saving = saving.then(async () => {
    await srsPut([r.card]);
    await eventsAdd([
      { ts: r.card.lastReview, task: `study:${mode}`, card: r.card.id, kind: mode === 'choice' || mode === 'input' ? mode : 'flip', verdict: verdictOf(g), ctx: 'study' },
    ]);
    if (r.isNew) {
      const day = await getStudyDay();
      await kvSet('studyDay', { ...day, fresh: day.fresh + 1 });
    }
  });
  return saving;
}

/** Итог занятия: очки, минуты, серия дней. Досрочный выход тоже засчитывается, но без пяти очков за завершение. */
export async function finishStudy(o: { startedAt: number; words: number; correct: number; newWords: number; done: boolean }): Promise<{ xp: number; minutes: number }> {
  await saving;
  const now = Date.now();
  const xp = (o.done ? 5 : 0) + o.correct;
  const minutes = sessionMinutes(o.startedAt, now, o.words);
  await logActivity({ xp, minutes, startedAt: o.startedAt, now, newWords: o.newWords, day: { n: o.words, ok: o.correct, words: o.words, fresh: o.newWords } });
  return { xp, minutes };
}
