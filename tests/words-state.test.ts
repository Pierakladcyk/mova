/** Личные отметки о словах: изменения сразу видны всем экранам и попадают в базу. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();
vi.mock('../src/app/state/db.ts', () => ({
  kvGet: async (k: string) => structuredClone(kv.get(k)),
  kvSet: async (k: string, v: unknown) => void kv.set(k, structuredClone(v)),
}));

describe('избранное, колоды и свои переводы', () => {
  let words: typeof import('../src/app/state/words.ts');
  beforeEach(async () => {
    kv.clear();
    vi.resetModules();
    words = await import('../src/app/state/words.ts');
  });

  it('колода «Мае словы» есть всегда', async () => {
    expect((await words.loadMarks()).decks.map((d) => d.id)).toEqual([words.MY_DECK]);
  });
  it('новая колода видна при следующем чтении, а не только после перезапуска', async () => {
    await words.loadMarks();
    const id = await words.addDeck('  Мая вёска ');
    const deck = (await words.loadMarks()).decks.find((d) => d.id === id);
    expect(deck).toEqual({ id, name: 'Мая вёска', words: [] });
    expect((kv.get('decks') as unknown[]).length).toBe(2);
  });
  it('два изменения подряд не затирают друг друга, даже если база ещё не прочитана', async () => {
    kv.set('fav', ['g1']);
    await Promise.all([words.toggleFav('g2'), words.toggleFav('g3')]);
    expect((await words.loadMarks()).fav).toEqual(['g3', 'g2', 'g1']);
    expect(kv.get('fav')).toEqual(['g3', 'g2', 'g1']);
  });
  it('повторное нажатие убирает слово, «Мае словы» удалить нельзя', async () => {
    await words.toggleInDeck(words.MY_DECK, 'g5');
    await words.toggleInDeck(words.MY_DECK, 'g5');
    await words.removeDeck(words.MY_DECK);
    expect((await words.loadMarks()).decks).toEqual([{ id: words.MY_DECK, name: '', words: [] }]);
  });
  it('пустой перевод стирает запись', async () => {
    await words.setNote('g7', ' хлеб ');
    expect((await words.loadMarks()).notes).toEqual({ g7: 'хлеб' });
    await words.setNote('g7', '  ');
    expect((await words.loadMarks()).notes).toEqual({});
  });
});
