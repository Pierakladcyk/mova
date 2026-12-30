/**
 * Русские переводы всех слов: data/curated/translations/*.txt → строки в порядке статей words.json.
 * У слов уроков и тем перевод берётся из их собственных списков (dict-info.ts), здесь он не нужен.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';

export interface RuList {
  /** Номер статьи → слово и перевод; «?» — слово есть, а надёжного перевода нет. */
  byId: Map<string, { lemma: string; ru: string }>;
  errors: string[];
}

const PLAIN = /^[-«]?[А-Яа-яЁё][А-Яа-яЁё \-–(),.:;!«»/’0-9]*$/;

/** Ошибка в записи перевода или пустая строка, если всё в порядке. */
export function ruFault(ru: string): string {
  if (ru === '?') return '';
  if (!PLAIN.test(ru)) return 'лишние знаки';
  for (const x of ru.split('/')) {
    if (!x || x !== x.trim()) return 'пустой вариант или лишний пробел';
    if ((x.match(/\(/g) ?? []).length !== (x.match(/\)/g) ?? []).length) return 'незакрытая скобка';
  }
  return new Set(ru.split('/')).size === ru.split('/').length ? '' : 'вариант повторяется';
}

export function parseRu(text: string, file: string, into: RuList): void {
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line || line.startsWith('#')) return;
    const at = `${file}:${i + 1}`;
    const [ids, lemma, ru, ...rest] = line.split('\t');
    if (!ids || !lemma || !ru || rest.length) return void into.errors.push(`${at}: нужны три поля через табуляцию`);
    const fault = ruFault(ru);
    if (fault) into.errors.push(`${at}: «${lemma}» = «${ru}» — ${fault}`);
    for (const id of ids.split(',')) {
      if (into.byId.has(id)) into.errors.push(`${at}: статья ${id} («${lemma}») уже переведена`);
      into.byId.set(id, { lemma, ru });
    }
  });
}

export function readRu(dir = resolve(P.curated, 'translations')): RuList {
  const list: RuList = { byId: new Map(), errors: [] };
  if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (f.endsWith('.txt')) parseRu(readFileSync(resolve(dir, f), 'utf8'), f, list);
  return list;
}

/**
 * Строки для ru.json. Перевод «чужого» номера — ошибка: значит, словарь пересобран, а список переводов от прежней сборки.
 * known — статьи, у которых перевод уже есть в уроках и темах.
 */
export function ruLines(rows: ReadonlyArray<{ id: string; lemma: string }>, list: RuList, known: (id: string) => boolean): { lines: string[]; translated: number; unknown: number; errors: string[] } {
  const errors = [...list.errors];
  const used = new Set<string>();
  let translated = 0;
  let unknown = 0;
  const lines = rows.map(({ id, lemma }) => {
    const x = list.byId.get(id);
    if (!x) return '';
    used.add(id);
    if (x.lemma !== lemma) errors.push(`перевод статьи ${id} записан к слову «${x.lemma}», а в словаре это «${lemma}»`);
    if (known(id)) return '';
    if (x.ru === '?') {
      unknown++;
      return '';
    }
    translated++;
    return x.ru;
  });
  for (const [id, x] of list.byId) if (!used.has(id)) errors.push(`перевод «${x.lemma}» — статьи ${id} в словаре нет`);
  return { lines, translated, unknown, errors };
}
