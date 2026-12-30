/**
 * Словарь для экранов: запросы уходят в отдельный поток, чтобы поиск не тормозил интерфейс.
 * Если потоки недоступны, тот же код работает на странице.
 */
import { useEffect, useState } from 'react';
import type { Api, CardData, DictStats } from './service.ts';

export type { CardData, DictStats, Example, ThemeInfo, Tip, Variant } from './service.ts';

let worker: Worker | null = null;
let direct: Promise<Api> | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void; op: keyof Api; args: unknown[] }>();

const loadDirect = () => (direct ??= import('./service.ts').then((m) => m.api));

function start(): Worker | null {
  if (worker || direct) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.no(new Error(e.data.error));
      else w.ok(e.data.ok);
    };
    worker.onerror = () => {
      // поток не запустился: отвечаем на те же запросы на странице
      worker?.terminate();
      worker = null;
      const rest = [...waiting.values()];
      waiting.clear();
      void loadDirect().then(async (api) => {
        await api.init(dataUrl());
        for (const w of rest) (api[w.op] as (...a: unknown[]) => Promise<unknown>)(...w.args).then(w.ok, w.no);
      });
    };
  } catch {
    worker = null;
    void loadDirect();
  }
  return worker;
}

const dataUrl = () => new URL(`${import.meta.env.BASE_URL}data/dict/`, document.baseURI).href;

function call<K extends keyof Api>(op: K, ...args: Parameters<Api[K]>): ReturnType<Api[K]> {
  const w = start();
  if (!w) return loadDirect().then((api) => (api[op] as (...a: unknown[]) => unknown)(...args)) as ReturnType<Api[K]>;
  return new Promise((ok, no) => {
    const id = ++seq;
    waiting.set(id, { ok: ok as (v: unknown) => void, no, op, args });
    w.postMessage({ id, op, args });
  }) as ReturnType<Api[K]>;
}

let ready: Promise<DictStats> | null = null;
/** Загружает словарь (один раз) и отдаёт сведения о нём. */
export function loadDict(): Promise<DictStats> {
  ready ??= call('init', dataUrl());
  ready.catch(() => (ready = null));
  return ready;
}
const after = <K extends keyof Api>(op: K) => async (...args: Parameters<Api[K]>): Promise<Awaited<ReturnType<Api[K]>>> => {
  await loadDict();
  return (await call(op, ...args)) as Awaited<ReturnType<Api[K]>>;
};
export const dict = { search: after('search'), lookup: after('lookup'), tip: after('tip'), hits: after('hits'), idsOf: after('idsOf'), words: after('words'), card: after('card'), deck: after('deck'), deckSizes: after('deckSizes'), same: after('same'), alsoMeans: after('alsoMeans') };

export function useDictStats(): { stats?: DictStats; error?: string } {
  const [state, setState] = useState<{ stats?: DictStats; error?: string }>({});
  useEffect(() => {
    let alive = true;
    loadDict().then(
      (stats) => alive && setState({ stats }),
      (e: unknown) => alive && setState({ error: String(e) }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function useWordCard(id: string): { data?: CardData | null; error?: string } {
  const [state, setState] = useState<{ id: string; data?: CardData | null; error?: string }>({ id });
  useEffect(() => {
    let alive = true;
    dict.card(id).then(
      (data) => alive && setState({ id, data }),
      (e: unknown) => alive && setState({ id, error: String(e) }),
    );
    return () => {
      alive = false;
    };
  }, [id]);
  return state.id === id ? state : {};
}
