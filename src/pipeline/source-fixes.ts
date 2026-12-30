/**
 * Описки грамматической базы: форма настоящая, а помета при ней чужая — «месным» как Вінавальны, «прасадзілі» как ніякі
 * род. Правила для целых групп — здесь, отдельные слова — в data/curated/dict-forms.txt:
 *   = g1157968 слово : форма -ТЭГ +ТЭГ; форма +ТЭГ/ударение
 * «-» снимает помету (форма без помет из статьи уходит), «+» добавляет, «+?» — форма остаётся, но без пометы.
 * После слова может стоять новый тег всего слова: = g1313792 Кузьма [NPAPNM2]
 * Статьи g… правит сборщик (assemble-lexemes.ts), статьи w… — те, что он составил сам, — build-dict.ts.
 */
export interface SourceForm { form: string; tag: string; stress: string; rule: string }
export interface FormFix { form: string; drop: string[]; add: Array<{ tag: string; stress: string }> }
export interface WordFix { word: string; at: string; ptag?: string; forms: FormFix[] }

/** Строки «= номер слово : …». Ошибки — строки, которые не удалось понять. */
export function parseFixes(text: string, file = 'dict-forms.txt'): { fixes: Map<string, WordFix>; errors: string[] } {
  const fixes = new Map<string, WordFix>();
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line.startsWith('=')) return;
    const at = `${file}:${n + 1}`;
    const m = /^=\s*([gw]\d+)\s+([\p{L}’]+)(?:\s+\[(\w+)\])?\s*(?::\s*(.+))?$/u.exec(line);
    const forms = (m?.[4] ?? '').split(';').filter((part) => part.trim()).map((part): FormFix | null => {
      const [form, ...marks] = part.trim().split(/\s+/);
      if (!form || !marks.length || !marks.every((x) => /^(-\w+|\+(\?|\w+(\/\d+)?))$/.test(x))) return null;
      return {
        form,
        drop: marks.filter((x) => x[0] === '-').map((x) => x.slice(1)),
        add: marks.filter((x) => x[0] === '+').map((x) => ({ tag: x.slice(1).split('/')[0]!, stress: x.split('/')[1] ?? '' })),
      };
    });
    if (!m || (!forms.length && !m[3]) || forms.some((x) => !x)) errors.push(`${at}: не понял «${line}»`);
    else fixes.set(m[1]!, { word: m[2]!, at, ...(m[3] ? { ptag: m[3] } : {}), forms: forms as FormFix[] });
  });
  return { fixes, errors };
}

/** Прошлы час по окончанию: -ла — жаночы і ніякі, -ло — ніякі, -лі — множны, остальное — мужчынскі. */
function pastFits(form: string, tag: string): boolean {
  const e = form.replace(/(ся|сь)$/, '').slice(-2);
  if (tag === 'PFS') return e === 'ла';
  if (tag === 'PNS') return e === 'ла' || e === 'ло';
  if (tag === 'PXP') return e === 'лі';
  return tag !== 'PMS' || !['ла', 'ло', 'лі'].includes(e);
}
const lastVowelStressed = (x: SourceForm): boolean => Number(x.stress) === [...x.form.replace(/(ся|сь)$/, '')].filter((c) => 'аеёіоуыэюя'.includes(c)).length;

/** Исправляет пометы, которые противоречат самому окончанию. */
export function fixTags(ptag: string, items: readonly SourceForm[]): SourceForm[] {
  if (ptag[0] === 'V') {
    if (items.every((x) => pastFits(x.form, x.tag))) return [...items];
    const out = items.filter((x) => pastFits(x.form, x.tag));
    const all = [...new Map(items.map((x) => [`${x.form}/${x.stress}`, x])).values()];
    const lack = (tag: string, fits: (x: SourceForm) => boolean) => {
      if (!out.some((x) => x.tag === tag)) out.push(...all.filter((x) => /^P[MFNX][SP]$/.test(x.tag) && fits(x)).map((x) => ({ ...x, tag })));
    };
    const ends = (x: SourceForm, e: string) => x.form.replace(/(ся|сь)$/, '').endsWith(e);
    lack('PFS', (x) => ends(x, 'ла'));
    // под ударением у ніякага своё окончание: брала́ — брало́
    lack('PNS', (x) => ends(x, 'ла') && !lastVowelStressed(x));
    lack('PXP', (x) => ends(x, 'лі'));
    return out;
  }
  // «кіназал → кіназаль»: Творны «кіназалам» превратился в «кіназалям», а это Давальны множнага; Творны — «кіназалем»
  if (/^N....[MN]1$/.test(ptag)) return items.filter((x) => !(x.rule === 'l' && x.tag === 'IS' && x.form.endsWith('лям')));
  return [...items];
}

/** Правки отдельного слова. `same` сравнивает написание словаря с упрощённым написанием списка. */
export function applyFix(items: readonly SourceForm[], fix: WordFix, same: (form: string, listed: string) => boolean): { items: SourceForm[]; errors: string[] } {
  let out = [...items];
  const errors: string[] = [];
  for (const { form, drop, add } of fix.forms) {
    const mine = out.filter((x) => same(x.form, form));
    if (!mine.length) {
      errors.push(`${fix.at}: у слова «${fix.word}» нет формы «${form}»`);
      continue;
    }
    for (const tag of drop) if (!mine.some((x) => x.tag === tag)) errors.push(`${fix.at}: у формы «${form}» нет пометы ${tag} — удалите правку`);
    out = out.filter((x) => !(same(x.form, form) && drop.includes(x.tag)));
    for (const { tag, stress } of add) {
      const like = mine.find((x) => x.stress === stress) ?? mine[0]!;
      out.push({ ...like, tag, stress: tag === '?' ? '' : stress || like.stress });
    }
  }
  return { items: out, errors };
}
