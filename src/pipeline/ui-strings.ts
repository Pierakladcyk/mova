/** Беларусские строки интерфейса (без побочных эффектов — для сборки ударений и тестов). */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ROOT } from './paths.ts';

export function uiWords(text: string): string[] {
  return (text.replace(/\{[^}]*\}/g, ' ').match(/[\p{Script=Cyrillic}’]+/gu) ?? []).map((w) => w.toLowerCase());
}

/** Название и описание приложения из манифеста PWA (vite.config.ts) — одно место для обоих текстов. */
export function manifestStrings(): string[] {
  const cfg = readFileSync(resolve(ROOT, 'vite.config.ts'), 'utf8');
  const get = (k: string) => new RegExp(`\\b${k}: '([^']+)'`).exec(cfg)?.[1];
  const out = [get('name'), get('description')].filter((x): x is string => !!x);
  if (out.length !== 2) throw new Error('vite.config.ts: не найдены name/description манифеста');
  return out;
}

/** Названия тем словаря: строки «@ id | па-беларуску | по-русски» в списках переводов. */
export function themeNames(): string[] {
  const dir = resolve(P.curated, 'dict');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .flatMap((f) => [...readFileSync(resolve(dir, f), 'utf8').matchAll(/^@[^|\n]*\|([^|\n]+)\|/gm)].map((m) => m[1]!.trim()));
}

/** Все беларусские строки интерфейса: локаль, названия разделов курса и тем словаря, манифест приложения. */
export function allBeStrings(): string[] {
  const be = JSON.parse(readFileSync(resolve(ROOT, 'src/app/i18n/be.json'), 'utf8')) as Record<string, string>;
  const course = JSON.parse(readFileSync(resolve(P.curated, 'course.json'), 'utf8')) as { sections: Array<{ be: string }> };
  return [...Object.values(be), ...course.sections.map((s) => s.be), ...new Set(themeNames()), ...manifestStrings()];
}
