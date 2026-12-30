/**
 * Ударение для слов словаря, которых в грамматической базе нет в таком же написании, но есть однозначная пара в официальном
 * правописании: «суседзкі» — «сусе́дскі», «Ісляндыя» — «Ісла́ндыя», «вынаходзтва» — «вынахо́дства».
 *
 * Меняется только ударение: ни форм, ни помет, ни номера статьи этот шаг не трогает. Пара берётся, если:
 *  1) слова отличаются только системными различиями двух правописаний и в нужную сторону (дск → дзк, е → э, ла → ля…);
 *  2) часть речи, род, склонение или спряжение те же;
 *  3) у пары есть почти все формы статьи (иначе это другое слово: «кіля» и «кіла́»);
 *  4) все подходящие слова базы ударяются одинаково.
 * Иначе слово остаётся без ударения: лучше не показать его, чем показать неверное.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';
import { parseMarked } from '../core/convert/official-to-tarask.ts';
import { isVowel } from '../core/text/normalize.ts';

export interface PairForm {
  f: string;
  t: string;
  s: string;
}
export interface PairWord {
  id: string;
  lemma: string;
  ptag: string;
  forms: PairForm[];
}

/** Слова, которым пара ударения не даёт: у имени «Мартын» норма неясна (в официальном — «Марцін» и «Мартын»). */
const SKIP = new Set(['мартын']);

/** Какая часть форм статьи должна найтись у пары. */
const COVER = 0.8;

