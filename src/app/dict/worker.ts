/** Поток словаря: принимает {id, op, args}, отвечает {id, ok | error}. */
import { api, type Api } from './service.ts';

interface Msg {
  id: number;
  op: keyof Api;
  args: unknown[];
}
const scope = self as unknown as { onmessage: ((e: MessageEvent<Msg>) => void) | null; postMessage: (m: unknown) => void };
scope.onmessage = (e) => {
  const { id, op, args } = e.data;
  (api[op] as (...a: unknown[]) => Promise<unknown>)(...args).then(
    (ok) => scope.postMessage({ id, ok }),
    (err: unknown) => scope.postMessage({ id, error: String(err) }),
  );
};
