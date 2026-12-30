/**
 * Грамматическая характеристика формы: тег грамматической базы → ключи строк интерфейса `gram.*`.
 * «GS» у имени → родны склон, адзіночны лік; «PFS» у дзеяслова → прошлы час, жаноцкі род, адзіночны лік.
 */
export type GramKey =
  | 'N' | 'G' | 'D' | 'A' | 'I' | 'L' | 'V'
  | 'sg' | 'pl' | 'm' | 'f' | 'n'
  | 'inf' | 'pres' | 'past' | 'fut' | 'p1' | 'p2' | 'p3' | 'imp' | 'ger'
  | 'comp' | 'sup';

const GENDER: Record<string, GramKey[]> = { M: ['m'], F: ['f'], N: ['n'], P: [], X: [], '0': [] };
const num = (c: string): GramKey => (c === 'S' ? 'sg' : 'pl');

/** Часть речи для подписи (строки drill.pos.*). «Няма», «трэба» — слова в роли сказуемого, «мабыць» — вводные. */
export const posKey = (pos: string, ptag = ''): string => (pos !== 'other' ? pos : ptag.startsWith('W') ? 'pred' : ptag.startsWith('Z') ? 'paren' : 'other');

/** Характеристика формы. Пустой список — у слова нет форм (прыймя, злуч) или тег неизвестен. */
export function gramKeys(pos: string, tag: string): GramKey[] {
  let m: RegExpExecArray | null;
  if (pos === 'verb') {
    if (tag === '0') return ['inf'];
    if (tag === 'R') return ['pres'];
    if (tag === 'RG' || tag === 'PG') return ['ger'];
    if ((m = /^([RF])([123])([SP])$/.exec(tag))) return [m[1] === 'R' ? 'pres' : 'fut', `p${m[2] as '1' | '2' | '3'}`, num(m[3]!)];
    if ((m = /^I([123])([SP])$/.exec(tag))) return m[1] === '2' ? ['imp', num(m[2]!)] : ['imp', `p${m[1] as '1' | '3'}`, num(m[2]!)];
    if ((m = /^P([MFNX])([SP])$/.exec(tag))) return ['past', ...GENDER[m[1]!]!, num(m[2]!)];
    return [];
  }
  if (pos === 'adv') return tag === 'C' ? ['comp'] : tag === 'S' ? ['sup'] : [];
  // «дзве галавы»: форма при числах 2, 3, 4 (§ 27) — тоже Назоўны множнага
  if (tag === 'QP') return ['N', 'pl'];
  if ((m = /^([NGDAILV])([SP])$/.exec(tag))) return [m[1] as GramKey, num(m[2]!)];
  if ((m = /^([MFNPX0])([NGDAILV])([SP])$/.exec(tag))) return [m[2] as GramKey, ...GENDER[m[1]!]!, num(m[3]!)];
  return [];
}