/** Слово, в котором стёрты системные различия тарашкевицы и официального правописания. Число гласных не меняется. */
export function skeleton(word: string): string {
  return word
    .toLowerCase()
    .replace(/[+'’]/g, '')
    .replaceAll('ґ', 'г')
    .replaceAll('дзк', 'дск')
    .replaceAll('дзтв', 'дств')
    .replace(/[зжшсхг]ск/g, 'ск')
    // прыяжджаць — прыязджаць, аб’ежджваць — аб’езджваць
    .replaceAll('ждж', 'здж')
    // «ь» перед буквой и конечное «ль»: ісьляндыя — ісляндыя, зьява — з’ява, фіналь — фінал
    .replace(/ь(?!$)|(?<=л)ь$/g, '')
    // партнэр — партнёр, мантэр — манцёр, марадэр — марадзёр
    .replace(/(?<!л)ё(?=р)/g, 'е')
    .replaceAll('ля', 'ла')
    .replaceAll('лё', 'ло')
    .replaceAll('лю', 'лу')
    .replaceAll('э', 'е')
    .replaceAll('ы', 'і')
    // нікатын — нікацін, бляндын — бландзін
    .replace(/дз(?=і|ер)/g, 'д')
    .replace(/ц(?=і|ер)/g, 'т')
    // акварыюм — акварыум, радыюс — радыус
    .replace(/ію(?=[мс])/g, 'іу')
    // нэўтральны — нейтральны, леўкацыт — лейкацыт
    .replace(/ней(?=т?р)/g, 'неў')
    .replace(/лей(?=[кц])/g, 'леў')
    // лідэр — лідар
    .replaceAll('ер', 'ар');
}

/** Гласные слова по порядку, вместе со знаками перед каждой и после неё. */
const vowelsOf = (w: string): Array<{ v: string; before: string; after: string }> => {
  const chars = [...w.toLowerCase().replace(/[+'’]/g, '')];
  return chars.flatMap((v, i) => (isVowel(v) ? [{ v, before: chars[i - 1] ?? '', after: chars[i + 1] ?? '' }] : []));
};
/** Гласная словаря и гласная официального написания, которые друг другу соответствуют. */
const CLASSIC = new Set(['эе', 'ыі', 'яа', 'ёо', 'юу']);

/** «Суседзкі» — «суседскі»: различия системные и в нужную сторону (не «енка» — «энка»). */
export function isClassicPair(dict: string, official: string): boolean {
  if (skeleton(dict) !== skeleton(official)) return false;
  const a = vowelsOf(dict);
  const b = vowelsOf(official);
  if (a.length !== b.length) return false;
  return a.every((x, i) => {
    const y = b[i]!;
    if (x.v === y.v || CLASSIC.has(x.v + y.v)) return true;
    // «лідэр» — «лідар», «партнэр» — «партнёр»
    if (x.v === 'э' && x.after === 'р' && (y.v === 'а' || y.v === 'ё')) return true;
    // «спаніель» — «спаніэль»: после «і», «ы» словарь пишет «е»
    return x.v === 'е' && y.v === 'э' && (x.before === 'і' || x.before === 'ы');
  });
}

/** Пометы слова: та же часть речи, собственное или нет, род и склонение (вид и спряжение), степень. Точка — «не знаем». */
export function samePtag(dict: string, base: string): boolean {
  if (dict[0] !== base[0]) return false;
  const eq = (i: number) => !dict[i] || !base[i] || dict[i] === '.' || base[i] === '.' || dict[i] === base[i];
  if (dict[0] === 'N') return dict[1] === base[1] && eq(5) && eq(6);
  if (dict[0] === 'V') return eq(2) && eq(4);
  if (dict[0] === 'A') return eq(2);
  return true;
}

const vowelCount = (w: string): number => [...w].filter(isVowel).length;
/** Слову нужен знак ударения: в нём больше одной гласной и нет «ё». */
export const wantsStress = (w: string): boolean => vowelCount(w.toLowerCase()) > 1 && !/ё/i.test(w);

/**
 * Номера ударных гласных в записи грамматической базы («сусе+дскі» → «2»). Буква «ё» ударная и без знака: у «бро+нетранспарцёр»
 * знак стоит только на второстепенном ударении, поэтому ударений два — такое слово останется без знака.
 */
export function stressOfMarked(marked: string): string {
  const out: number[] = [];
  let n = 0;
  for (const u of parseMarked(marked)) {
    if (!isVowel(u.ch)) continue;
    n++;
    if (u.stressed || u.ch === 'ё') out.push(n);
  }
  return out.join(',');
}

/**
 * Ударения форм статьи по подходящим словам базы (`bases` — формы каждого слова в записи с «+»).
 * Возвращает ударение каждой формы («» — не знаем) или null, если пара не годится.
 */
export function stressByPair(word: PairWord, bases: Array<Array<{ f: string; t: string }>>): string[] | null {
  const need = [...new Set(word.forms.map((x) => x.f))];
  const byTag = new Map<string, Set<string>>();
  const byForm = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, s: string) => {
    const set = m.get(k);
    if (set) set.add(s);
    else m.set(k, new Set([s]));
  };
  let used = 0;
  for (const base of bases) {
    const have = new Set(base.map((x) => skeleton(x.f)));
    if (need.filter((f) => have.has(skeleton(f))).length < COVER * need.length) continue;
    used++;
    for (const x of base) {
      const s = stressOfMarked(x.f);
      const k = skeleton(x.f);
      add(byTag, `${k}\t${x.t}`, s);
      add(byForm, k, s);
    }
  }
  if (!used) return null;
  const only = (set: Set<string> | undefined): string => (set?.size === 1 ? [...set][0]! : '');
  const lemma = skeleton(word.lemma);
  const start = byForm.get(lemma);
  // у начальной формы ударение обязано быть одно: два разных слова или два варианта нормы не угадываем
  const main = word.forms.filter((x) => x.f === word.lemma.toLowerCase()).map((x) => byTag.get(`${lemma}\t${x.t}`));
  const own = new Set(main.flatMap((s) => [...(s ?? [])]));
  if (!only(own.size ? own : start)) return null;
  return word.forms.map((x) => {
    if (!wantsStress(x.f)) return '';
    const k = skeleton(x.f);
    const tagged = byTag.get(`${k}\t${x.t}`);
    return tagged ? only(tagged) : only(byForm.get(k));
  });
}

/** Формы нужных слов грамматической базы в записи с «+»; написание только 1957 года не берётся, как и при основном сопоставлении. */
export function readBases(ids: Map<number, string>): Map<number, Array<{ f: string; t: string }>> {
  const out = new Map<number, Array<{ f: string; t: string }>>();
  for (const file of new Set(ids.values())) {
    const xml = readFileSync(resolve(P.gdbDir, `${file}.xml`), 'utf8');
    for (const m of xml.matchAll(/<Paradigm pdgId="(\d+)"/g)) {
      const id = Number(m[1]);
      if (!ids.has(id)) continue;
      const block = xml.slice(m.index, xml.indexOf('</Paradigm>', m.index));
      const forms: Array<{ f: string; t: string }> = [];
      for (const v of block.split('<Variant ').slice(1)) {
        const norm = /pravapis="([^"]*)"/.exec(v)?.[1] ?? '';
        if (norm && !norm.includes('2008')) continue;
        for (const x of v.matchAll(/<Form tag="([^"]*)"[^>]*>([^<]*)<\/Form>/g)) {
          const f = x[2]!.trim();
          if (f && !f.includes(' ')) forms.push({ f, t: x[1]! });
        }
      }
      out.set(id, forms);
    }
  }
  return out;
}

/** Даёт ударения статьям, у которых его нет ни у одной формы. Возвращает, что изменилось, — для отчёта. */
export function addPairStress(words: PairWord[]): { words: string[]; forms: number } {
  const want = new Map<string, PairWord[]>();
  for (const w of words) {
    if (!w.ptag || !wantsStress(w.lemma) || SKIP.has(w.lemma.toLowerCase()) || w.forms.some((x) => x.s)) continue;
    const k = skeleton(w.lemma);
    const list = want.get(k);
    if (list) list.push(w);
    else want.set(k, [w]);
  }
  const pairs = new Map<PairWord, number[]>();
  const ids = new Map<number, string>();
  for (const l of readFileSync(resolve(P.build, 'gdb/paradigms.tsv'), 'utf8').split('\n')) {
    if (!l) continue;
    const [id, lemma, tag, file] = l.split('\t') as [string, string, string, string];
    for (const w of want.get(skeleton(lemma)) ?? []) {
      if (!samePtag(w.ptag, tag) || !isClassicPair(w.lemma, lemma)) continue;
      ids.set(Number(id), file);
      const list = pairs.get(w);
      if (list) list.push(Number(id));
      else pairs.set(w, [Number(id)]);
    }
  }
  const bases = readBases(ids);
  const done: string[] = [];
  let forms = 0;
  for (const [w, list] of pairs) {
    const s = stressByPair(w, list.map((id) => bases.get(id) ?? []));
    if (!s) continue;
    w.forms.forEach((x, i) => {
      if (!s[i]) return;
      x.s = s[i]!;
      forms++;
    });
    done.push(w.lemma);
  }
  return { words: done, forms };
}

/** Глагол с суффиксом -ава-: «мантаваць», «дыслякавацца», «дэзавуяваць». */
const AVA = /[ая]ва(ць|цца)$/;
/** Личная форма такого глагола: «мантую, мантуеш, мантуй»; ударение на «у» («ю»). */
const AVA_NOW = /^(.*[ую])(?:ю|еш|есься|есся|ешся|е|ецца|ем|емся|еце|ецеся|юць|юцца|юся|й|йся|йце|йцеся|ючы|ючыся|йма|ймася)$/;
/** Формы на «-ава-»: «мантаваць, мантаваў, мантавала, мантаваны, мантаваньне». */
const AVA_PAST =
  /^(.*[ая]ва)(?:ць|цца|ў|ўся|ла|лася|ло|лося|лі|ліся|ўшы|ўшыся|н(?:[ыае]|ага|аму|ай|аю|ая|ую|ае|ым|ых|ымі|ыя|ась?ц[ьію]|ась?цю)|ньн?(?:е|я|ю|ем|і|яў|ям|ях|ямі)|нн(?:е|я|ю|ем|і|яў|ям|ях|ямі))$/;
/** Гласная перед «-ўва-»: «перабазо́ўваць, перабазо́ўваю, перабазо́ўваньне». */
const OUVA = /^(.*?[оёеу])ўва/;
const OUVA_LEMMA = /[оёеу]ўва(?:ць|цца|ны|на|ньне|нне)$/;

/** Ударение формы глагола на -ава́ць и слов от него: «манту́ю», «мантава́ў», «мантава́ны»; «» — форма другого вида. */
export function avaStress(form: string): string {
  const m = AVA_PAST.exec(form) ?? AVA_NOW.exec(form);
  return m ? String(vowelCount(m[1]!)) : '';
}
/** Ударение формы глагола на -о́ўваць и слов от него: «замаско́ўваецца». */
export function ouvaStress(form: string): string {
  const m = OUVA.exec(form);
  return m ? String(vowelCount(m[1]!)) : '';
}

/**
 * Суффиксы, у которых ударение всегда на одном месте (измерено на базе, исключения — только составные слова через дефис):
 * начальная форма, помета слова, сколько гласных после ударной.
 */
const FIXED: Array<[RegExp, RegExp, number]> = [
  [/[іы]зм$/, /^NC..NM/, 0],
  [/[іы]стка$/, /^NC..NF/, 1],
  [/[ая]цыя$/, /^NC..NF/, 2],
  [/[ая]цыйны$/, /^A/, 1],
  [/[іы]сцкі$/, /^A/, 1],
];

const PREFIX = /^(?:абы|аб|ада|ад|а|да|за|неда|на|нада|над|пера|пада|пад|па|пра|пры|разы|раз|рас|са|с|з|уза|уз|ус|у|ўза|ўз|ўс|ў)(?=.)/;
/** Глагол и он же без одной, двух, трёх приставок: «паперакаваць» → «перакаваць» → «каваць». */
function bare(verb: string): string[] {
  const out = [verb];
  for (let v = verb, i = 0; i < 3; i++) {
    const m = PREFIX.exec(v);
    if (!m) break;
    v = v.slice(m[0].length);
    out.push(v);
  }
  return out;
}

/**
 * Ударение по суффиксу — там, где грамматическая база его не знает. Правила измерены на самой базе:
 *  • «-о́ўваць» (замаско́ўвацца) и слова от них: 24 325 форм, исключений нет;
 *  • «-ава́ць, -у́ю» (мантава́ць, манту́ю): 6871 глагол; иначе — у 293: приставка «вы-», суффикс «-ства-», исконные
 *    слова с ударным корнем («ра́даваць») и короткие «кава́ць — кую́». Все они в базе есть, поэтому «вы-», «-ства-» и
 *    родню коротких глаголов пропускаем;
 *  • «-і́зм», «-і́стка», «-а́цыя», «-ацы́йны», «-і́сцкі» (сымбалі́зм, кампутарыза́цыя) — таблица FIXED.
 * Причастие и имя на «-ава́ны», «-ава́ньне» получают ударение, только если рядом есть сам глагол на «-ава́ць».
 * Известных ударений шаг не меняет; если хоть одно из них правилу противоречит, слово не трогаем.
 */
export function addSuffixStress(words: PairWord[]): { words: string[]; forms: number } {
  const done: string[] = [];
  let forms = 0;
  const low = (w: PairWord): string => w.lemma.toLowerCase();
  const fits = (w: PairWord, rule: (f: string) => string): boolean => w.forms.every((x) => !x.s || !rule(x.f) || x.s === rule(x.f));
  const give = (w: PairWord, rule: (f: string) => string): boolean => {
    const whole = !w.forms.some((x) => x.s);
    let n = 0;
    for (const x of w.forms) {
      if (x.s || !wantsStress(x.f)) continue;
      const s = rule(x.f);
      if (!s) continue;
      x.s = s;
      n++;
    }
    if (n && whole) done.push(w.lemma);
    forms += n;
    return n > 0;
  };
  for (const w of words) if (OUVA_LEMMA.test(low(w)) && fits(w, ouvaStress)) give(w, ouvaStress);
  for (const w of words) {
    const rule = w.forms.some((x) => x.s) || w.lemma.includes('-') ? undefined : FIXED.find(([re, tag]) => re.test(low(w)) && tag.test(w.ptag));
    if (!rule) continue;
    const s = String(vowelCount(low(w)) - rule[2]);
    give(w, (f) => (vowelCount(f) >= Number(s) ? s : ''));
  }

  const isAva = (w: PairWord): boolean => w.ptag[0] === 'V' && AVA.test(low(w));
  const active = (w: PairWord): string => low(w).replace(/цца$/, 'ць');
  /** Глаголы, у которых в базе хоть одна форма ударяется не по правилу: «каваць», «радаваць», «выхаваць». */
  const odd = new Set<string>();
  /** Глаголы с ударением на «-ава́ць» — из базы и получившие его здесь. */
  const verbs = new Set<string>();
  for (const w of words) {
    if (!isAva(w)) continue;
    if (!fits(w, avaStress)) odd.add(active(w));
    if (w.forms.some((x) => x.f === low(w) && x.s && x.s === avaStress(x.f))) verbs.add(active(w));
  }
  for (const w of words) {
    if (!isAva(w)) continue;
    const v = active(w);
    if (/^(?:па|на|за|пера|да|не|ня)?вы|ств[ая]ва|[іы]рава/.test(v) || bare(v).some((x) => odd.has(x))) continue;
    // личные формы на «-ую» — признак именно этого суффикса, а не корня: «плаваць — плаваю»
    if (!w.forms.some((x) => /^[RF]\d[SP]$/.test(x.t) && AVA_NOW.test(x.f))) continue;
    if (!verbs.has(v) && w.forms.some((x) => x.s)) continue;
    give(w, avaStress);
    verbs.add(v);
  }
  for (const w of words) {
    if (w.ptag[0] === 'V') continue;
    const m = /^(.*[ая]ва)(?:ны|на|ньне|нне|насьць|насць)$/.exec(low(w));
    if (!m || !fits(w, avaStress)) continue;
    const verb = `${m[1]}ць`;
    // причастие ударяется на «-ава́ны» и у коротких глаголов: «кава́ць, кую́ — кава́ны»
    if (verbs.has(verb) || (/^н[ея]/.test(verb) && verbs.has(verb.slice(2)))) give(w, avaStress);
  }
  return { words: done, forms };
}
