/**
 * Личные отметки о словах словаря: избранное, свои колоды, свои переводы (kv: 'fav', 'decks', 'notes').
 * Слова хранятся номерами статей. Изменения сразу видны на всех экранах.
 */
import { useEffect, useState } from 'react';
import { kvGet, kvSet } from './db.ts';

export interface OwnDeck {
  id: string;
  /** Пусто у колоды «Мае словы»: её название переводится вместе с интерфейсом. */
  name: string;
  words: string[];
}
export interface WordMarks {
  fav: string[];
  decks: OwnDeck[];
  /** Свой перевод: статья → текст. */
  notes: Record<string, string>;
}
export const MY_DECK = 'my';
const EMPTY: WordMarks = { fav: [], decks: [{ id: MY_DECK, name: '', words: [] }], notes: {} };

let state: WordMarks | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(m: WordMarks) => void>();

/** Отметки на эту минуту: из базы они читаются один раз, дальше все изменения идут через change(). */
export async function loadMarks(): Promise<WordMarks> {
  loading ??= Promise.all([kvGet<string[]>('fav'), kvGet<OwnDeck[]>('decks'), kvGet<Record<string, string>>('notes')]).then(([fav, decks, notes]) => {
    const own = decks?.length ? decks : EMPTY.decks;
    state = { fav: fav ?? [], decks: own.some((d) => d.id === MY_DECK) ? own : [...EMPTY.decks, ...own], notes: notes ?? {} };
  });
  await loading;
  return state!;
}

async function change(patch: (m: WordMarks) => Partial<WordMarks>): Promise<void> {
  await loadMarks();
  // state берётся после ожидания: два изменения подряд не затирают друг друга
  const old = state!;
  const p = patch(old);
  state = { ...old, ...p };
  for (const k of ['fav', 'decks', 'notes'] as const) if (p[k]) await kvSet(k, p[k]);
  for (const f of listeners) f(state);
}

export function useMarks(): WordMarks | null {
  const [m, setM] = useState<WordMarks | null>(state);
  useEffect(() => {
    let alive = true;
    const on = (x: WordMarks) => alive && setM(x);
    listeners.add(on);
    void loadMarks().then(on);
    return () => {
      alive = false;
      listeners.delete(on);
    };
  }, []);
  return m;
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [id, ...list]);

export const toggleFav = (id: string) => change((m) => ({ fav: toggle(m.fav, id) }));
export const toggleInDeck = (deck: string, id: string) => change((m) => ({ decks: m.decks.map((d) => (d.id === deck ? { ...d, words: toggle(d.words, id) } : d)) }));
export const removeEverywhere = (id: string) => change((m) => ({ decks: m.decks.map((d) => ({ ...d, words: d.words.filter((x) => x !== id) })) }));
export const setNote = (id: string, text: string) =>
  change((m) => {
    const notes = { ...m.notes };
    if (text.trim()) notes[id] = text.trim().slice(0, 120);
    else delete notes[id];
    return { notes };
  });
export const addDeck = async (name: string): Promise<string> => {
  const id = `own${Date.now().toString(36)}`;
  await change((m) => ({ decks: [...m.decks, { id, name: name.trim().slice(0, 60), words: [] }] }));
  return id;
};
export const renameDeck = (id: string, name: string) => change((m) => ({ decks: m.decks.map((d) => (d.id === id ? { ...d, name: name.trim().slice(0, 60) } : d)) }));
export const removeDeck = (id: string) => change((m) => ({ decks: m.decks.filter((d) => d.id !== id || d.id === MY_DECK) }));
