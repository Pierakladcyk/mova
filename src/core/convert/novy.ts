/**
 * Спрошчанае напісанне тарашкевіцы («новае напісанне»).
 *
 * Словы і формы — тарашкевіцкія (плян, кляса, марфалёгія, ня/не па § 94, бяз, -аў, уся лексіка),
 * а асыміляцыйная мяккасць НЕ пазначаецца — як пасля рэформы 1933 г.:
 *   снег, звер, свет, жыццё, складанасць, дзеянне, вяселле, суддзя, смяешся, з хаты.
 * Спісы выключэнняў — data/curated/novy/*.txt (зроблены з таго ж слоўніка wordlist.txt).
 *
 * Правілы (у такім парадку):
 *  1. -сься → -шся у 2 ас. адз. зваротных дзеясловаў: смяесься → смяешся (не назоўнікі: Палесься, калосься).
 *  2. дзьдз → ддз: судзьдзя → суддзя.
 *  3–4. ньн → нн, льл → лл: дзеяньне → дзеянне, вясельле → вяселле.
 *  5. з/с/ц/дз + ь + зубны або губны зычны, за якім мяккі гук → ь выдаляецца: сьнег → снег, жыцьцё → жыццё.
 *  6. асобныя прыназоўнікі: зь → з, празь → праз, бязь → бяз, безь → без.
 * Раздзяляльны ь не чапаецца (§ 7 падручніка: «зьявіцца, зьесьці»): зьява, зьезд, разьезд, мільён. Апострафа пасля з няма.
 * Выключэнні (ь застаецца): цьм, дзьм, -ьмі (людзьмі), пісьм/восьм/васьм, словы з уласнай мяккасцю
 * перад м (protect_m), супраць-, пяцьдзясят (і шэсцьдзесят, дзевяцьдзесят); загадны лад -зьце/-дзьце (заўсёды), -сьце/-цьце (паводле imper_ce),
 * -зься/-дзься/-сься/-цься (imper_sya); постфікс -сьці ў займенніках і прыслоўях (хтосьці, дзесьці).
 * Асобны выпадак (keep_soft): давальны і месны склон слоў на -сьба/-зьба/-цьба/-дзьба —
 * барацьбе, касьбе, просьбе (ь ёсць і ў барацьба, касьба; так пішуць і клясычны, і афіцыйны правапіс), не «барацбе».
 * Тое самае ў вытворных (STEM_SOFT): барацьбіт, просьбіт, носьбіт, хрэсьбіны, разьбяр, чвэрцьфінал, асьміна, ледзьве.
 * А ў «Дзьмітрый» і «падзьмена» (пад + зьмена) мяккасць асыміляцыйная: Дзмітрый, падзмена.
 * Ь перад цвёрдым зычным або на канцы слова не чапаецца: пісьмо, восьмы, бацька, ганьба, сіненькі.
 */
import { APOSTROPHE } from '../text/normalize.ts';

export interface NovyLists {
  /** Словы, дзе «[зсц]ьм» — уласная мяккасць (пісьме, тасьме…). */
  protectM: ReadonlySet<string>;
  /** Не-дзеясловы на «-сься» (Палесься, калосься). */
  nounSS: ReadonlySet<string>;
  /** Загадны лад на -сьце/-цьце з дзеяслоўных парадыгмаў (трацьце, павысьце). */
  imperCe: ReadonlySet<string>;
  /** Загадны лад зваротных: -зься/-дзься/-сься/-цься (забудзься, засяродзься). */
  imperSya: ReadonlySet<string>;
  /** Формы, дзе мяккасць не асыміляцыйная, а з асновы: барацьбе (барацьба), касьбе (касьба). */
  keepSoft: ReadonlySet<string>;
}

export const EMPTY_LISTS: NovyLists = { protectM: new Set(), nounSS: new Set(), imperCe: new Set(), imperSya: new Set(), keepSoft: new Set() };

