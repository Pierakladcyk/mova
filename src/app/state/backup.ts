/**
 * Резервная копия прогресса: экспорт в файл и импорт из файла.
 * Чистые функции (без IndexedDB) — их проверяют автотесты.
 */
export const BACKUP_APP = 'mova';
/** Первые версии подписывали файл рабочим названием («busel…»): такие файлы тоже принимаем. */
const OURS = /^(?:mova|busel)(?:-|$)/;
export const BACKUP_VERSION = 1;
export const STORES = ['kv', 'srs', 'events'] as const;
export type StoreName = (typeof STORES)[number];

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  data: Record<StoreName, unknown[]>;
}

export function makeBackup(data: Partial<Record<StoreName, unknown[]>>, now = new Date()): Backup {
  const full = Object.fromEntries(STORES.map((s) => [s, data[s] ?? []])) as Record<StoreName, unknown[]>;
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data: full };
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Какой должна быть запись каждого хранилища: по этим полям база их находит. */
const ROW: Record<StoreName, (row: unknown) => boolean> = {
  kv: (r) => Array.isArray(r) && r.length === 2 && typeof r[0] === 'string',
  srs: (r) => isObject(r) && typeof r.id === 'string' && typeof r.due === 'number',
  events: (r) => isObject(r) && (r.id === undefined || typeof r.id === 'number'),
};

/** Проверяет файл резервной копии. Возвращает данные или текст ошибки (для журнала, не для пользователя). */
export function parseBackup(text: string): { ok: true; backup: Backup } | { ok: false; error: string } {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not json' };
  }
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'not an object' };
  const b = obj as Partial<Backup>;
  if (typeof b.app !== 'string' || !OURS.test(b.app)) return { ok: false, error: 'wrong app' };
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) return { ok: false, error: 'unsupported version' };
  if (!b.data || typeof b.data !== 'object') return { ok: false, error: 'no data' };
  for (const s of STORES) {
    const arr = (b.data as Record<string, unknown>)[s];
    if (arr !== undefined && !Array.isArray(arr)) return { ok: false, error: `store ${s} is not an array` };
    const bad = (arr as unknown[] | undefined)?.findIndex((r) => !ROW[s](r)) ?? -1;
    if (bad >= 0) return { ok: false, error: `store ${s}: row ${bad} is damaged` };
  }
  const at = new Date(b.exportedAt ?? Date.now());
  return { ok: true, backup: makeBackup(b.data as Partial<Record<StoreName, unknown[]>>, Number.isNaN(at.getTime()) ? new Date() : at) };
}

export const downloadJson = (filename: string, data: unknown): void => downloadFile(filename, JSON.stringify(data, null, 1), 'application/json');

/** Сохранение файла из браузера на устройство. */
export function downloadFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
