/**
 * Текст учебника 1918 г. для справочника: в свёрнутом блоке рядом с объяснением правила.
 * Источник — черновик транслитерации латинского набора (data/curated/textbook-1918-kir-draft.json).
 * Здесь исправляются только ошибки самой транслитерации на стыке частей слова; со сканом кириллического
 * издания текст не сверен — в приложении он так и помечен.
 */
const SOFT: Record<string, string> = { а: 'я', о: 'ё', у: 'ю', э: 'е' };
const C = 'бвгґджзклмнпрстфхцчш';
const ACUTE = '\u0301';

export function fixDraft(text: string): string {
  return (
    text
      .replace(/\r\n/g, '\n')
      // «haławi-é» → галав-е́, «łasi-a» → лас-я: «i» перед дефисом только показывало мягкость
      .replace(new RegExp(`([${C}])і-([аоуэ])`, 'gu'), (_, c: string, v: string) => `${c}-${SOFT[v]!}`)
      // «wierabj-a» → вераб’-я
      .replace(new RegExp(`([${C}])й-([аоуэ])`, 'gu'), (_, c: string, v: string) => `${c}’-${SOFT[v]!}`)
      // «łoj-u» → ло-ю
      .replace(new RegExp(`([аоуэыіяеёю]${ACUTE}?)й-([аоуэ])`, 'gu'), (_, c: string, v: string) => `${c}-${SOFT[v]!}`)
      // «ё» само показывает ударение
      .replace(new RegExp(`ё${ACUTE}`, 'gu'), 'ё')
      // в латинском наборе «l» местами напечатана цифрой 1: «k, 1, ł» — это к, ль, л; «s-o-1» — с-о-ль
      .replace(/, 1, л,/g, ', ль, л,')
      .replace(/-1(?=[ .,;])/g, '-ль')
      // «адз. 1.», «мн. 1.» — это «л.» (лік)
      .replace(/((?:адз|мн|м|адзіночн|множн)\.? )1\.(?! ?ас)/gu, '$1л.')
      // «v» латинского набора: внутри слова это «в», а «ІV» — римская четвёрка
      .replace(/(?<=\p{Script=Cyrillic})v(?=\p{Script=Cyrillic})/gu, 'в')
      .replace(/ІV/g, 'IV')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** Номер параграфа → текст (без строки «§ N.» в начале). */
export function buildOriginal(draft: Array<{ par: string; text_1918_draft: string }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of draft) {
    const n = /^§ (\d+)$/.exec(p.par)?.[1];
    if (n) out[n] = fixDraft(p.text_1918_draft).replace(new RegExp(`^§ ${n}\\.\\s*`), '');
  }
  return out;
}
