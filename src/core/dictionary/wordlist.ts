import { canon, BE_LOWER, APOSTROPHE } from '../text/normalize.ts';

/** Одна запись словаря = одна строка wordlist.txt (группа форм с общей основой). */
export interface DictGroup {
  /** Номер строки в wordlist.txt (1…N) — ссылка на источник. */
  line: number;
  /** Первое слово строки (базовая форма записи). */
  base: string;
  /** Все формы строки, включая базовую, в канонической форме (NFC, апостроф ’). */
  forms: string[];
}

export interface ParseIssue {
  line: number;
  kind: 'empty_line' | 'empty_form' | 'bad_char' | 'duplicate_form_in_line' | 'trailing_space';
  detail: string;
}

export interface ParseResult {
  groups: DictGroup[];
  issues: ParseIssue[];
  apostrophesNormalized: number;
}

const ALLOWED = new RegExp(`^[${BE_LOWER}${BE_LOWER.toUpperCase()}${APOSTROPHE}\\-]+$`);

/** Разбор всего файла. Ничего не выбрасывается молча: проблемы попадают в issues. */
export function parseWordlist(text: string): ParseResult {
  const groups: DictGroup[] = [];
  const issues: ParseIssue[] = [];
  let apostrophesNormalized = 0;
  const lines = text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  lines.forEach((raw, i) => {
    const line = i + 1;
    if (raw.trim() === '') {
      issues.push({ line, kind: 'empty_line', detail: '' });
      return;
    }
    if (/\s$/.test(raw)) issues.push({ line, kind: 'trailing_space', detail: raw.slice(-10) });
    const parts = raw.split(', ');
    const forms: string[] = [];
    const seen = new Set<string>();
    for (const p of parts) {
      if (p === '') {
        issues.push({ line, kind: 'empty_form', detail: raw.slice(0, 60) });
        continue;
      }
      const c = canon(p);
      if (c !== p.normalize('NFC')) apostrophesNormalized++;
      if (!ALLOWED.test(c)) issues.push({ line, kind: 'bad_char', detail: c });
      if (seen.has(c)) {
        issues.push({ line, kind: 'duplicate_form_in_line', detail: c });
        continue;
      }
      seen.add(c);
      forms.push(c);
    }
    if (forms.length === 0) return;
    groups.push({ line, base: forms[0]!, forms });
  });
  return { groups, issues, apostrophesNormalized };
}

/** Индекс: ключ формы (нижний регистр) → номера строк. */
export function buildFormIndex(groups: DictGroup[]): Map<string, number[]> {
  const idx = new Map<string, number[]>();
  for (const g of groups) {
    for (const f of g.forms) {
      const k = f.toLowerCase();
      const arr = idx.get(k);
      if (arr) {
        if (arr[arr.length - 1] !== g.line) arr.push(g.line);
      } else idx.set(k, [g.line]);
    }
  }
  return idx;
}
