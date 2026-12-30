/** Простой роутер на хеше (#/home): работает офлайн и при открытии файла из любой папки. */
import { useEffect, useState } from 'react';
import { smooth } from './ui/transition.ts';

export type Route = { name: string; param?: string };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { name: parts[0] ?? 'home', ...(parts[1] ? { param: decodeURIComponent(parts[1]) } : {}) };
}

export function go(path: string): void {
  window.location.hash = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () =>
      smooth(() => {
        setRoute(parseHash(window.location.hash));
        window.scrollTo(0, 0);
      });
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
