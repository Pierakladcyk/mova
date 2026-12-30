/**
 * Перенос прогресса при переименовании карточек. Курс перешёл на спрошчанае напісанне,
 * и id слов изменились вместе с написанием («w:сьнег» → «w:снег»). Карта переименований —
 * public/data/renames.json (сборка курса проверяет, что все новые id есть в курсе).
 *
 * Выполняется один раз на версию карты (kv 'renames'). Резервная копия хранит свою версию:
 * после восстановления старой копии (страница перезагружается) перенос выполнится снова.
 * Ничего не отправляет в сеть: файл берётся из приложения (или из кэша сервис-воркера).
 */
import { kvGet, kvSet, renameCards } from './db.ts';

export interface Renames {
  version: string;
  cards: Record<string, string>;
}

/** Конечный id с учётом цепочек (а → б → в); undefined — карточку не трогаем. */
export function resolveRename(map: Record<string, string>, id: string): string | undefined {
  let to = map[id];
  if (!to) return undefined;
  for (let i = 0; i < 10 && map[to]; i++) to = map[to]!;
  return to;
}

/** Применить карту к базе, если она ещё не применялась. Возвращает число перенесённых карточек. */
export async function applyRenames(map: Renames): Promise<number> {
  if ((await kvGet<string>('renames')) === map.version) return 0;
  const moved = await renameCards((id) => resolveRename(map.cards, id));
  await kvSet('renames', map.version);
  return moved;
}

/** Вызывается при запуске приложения. Ошибки не мешают запуску: перенос повторится в следующий раз. */
export async function migrateCards(): Promise<void> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/renames.json`);
    if (!r.ok) return;
    await applyRenames((await r.json()) as Renames);
  } catch {
    // нет файла или сети при самом первом запуске — прогресс не теряется, попробуем позже
  }
}