/** Ключ для спісаў выключэнняў: ніжні рэгістр, апостраф ’. */
export function novyKey(s: string): string {
  return s.toLowerCase().replace(/['ʼ‘`]/g, APOSTROPHE);
}

/** Спіс выключэнняў з тэксту файла (адно слова ў радку). */
export function parseList(text: string): Set<string> {
  return new Set(
    text
      .split(/\r?\n/)
      .map((x) => novyKey(x.trim()))
      .filter(Boolean),
  );
}

const SOFT = 'ьяеёюі';
const ASSIM_NEXT = 'дтзсцнлмбпвф';
const PREP: Record<string, string> = { зь: 'з', празь: 'праз', бязь: 'бяз', безь: 'без' };
/** Асновы займеннікаў і прыслоўяў з постфіксам -сьці (хтосьці, якогасьці, чыйсьці…). */
const POSTFIX_SCI = new Set(
  'хто што каго чаго каму чаму кім чым дзе куды калі адкуль які якая якое якія якога якой якому якім якімі якіх якую якою чый чыя чыё чые чыйго чыйму чыім чыімі чыіх чыю чыёй чыёю'.split(' '),
);

/** Аснова, дзе мяккасць свая, а не ад суседняга мяккага гуку: барацьба → барацьбіт, просьба → просьбіт, восьмы → асьміна, чвэрць → чвэрцьфінал. */
const STEM_SOFT = /носьбіт|просьбіт|хрэсьбін|цьбі[тц]|чвэрцьфін|^(?:паў)?асьмін|^разьбя(?:н|рн|рс[кт]|рыць|рыш|рым|раць|рачы|рыў|рыл)|^ледзьве$|^наштосьці$/;
/** «дзьм» з асыміляцыйнай мяккасцю (у «дзьмуць, дзьме» яна свая). */
const ASSIM_DZM = /^дзьмітр|^падзьмен/;

/** Праўкі слова: выдаленыя пазіцыі і замены (па індэксах слова ў ніжнім рэгістры). */
export interface NovyEdits {
  del: Set<number>;
  sub: Map<number, string>;
}

/**
 * Праўкі для аднаго слова (толькі літары і апостраф, ніжні рэгістр). null — слова не мяняецца.
 * Прыназоўнікі «зь, празь…» апрацоўвае novyWord.
 */
export function novyEdits(l: string, L: NovyLists = EMPTY_LISTS): NovyEdits | null {
  if (!l.includes('ь')) return null;
  const key = novyKey(l);
  const c = [...l];
  const n = c.length;
  const del = new Set<number>();
  const sub = new Map<number, string>();
  const imperSya = L.imperSya.has(key);
  const stem = STEM_SOFT.exec(l);
  const inStem = (i: number) => stem !== null && i >= stem.index && i < stem.index + stem[0].length;
  // 1) -сься → -шся (2 ас. адз. зваротных); назвы мясцовасцяў на «-лесься» — назоўнікі
  if (/[еэіыа]сься$/.test(l) && !L.nounSS.has(key) && !/лесься$/.test(l) && !imperSya) {
    sub.set(n - 4, 'ш');
    del.add(n - 3);
  }
  for (let i = 1; i <= n - 2; i++) {
    if (c[i] !== 'ь' || del.has(i) || inStem(i)) continue;
    const p = c[i - 1]!;
    // 2) дзьдз → ддз
    if (p === 'з' && i >= 2 && c[i - 2] === 'д' && i + 2 < n && c[i + 1] === 'д' && c[i + 2] === 'з') {
      del.add(i - 1);
      del.add(i);
      continue;
    }
    // 3) ньн → нн, 4) льл → лл
    if ((p === 'н' && c[i + 1] === 'н') || (p === 'л' && c[i + 1] === 'л')) {
      del.add(i);
      continue;
    }
    if (!'зсц'.includes(p)) continue;
    const dz = p === 'з' && i >= 2 && c[i - 2] === 'д';
    const nx = c[i + 1]!;
    // 5) асыміляцыя толькі перад зубнымі і губнымі (не перад г, к, х, ж, ш, ч, р); перад я, е, ё, ю, і — раздзяляльны ь
    if (!ASSIM_NEXT.includes(nx)) continue;
    const j = i + 1;
    let c2 = nx;
    if (nx === 'д' && j + 1 < n && 'зж'.includes(c[j + 1]!)) c2 = nx + c[j + 1];
    const k = j + c2.length;
    if (!(k < n && SOFT.includes(c[k]!))) continue;
    if (c2 === 'м') {
      if (p === 'ц' || (dz && !ASSIM_DZM.test(l))) continue; // цьм, дзьм
      if (i === n - 3 && c[n - 2] === 'м' && c[n - 1] === 'і') continue; // -ьмі: людзьмі, слязьмі, васьмі
      if (L.protectM.has(key)) continue; // пісьме, тасьме…
      if (/(пісьм|восьм|васьм)/.test(l)) continue;
    }
    // постфікс -сьці ў займенніках і прыслоўях: хтосьці, дзесьці, калісьці, якісьці
    if (p === 'с' && i === n - 3 && c[n - 2] === 'ц' && c[n - 1] === 'і' && POSTFIX_SCI.has(l.slice(0, i - 1))) continue;
    if (p === 'ц' && i >= 6 && l.slice(i - 6, i + 1) === 'супраць') continue;
    // пяцьдзясят, шэсцьдзясят; у слоўніку і з «е»: шэсьцьдзесят, дзевяцьдзесят — ь з асновы «пяць, шэсць»
    if (p === 'ц' && /^дз[яе]с/.test(l.slice(i + 1, i + 5))) continue;
    if (c2 === 'ц' && p === 'з') {
      const rest = l.slice(i + 1);
      if (rest === 'це' || rest === 'цеся') continue; // сядзьце, прынізьце
    }
    if (c2 === 'ц' && (p === 'с' || p === 'ц')) {
      const rest = l.slice(i + 1);
      if ((rest === 'це' || rest === 'цеся') && L.imperCe.has(key)) continue; // трацьце, павысьце (а плацце, смецце — назоўнікі)
    }
    // загадны лад зваротных 2 ас. адз.: забудзься, адносься (як у грамматической базы)
    if (imperSya && i === n - 3 && c[n - 2] === 'с' && c[n - 1] === 'я') continue;
    // барацьбе, касьбе: мяккасць з асновы (барацьба), а не ад наступнага мяккага
    if (L.keepSoft.has(key)) continue;
    del.add(i);
  }
  return del.size || sub.size ? { del, sub } : null;
}

/** Ці вялікая літара (для захавання рэгістра пры замене). */
const isUpper = (ch: string) => ch !== ch.toLowerCase();

/** Адно слова (літары і апостраф) → новае напісанне; рэгістр захоўваецца. */
export function novyWord(w: string, L: NovyLists = EMPTY_LISTS): string {
  const l = w.toLowerCase();
  if (!l.includes('ь')) return w;
  const prep = PREP[l];
  if (prep !== undefined) {
    if (w === w.toUpperCase() && w.length > 1 && isUpper(w[1]!)) return prep.toUpperCase();
    if (isUpper(w[0]!)) return prep[0]!.toUpperCase() + prep.slice(1);
    return prep;
  }
  const e = novyEdits(l, L);
  if (!e) return w;
  const o = [...w];
  let out = '';
  o.forEach((ch, i) => {
    if (e.del.has(i)) return;
    const r = e.sub.get(i);
    out += r === undefined ? ch : isUpper(ch) ? r.toUpperCase() : r;
  });
  return out;
}

/** Слова ў тэксце: кірылічныя літары і апостраф паміж імі. */
const WORD_RX = /(?:\p{Script=Cyrillic}|(?<=\p{Script=Cyrillic})['’](?=\p{Script=Cyrillic}))+/gu;

/** Увесь тэкст (толькі беларускі!) → новае напісанне. Знакі націску «+» і U+0301 не дапускаюцца — для іх novyMarkedWord. */
export function novyText(t: string, L: NovyLists = EMPTY_LISTS): string {
  return t.replace(WORD_RX, (w) => novyWord(w, L));
}

const STRESS_CH = new Set(['+', '\u0301']);

/**
 * Слова з разметкай націску («+» пасля галоснай, U+0301) і, калі `joinHyphens`, з дэфісамі падзелу на склады:
 * праўкі лічацца па слове без знакаў і без дэфісаў, а знакі вяртаюцца на свае месцы.
 * Без `joinHyphens` часткі праз дэфіс канвэртуюцца паасобку (як у звычайным тэксце: па-беларуску).
 */
export function novyMarkedWord(token: string, L: NovyLists = EMPTY_LISTS, joinHyphens = false): string {
  if (!joinHyphens && token.includes('-')) return token.split('-').map((p) => novyMarkedWord(p, L, false)).join('-');
  const chars = [...token];
  const letterPos: number[] = []; // індэкс літары ў слове без знакаў → індэкс у token
  let plain = '';
  chars.forEach((ch, i) => {
    if (STRESS_CH.has(ch) || ch === '-') return;
    letterPos.push(i);
    plain += ch;
  });
  const l = plain.toLowerCase();
  if (!l.includes('ь')) return token;
  const prep = PREP[l];
  if (prep !== undefined) return novyWord(plain, L) + chars.filter((ch) => STRESS_CH.has(ch)).join('');
  const e = novyEdits(l, L);
  if (!e) return token;
  const delAt = new Set<number>();
  const subAt = new Map<number, string>();
  e.del.forEach((pi) => delAt.add(letterPos[pi]!));
  e.sub.forEach((r, pi) => subAt.set(letterPos[pi]!, r));
  let out = '';
  chars.forEach((ch, i) => {
    if (delAt.has(i)) return;
    const r = subAt.get(i);
    out += r === undefined ? ch : isUpper(ch) ? r.toUpperCase() : r;
  });
  // дэфіс падзелу мог застацца побач з выдаленай літарай: «жыць-цё» → «жыц-цё» (дэфіс на месцы)
  return out;
}

/** Беларускі тэкст з націскамі «+» (без іншай разметкі): кожнае слова праз novyMarkedWord; дэфіс дзеліць словы. */
const MARKED_WORD_RX = /[\p{Script=Cyrillic}’'+\u0301]+/gu;
export function novyMarkedText(t: string, L: NovyLists = EMPTY_LISTS): string {
  return t.replace(MARKED_WORD_RX, (w) => novyMarkedWord(w, L, false));
}
