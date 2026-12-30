/**
 * Локальная база IndexedDB. Хранилища:
 *  kv      — настройки, профиль, серия дней (ключ → значение)
 *  srs     — карточки интервальных повторений
 *  events  — журнал ответов
 * Если IndexedDB недоступна (приватный режим и т. п.), работаем в памяти — приложение не ломается.
 */
import { openDB, type IDBPDatabase } from 'idb';
import { STORES, type StoreName, makeBackup, type Backup } from './backup.ts';
import type { Card } from '../../core/srs/fsrs.ts';
import type { AnswerEvent } from '../../core/srs/session.ts';

const DB_NAME = 'busel';
// v2: хранилище сообщений об ошибках удалено (сообщения идут на GitHub автора)
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase | null> | null = null;
const memory: Record<StoreName, Map<IDBValidKey, unknown>> = {
  kv: new Map(), srs: new Map(), events: new Map(),
};

function db(): Promise<IDBPDatabase | null> {
  if (!dbPromise) {
    // без IndexedDB (отключена в браузере и т. п.) openDB падает сразу, а не через Promise — работаем в памяти
    if (typeof indexedDB === 'undefined') return (dbPromise = Promise.resolve(null));
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (d.objectStoreNames.contains('reports')) d.deleteObjectStore('reports');
        if (!d.objectStoreNames.contains('srs')) d.createObjectStore('srs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('events')) d.createObjectStore('events', { keyPath: 'id', autoIncrement: true });
      },
    }).catch(() => null);
  }
  return dbPromise;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  if (!d) return memory.kv.get(key) as T | undefined;
  return (await d.get('kv', key)) as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  if (!d) {
    memory.kv.set(key, value);
    return;
  }
  await d.put('kv', value, key);
}

/** Все данные для резервной копии. У kv ключи хранятся отдельно, поэтому сохраняем пары [ключ, значение]. */
export async function exportAll(): Promise<Backup> {
  const d = await db();
  const data: Partial<Record<StoreName, unknown[]>> = {};
  for (const s of STORES) {
    if (!d) data[s] = s === 'kv' ? [...memory.kv.entries()] : [...memory[s].values()];
    else if (s === 'kv') {
      const keys = await d.getAllKeys('kv');
      const vals = await d.getAll('kv');
      data[s] = keys.map((k, i) => [k, vals[i]]);
    } else data[s] = await d.getAll(s);
  }
  return makeBackup(data);
}

/** Заменить прогресс данными из файла. Всё или ничего: если запись не удалась, прежний прогресс остаётся. */
export async function importAll(b: Backup): Promise<void> {
  const d = await db();
  if (!d) {
    for (const s of STORES) {
      memory[s].clear();
      b.data[s].forEach((r, i) => (s === 'kv' ? memory.kv.set((r as [string, unknown])[0], (r as [string, unknown])[1]) : memory[s].set(i + 1, r)));
    }
    return;
  }
  const tx = d.transaction(STORES, 'readwrite');
  try {
    for (const s of STORES) {
      const store = tx.objectStore(s);
      await store.clear();
      for (const r of b.data[s]) {
        if (s === 'kv') await store.put((r as [string, unknown])[1], (r as [string, unknown])[0]);
        else await store.put(r);
      }
    }
    await tx.done;
  } catch (e) {
    // отменённая транзакция тоже завершается ошибкой — её уже передаём дальше
    tx.done.catch(() => undefined);
    try {
      tx.abort();
    } catch {
      /* уже отменена */
    }
    throw e;
  }
}

export async function resetAll(): Promise<void> {
  const d = await db();
  for (const s of STORES) {
    memory[s].clear();
    if (d) await d.clear(s);
  }
}

// ---------- интервальные повторения и журнал ответов ----------
export async function srsAll(): Promise<Card[]> {
  const d = await db();
  if (!d) return [...memory.srs.values()] as Card[];
  return (await d.getAll('srs')) as Card[];
}

export async function srsPut(cards: Card[]): Promise<void> {
  const d = await db();
  if (!d) {
    for (const c of cards) memory.srs.set(c.id, c);
    return;
  }
  const tx = d.transaction('srs', 'readwrite');
  for (const c of cards) await tx.store.put(c);
  await tx.done;
}

export async function eventsAdd(evs: AnswerEvent[]): Promise<void> {
  const d = await db();
  if (!d) {
    for (const e of evs) memory.events.set(memory.events.size + 1, { ...e, id: memory.events.size + 1 });
    return;
  }
  const tx = d.transaction('events', 'readwrite');
  for (const e of evs) await tx.store.add(e);
  await tx.done;
}

export async function eventsAll(): Promise<AnswerEvent[]> {
  const d = await db();
  if (!d) return [...memory.events.values()] as AnswerEvent[];
  return (await d.getAll('events')) as AnswerEvent[];
}

/**
 * Переименовать карточки в повторениях и в журнале ответов (одной транзакцией).
 * rename(id) → новый id или undefined. Если карточка с новым id уже есть, остаётся та, где больше повторений.
 * Возвращает число перенесённых карточек.
 */
export async function renameCards(rename: (id: string) => string | undefined): Promise<number> {
  const d = await db();
  let moved = 0;
  if (!d) {
    for (const c of [...memory.srs.values()] as Card[]) {
      const to = rename(c.id);
      if (!to) continue;
      const other = memory.srs.get(to) as Card | undefined;
      memory.srs.delete(c.id);
      if (!other || c.reps > other.reps) memory.srs.set(to, { ...c, id: to });
      moved++;
    }
    for (const [k, e] of memory.events) {
      const ev = e as AnswerEvent;
      const to = ev.card ? rename(ev.card) : undefined;
      if (to) memory.events.set(k, { ...ev, card: to });
    }
    return moved;
  }
  const tx = d.transaction(['srs', 'events'], 'readwrite');
  const srs = tx.objectStore('srs');
  for (const c of (await srs.getAll()) as Card[]) {
    const to = rename(c.id);
    if (!to) continue;
    const other = (await srs.get(to)) as Card | undefined;
    await srs.delete(c.id);
    if (!other || c.reps > other.reps) await srs.put({ ...c, id: to });
    moved++;
  }
  let cur = await tx.objectStore('events').openCursor();
  while (cur) {
    const ev = cur.value as AnswerEvent;
    const to = ev.card ? rename(ev.card) : undefined;
    if (to) await cur.update({ ...ev, card: to });
    cur = await cur.continue();
  }
  await tx.done;
  return moved;
}
