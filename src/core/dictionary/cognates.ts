/**
 * Закономерные соответствия: беларусское слово, которое отличается от русского перевода только правилами
 * (тихий — ціхі, вода — вада, щётка — шчотка). Такие слова запоминаются быстрее всего, из них собраны колоды.
 * Ничего не подбирается «на слух»: слово попадает в колоду, только если его целиком можно получить из русского
 * заменами из таблицы.
 */
export const CORR = ['c', 'dz', 'a', 'ya', 'hard', 'shch', 'w', 'dbl', 'v'] as const;
export type Corr = (typeof CORR)[number];

/** Замена: русские буквы → беларусские и какое соответствие в ней видно ('' — просто другая буква). */
type Rule = [ru: string, be: string, tag: Corr | '', where?: 'end' | 'start'];

const RULES: Rule[] = [
  // т, д мягкие → ц, дз
  ...(['и:і', 'е:е', 'я:я', 'ё:ё', 'ю:ю', 'ь:ь', 'е:я', 'я:е'] as const).flatMap((p): Rule[] => {
    const [r, b] = p.split(':') as [string, string];
    return [[`т${r}`, `ц${b}`, 'c'], [`д${r}`, `дз${b}`, 'dz']];
  }),
  ['тв', 'цв', 'c'],
  ['дв', 'дзв', 'dz'],
  // щ
  ['щ', 'шч', 'shch'],
  ['щи', 'шчы', 'shch'],
  ['ще', 'шчэ', 'shch'],
  ['ще', 'шча', 'shch'],
  ['щё', 'шчо', 'shch'],
  ['щь', 'шч', 'shch'],
  // безударные
  ['о', 'а', 'a'],
  ['е', 'я', 'ya'],
  // твёрдые р, ч, ж, ш, ц
  ...['р', 'ч', 'ж', 'ш', 'ц'].flatMap((c): Rule[] => [
    [`${c}и`, `${c}ы`, 'hard'],
    [`${c}е`, `${c}э`, 'hard'],
    [`${c}е`, `${c}а`, 'hard'],
    [`${c}ё`, `${c}о`, 'hard'],
    [`${c}ь`, c, 'hard'],
    [`${c}ю`, `${c}у`, 'hard'],
    [`${c}я`, `${c}а`, 'hard'],
  ]),
  // ў
  ['в', 'ў', 'w'],
  ['л', 'ў', 'w'],
  ['у', 'ў', 'w'],
  // удвоение: варенье — варэнне, судья — суддзя, житьё — жыццё
  ['ние', 'нне', 'dbl', 'end'],
  ['нье', 'нне', 'dbl'],
  ['нья', 'ння', 'dbl'],
  ['лье', 'лле', 'dbl'],
  ['лья', 'лля', 'dbl'],
  ['лие', 'лле', 'dbl'],
  ['тье', 'цце', 'dbl'],
  ['тьё', 'ццё', 'dbl'],
  ['тья', 'цця', 'dbl'],
  ['тие', 'цце', 'dbl'],
  ['тие', 'ццё', 'dbl'],
  ['дья', 'ддзя', 'dbl'],
  ['дьё', 'ддзё', 'dbl'],
  ['сие', 'ссе', 'dbl'],
  ['зье', 'ззе', 'dbl'],
  ['зие', 'ззе', 'dbl'],
  ['сье', 'ссе', 'dbl'],
  ['чье', 'чча', 'dbl'],
  ['чие', 'чча', 'dbl'],
  ['шье', 'шша', 'dbl'],
  // приставное в
  ['о', 'во', 'v', 'start'],
  ['о', 'ва', 'v', 'start'],
  ['у', 'ву', 'v', 'start'],
  // просто другие буквы и окончания
  ['и', 'і', ''],
  ['ъ', '’', ''],
  ['ъ', 'ь', ''],
  ['ь', '’', ''],
  ['ый', 'ы', '', 'end'],
  ['ий', 'і', '', 'end'],
  ['ий', 'ы', 'hard', 'end'],
  ['ой', 'ы', '', 'end'],
  ['ой', 'і', '', 'end'],
  ['ться', 'цца', 'c', 'end'],
  ['ое', 'ае', '', 'end'],
  ['ее', 'яе', '', 'end'],
];

/** Какие соответствия отличают слово от русского перевода; null — слово устроено иначе. */
export function correspondences(be: string, ru: string): Corr[] | null {
  const b = be.toLowerCase();
  const r = ru.toLowerCase();
  const seen = new Map<string, Corr[] | null>();
  const go = (i: number, j: number): Corr[] | null => {
    if (i === r.length || j === b.length) return i === r.length && j === b.length ? [] : null;
    const key = `${i},${j}`;
    const old = seen.get(key);
    if (old !== undefined) return old;
    seen.set(key, null);
    let best: Corr[] | null = null;
    const take = (di: number, dj: number, tag: Corr | '') => {
      const rest = go(i + di, j + dj);
      if (!rest) return;
      const all = tag && !rest.includes(tag) ? [tag, ...rest] : rest;
      if (!best || all.length < best.length) best = all;
    };
    if (r[i] === b[j]) take(1, 1, '');
    for (const [x, y, tag, where] of RULES) {
      if (!r.startsWith(x, i) || !b.startsWith(y, j)) continue;
      if (where === 'start' && (i || j)) continue;
      if (where === 'end' && (i + x.length !== r.length || j + y.length !== b.length)) continue;
      take(x.length, y.length, tag);
    }
    seen.set(key, best);
    return best;
  };
  return go(0, 0);
}
