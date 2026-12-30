/**
 * Локализация: беларусский и русский интерфейс, плюс «двуязычный» режим (задание по-беларусски,
 * под ним мелко по-русски). Переключение мгновенное — язык берётся из настроек.
 * Учебный материал (слова, формы, ответы) всегда беларусский и через этот модуль не переводится.
 */
import { Fragment, type ReactNode } from 'react';
import beStrings from './be.json';
import ruStrings from './ru.json';
import { useSettings } from '../state/settings.tsx';
import { BeText } from '../ui/Word.tsx';

export type Key = keyof typeof beStrings;
type Lang = 'be' | 'ru';
const TABLES: Record<Lang, Record<string, string>> = { be: beStrings, ru: ruStrings };

export type Params = Record<string, string | number>;

export function format(s: string, params?: Params): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Формы числа для беларусского и русского: 1 дзень, 2 дні, 5 дзён. */
export function pluralForm(n: number): 'one' | 'few' | 'many' {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (b === 1 && a !== 11) return 'one';
  if (b >= 2 && b <= 4 && (a < 12 || a > 14)) return 'few';
  return 'many';
}

export function translate(lang: Lang, key: string, params?: Params): string {
  return format(TABLES[lang][key] ?? TABLES.be[key] ?? key, params);
}

export function useT() {
  const { settings } = useSettings();
  const mode = settings.uiLang;
  const lang: Lang = mode === 'ru' ? 'ru' : 'be';
  const t = (key: Key | string, params?: Params) => translate(lang, key, params);
  const plural = (base: string, n: number, params?: Params) => translate(lang, `${base}.${pluralForm(n)}`, { n, ...params });
  return { t, plural, lang, mode };
}

/** Строка интерфейса: по-беларусски — с ударениями (если включены), по-русски — как есть. */
export function T({ k, params, lang: force }: { k: Key | string; params?: Params; lang?: Lang }) {
  const { lang } = useT();
  const l = force ?? lang;
  const text = translate(l, k, params);
  // один элемент на строку: иначе во flex-контейнере слова с ударением разъезжаются
  return (
    <span className="t" lang={l}>
      {l === 'be' ? <BeText text={text} kind="ui" /> : text}
    </span>
  );
}

/** Строка, внутри которой стоит элемент: русское слово в беларусской фразе или учебное слово со своим ударением. */
export function TWith({ k, parts, lang: force }: { k: Key | string; parts: Record<string, ReactNode>; lang?: Lang }) {
  const { lang: ui } = useT();
  const lang = force ?? ui;
  return (
    <span className="t" lang={lang}>
      {translate(lang, k)
        .split(/(\{\w+\})/)
        .map((p, i) => (
          <Fragment key={i}>{i % 2 ? parts[p.slice(1, -1)] : lang === 'be' ? <BeText text={p} kind="ui" /> : p}</Fragment>
        ))}
    </span>
  );
}

/** Строка с числом: 1 дзень / 2 дні / 5 дзён. */
export function TPlural({ base, n, params }: { base: string; n: number; params?: Params }) {
  return <T k={`${base}.${pluralForm(n)}`} params={{ n, ...params }} />;
}

/** Формулировка задания: в двуязычном режиме под беларусской строкой — мелко русская. */
export function TPrompt({ k, params, lang: force }: { k: Key | string; params?: Params; lang?: Lang }) {
  const { mode } = useT();
  const l: Lang = force ?? (mode === 'ru' ? 'ru' : 'be');
  return (
    <span className="prompt">
      <T k={k} params={params} lang={l} />
      {mode === 'bi' && l === 'be' && (
        <small className="prompt-ru" lang="ru">
          {translate('ru', k, params)}
        </small>
      )}
    </span>
  );
}
