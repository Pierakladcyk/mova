import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { srsPut, srsAll, eventsAdd, eventsAll, kvGet, resetAll } from '../src/app/state/db.ts';
import { applyRenames, resolveRename, type Renames } from '../src/app/state/migrate.ts';
import { newCard } from '../src/core/srs/fsrs.ts';

// в тестах IndexedDB нет — db.ts работает в памяти, логика та же
describe('перенос прогресса при переименовании карточек', () => {
  it('цепочки переименований', () => {
    expect(resolveRename({ a: 'b', b: 'c' }, 'a')).toBe('c');
    expect(resolveRename({ a: 'b' }, 'x')).toBeUndefined();
  });
  it('карточки и журнал переходят на новые id, один раз на версию', async () => {
    await resetAll();
    await srsPut([{ ...newCard('w:сьнег', 1), reps: 4 }, newCard('w:вада', 1), { ...newCard('w:сьцяна', 1), reps: 1 }, { ...newCard('w:сцяна', 1), reps: 3 }]);
    await eventsAdd([
      { ts: 1, task: 't1', card: 'w:сьнег', kind: 'input', verdict: 'correct', ctx: 'lesson' },
      { ts: 2, task: 't2', card: 'w:вада', kind: 'input', verdict: 'wrong', ctx: 'lesson' },
    ]);
    const map: Renames = { version: 'v1', cards: { 'w:сьнег': 'w:снег', 'w:сьцяна': 'w:сцяна' } };
    expect(await applyRenames(map)).toBe(2);
    const ids = (await srsAll()).map((c) => c.id).sort();
    expect(ids).toEqual(['w:вада', 'w:снег', 'w:сцяна']);
    expect((await srsAll()).find((c) => c.id === 'w:снег')?.reps).toBe(4); // прогресс сохранён
    expect((await srsAll()).find((c) => c.id === 'w:сцяна')?.reps).toBe(3); // осталась карточка, где больше повторений
    expect((await eventsAll()).map((e) => e.card)).toEqual(['w:снег', 'w:вада']);
    expect(await kvGet('renames')).toBe('v1');
    expect(await applyRenames(map)).toBe(0); // второй раз ничего не делает
  });
  it('карта в данных приложения указывает только на существующие карточки', () => {
    const r = JSON.parse(readFileSync('public/data/renames.json', 'utf8')) as Renames;
    const secs = readdirSync('public/data/course').filter((f) => /^s\d\d\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`public/data/course/${f}`, 'utf8')));
    const ids = new Set<string>(
      secs.flatMap((s) => [
        ...s.words.map((w: { id: string }) => 'w:' + w.id),
        ...[...s.gaps, ...(s.splits ?? []), ...(s.forms ?? [])].map((x: { id: string }) => 'o:' + x.id),
      ]),
    );
    // «d:…» — слово из раздела «Словарь»: у статьи с этим номером есть перевод, и карточка у неё своя, а не слова курса
    const info = JSON.parse(readFileSync('public/data/dict/info.json', 'utf8')) as { words: Record<string, { word?: string }> };
    for (const [id, x] of Object.entries(info.words)) if (!x.word) ids.add(`d:${id}`);
    for (const from of Object.keys(r.cards)) {
      expect(ids.has(from), from).toBe(false);
      expect(ids.has(resolveRename(r.cards, from)!), from).toBe(true);
    }
  });
});
