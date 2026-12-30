/**
 * Поиск по словарю. Работает в отдельном потоке браузера (src/app/dict/worker.ts), поэтому интерфейс не «замирает».
 *
 * Карты «форма → статья» нет: форма — это основа и окончание, поэтому запрос режется во всех местах,
 * левая часть ищется среди основ (двоичный поиск), правая — среди окончаний набора. Так находится любая
 * из миллиона форм, а памяти нужно мало.
 */
import { baseCandidates, loanCandidates } from '../convert/official-to-tarask.ts';
import { novyWord } from '../convert/novy.ts';
import { countVowels, searchKey } from '../text/normalize.ts';
import { entryOf, parsePattern, stressOf, unpackRows, type DictEntry, type PackedPatterns, type PackedWords, type PatternEnd, type Row } from './pack.ts';
import { ruKey, ruScore, RuText, ruWords } from './ru-text.ts';

/** Сведения о слове из уроков и тем: проверенный перевод, тема, частота, место в курсе. */
export interface WordInfo {
  ru: string[];
  /** Насколько слово нужно в начале: 1 — самые нужные, 3 — реже. Подбор не из источника. */
  tier: 1 | 2 | 3;
  /** Темы, в которых стоит слово; первая — та, где дан перевод. */
  themes?: string[];
  /** Карточка курса (w:<id>) и урок, где слово вводится. */
  word?: string;
  lesson?: string;
  trap?: Trap;
  /** Переводы других слов, которые пишутся так же: трус — кролик, но и «землетрясение». */
  also?: string[];
  /** Редкое значение слова-двойника: в словаре оно есть, а в готовые колоды не попадает. */
  twin?: true;
}
/** Ложный друг: русское слово, на которое похоже беларусское. */
export interface Trap {
  ru: string;
  /** Такой перевод тоже верен, но не единственный. */
  also?: true;
  /** Как это русское слово по-беларусски: слово и номер ударного гласного. */
  be?: [string, number];
}
export type InfoMap = Record<string, WordInfo>;

export interface FormMatch {
  f: string;
  s: number;
  /** Теги этой формы: «вёскі» — GS, NP, AP. */
  t: string[];
}
export interface Hit {
  id: string;
  /** Карточка для повторений: «w:хата» у слов курса (общая с уроками), «d:g123» у остальных. */
  card: string;
  lemma: string;
  s: number;
  pos: string;
  ptag: string;
  flags: string;
  info?: WordInfo;
  /** Перевод: из уроков и тем (info), а у остальных слов — из большого списка (ru-text.ts). */
  ru?: string[];
  /** Найдено по этой форме (если она не начальная). */
  via?: FormMatch;
  /** Другие статьи с тем же написанием, ударением, частью речи и переводом (бок — бакі и бок — бокі). */
  twins?: string[];
}
export interface Filter {
  pos?: string;
  theme?: string;
  tier?: number;
  /** Слова, которые вводятся в этом разделе курса. */
  section?: number;
  /** Только эти статьи (избранное, «изучаю», «выучено»). */
  ids?: string[];
}
export interface SearchResult {
  /** Беларусские слова, подходящие к запросу. */
  be: Hit[];
  beTotal: number;
  /** Слова, найденные по русскому переводу. */
  ru: Hit[];
  ruTotal: number;
  /** «Возможно, вы имели в виду…» — когда точно такой формы в словаре нет. */
  maybe: Hit[];
}

const LETTERS = 'абвгґдеёжзійклмнопрстуўфхцчшыьэюя’';
const LOOSE: Record<string, string> = { ь: '', '’': '', ё: 'е', я: 'е', э: 'е', ґ: 'г', ў: 'у', ы: 'і', о: 'а' };
const loose = (s: string) => [...s].map((c) => LOOSE[c] ?? c).join('');

/** Запрос: без ударений и регистра, русские буквы, которых нет в беларусской азбуке, — беларусскими. */
export const queryKey = (s: string): string => searchKey(s).replace(/[иi]/g, 'і').replace(/щ/g, 'шч').replace(/ъ/g, '’');

/** Расстояние с перестановкой соседних букв; больше max не считаем. */
function within(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2]! + 1);
      cur.push(d);
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Одно слово с одним переводом — один раз, сколько бы у него ни было статей. */
export function sameOnce(list: Hit[]): Hit[] {
  const one = new Map<string, Hit>();
  for (const h of list) {
    const k = `${h.lemma}|${h.s}|${h.info?.ru.join('/') ?? h.id}`;
    const old = one.get(k);
    if (!old || (h.info?.word && !old.info?.word)) one.set(k, h);
  }
  return [...one.values()];
}

export class DictEngine {
  readonly rows: Row[];
  private readonly ptags: string[];
  private readonly patText: string[];
  private readonly patCache: Array<PatternEnd[] | undefined>;
  private readonly at = new Map<string, number>();
  private looseStems: Map<string, number[]> | null = null;
  info: InfoMap = {};
  private ruIndex: Array<{ row: number; keys: string[]; words: string[] }> = [];
  /** Одинаковые на вид статьи показываются одной: строка → строка-представитель, представитель → остальные. */
  private rep = new Int32Array(0);
  private others = new Map<number, number[]>();
  /** Переводы всех слов; нет — словарь работает и без них. */
  private readonly ruText: RuText | null;

  constructor(words: PackedWords, patterns: PackedPatterns, info: InfoMap = {}, ru?: string) {
    this.rows = unpackRows(words);
    this.ptags = words.ptags;
    this.patText = patterns.pats.split('\n');
    this.patCache = new Array(this.patText.length);
    this.rows.forEach((r, i) => this.at.set(r.id, i));
    const text = ru === undefined ? null : new RuText(ru);
    // список от другой версии словаря хуже, чем никакого: переводы сдвинулись бы
    this.ruText = text?.size === this.rows.length ? text : null;
    this.setInfo(info);
  }

  setInfo(info: InfoMap): void {
    this.info = info;
    this.regroup();
    this.ruIndex = [];
    for (const [id, x] of Object.entries(info)) {
      const row = this.at.get(id);
      if (row !== undefined && this.rep[row] === row) this.ruIndex.push({ row, keys: x.ru.map(ruKey), words: x.ru.flatMap(ruWords) });
    }
  }

  /**
   * Группы: то же написание, ударение и часть речи. Если у статей разные переводы (кола — колесо и круг),
   * это разные слова; статья без перевода присоединяется к первой группе. Представитель не зависит от запроса,
   * поэтому у слова всегда одна и та же карточка повторений.
   */
  /** Перевод строки: из уроков и тем, иначе из большого списка. */
  private ruOf(row: number): string[] | undefined {
    return this.info[this.rows[row]!.id]?.ru ?? this.ruText?.get(row);
  }
  private regroup(): void {
    const byKey = new Map<string, number[]>();
    this.rows.forEach((r, i) => {
      const pos = this.ptags[r.ptag]!;
      const key = `${r.stem}${r.end}|${stressOf(r.lemmaCode, r.base, countVowels(r.stem))}|${r.caps}|${pos.slice(0, pos.indexOf(':'))}`;
      const list = byKey.get(key);
      if (list) list.push(i);
      else byKey.set(key, [i]);
    });
    const order = (i: number): [number, number, string] => {
      const r = this.rows[i]!;
      const x = this.info[r.id];
      return [x ? (x.word ? 0 : x.tier) : this.ruText?.line(i) ? 8 : 9, /[uobn]/.test(r.flags) ? 1 : 0, (r.id[0] === 'g' ? 'a' : 'b') + r.id.slice(1).padStart(9, '0')];
    };
    const less = (a: number, b: number) => {
      const x = order(a);
      const y = order(b);
      return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : 1);
    };
    this.rep = new Int32Array(this.rows.length);
    this.others.clear();
    this.total = 0;
    this.withRu = 0;
    this.wordCards = null;
    for (const list of byKey.values()) {
      if (list.length === 1) {
        this.rep[list[0]!] = list[0]!;
        this.total++;
        if (this.ruOf(list[0]!)) this.withRu++;
        continue;
      }
      const groups: number[][] = [];
      const ru: string[] = [];
      for (const i of list.sort(less)) {
        const key = this.ruOf(i)?.join('/');
        const at = key === undefined ? 0 : ru.indexOf(key);
        if (at >= 0 && groups[at]) groups[at]!.push(i);
        else {
          groups.push([i]);
          ru.push(key ?? '');
        }
      }
      this.total += groups.length;
      this.withRu += ru.filter(Boolean).length;
      for (const g of groups) {
        for (const i of g) this.rep[i] = g[0]!;
        if (g.length > 1) this.others.set(g[0]!, g.slice(1));
      }
    }
  }

  private pat(i: number): PatternEnd[] {
    return (this.patCache[i] ??= parsePattern(this.patText[i]!));
  }

  /** Первая строка, у которой основа не меньше key. */
  private lower(key: string): number {
    let lo = 0;
    let hi = this.rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.rows[mid]!.stem < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  entry(id: string): DictEntry | undefined {
    const i = this.at.get(id);
    return i === undefined ? undefined : entryOf(this.rows[i]!, this.pat(this.rows[i]!.pat), this.ptags);
  }

  /** Одинаковые на вид статьи — одной строкой; порядок сохраняется. */
  private group(order: number[], limit: number): { list: number[]; total: number } {
    const seen = new Set<number>();
    const list: number[] = [];
    for (const i of order) {
      const g = this.rep[i]!;
      if (seen.has(g)) continue;
      seen.add(g);
      if (list.length < limit) list.push(i);
    }
    return { list, total: seen.size };
  }

  /** Слово для показа: статья-представитель группы и форма, по которой оно найдено. */
  hit(i: number, via?: FormMatch): Hit {
    const g = this.rep[i]!;
    const r = this.rows[g]!;
    const twins = (this.others.get(g) ?? []).map((x) => this.rows[x]!.id);
    const pt = this.ptags[r.ptag]!;
    const colon = pt.indexOf(':');
    // заглавные буквы восстанавливает entryOf — берём лемму без форм
    const { lemma, s } = entryOf(r, [], this.ptags);
    const info = this.info[r.id];
    const ru = this.ruOf(g);
    const card = info?.word ? `w:${info.word}` : `d:${r.id}`;
    return { id: r.id, card, lemma, s, pos: pt.slice(0, colon), ptag: pt.slice(colon + 1), flags: r.flags, ...(info ? { info } : {}), ...(ru ? { ru } : {}), ...(via ? { via } : {}), ...(twins.length ? { twins } : {}) };
  }
  hitById(id: string): Hit | undefined {
    const i = this.at.get(id);
    return i === undefined ? undefined : this.hit(i);
  }

  /** Сколько разных слов: одинаковые на вид статьи считаются одним. */
  total = 0;
  /** У скольких из них есть перевод. */
  withRu = 0;
  private wordCards: Map<string, number> | null = null;
  /** Карточка повторений → статья. */
  idOfCard(card: string): string | undefined {
    if (card.startsWith('d:')) return this.hitById(card.slice(2))?.id;
    if (!this.wordCards) {
      this.wordCards = new Map();
      for (const x of this.ruIndex) {
        const word = this.info[this.rows[x.row]!.id]?.word;
        if (word && !this.wordCards.has(word)) this.wordCards.set(word, x.row);
      }
    }
    const row = card.startsWith('w:') ? this.wordCards.get(card.slice(2)) : undefined;
    return row === undefined ? undefined : this.rows[row]!.id;
  }

  /** Все слова с такой начальной формой (без учёта регистра и ударения). */
  byLemma(lemma: string): Hit[] {
    const w = lemma.toLowerCase();
    const found: number[] = [];
    for (let cut = 0; cut <= w.length; cut++) {
      const stem = w.slice(0, cut);
      for (let i = this.lower(stem); i < this.rows.length && this.rows[i]!.stem === stem; i++) if (this.rows[i]!.end === w.slice(cut)) found.push(i);
    }
    return this.group(found, found.length).list.map((i) => this.hit(i));
  }

  /** Другие слова с переводом, которые пишутся так же: му́ка — мука́, трус (кролик) — трус (землетрясение). */
  namesakes(h: Hit): Hit[] {
    const mine = new Set((h.ru ?? []).map(ruKey));
    return this.byLemma(h.lemma).filter((x) => x.id !== h.id && x.card !== h.card && x.lemma === h.lemma && x.ru && !x.ru.some((r) => mine.has(ruKey(r))));
  }

  /** Слово typed, у которого есть перевод ru: ответ ученика верный, хотя урок ждал другое слово. */
  alsoMeans(typed: string, ru: string): Hit | undefined {
    const [word, want] = [searchKey(typed.trim()), ruKey(ru)];
    return this.lookup(typed.trim()).find((h) => searchKey(h.lemma) === word && h.ru?.some((r) => ruKey(r) === want));
  }

  /** Другие слова той же части речи, у которых есть такой же перевод: сначала слова из уроков и тем. */
  sameRu(h: Hit, limit = 8): Hit[] {
    const keys = new Set((h.ru ?? []).map(ruKey));
    const kind = (pos: string) => (pos === 'participle' ? 'adj' : pos);
    const out = new Map<string, Hit>();
    const add = (row: number) => {
      const y = this.hit(row);
      if (y.id !== h.id && y.lemma !== h.lemma && kind(y.pos) === kind(h.pos)) out.set(y.id, y);
    };
    for (const x of this.ruIndex) {
      if (out.size >= limit) break;
      if (x.keys.some((k) => keys.has(k))) add(x.row);
    }
    for (const row of this.ruText?.same(keys) ?? []) {
      if (out.size >= limit) break;
      if (!this.info[this.rows[row]!.id]) add(row);
    }
    return [...out.values()];
  }

  /**
   * Слова с переводом, которые подходят под фильтр, — в порядке списков переводов (сначала самые нужные).
   * «так» — и прыслоўе, и часціца, «дурны» — и прымета, и назоўнік: с одним и тем же переводом это одно слово
   * (слово курса важнее). Свои списки ученика (ids) показываются как есть.
   */
  words(filter?: Filter): Hit[] {
    const keep = this.keep(filter);
    const all = this.ruIndex.filter((x) => keep(x.row)).map((x) => this.hit(x.row));
    return (filter?.ids ? all : sameOnce(all.filter((h) => !h.info!.twin))).sort((a, b) => a.info!.tier - b.info!.tier);
  }

  /** Все статьи с переводом, кроме редких значений слов-двойников. */
  translated(): Hit[] {
    return this.ruIndex.map((x) => this.hit(x.row)).filter((h) => !h.info!.twin);
  }

  /** Все статьи, у которых есть форма q. */
  private formRows(q: string): Map<number, FormMatch> {
    const out = new Map<number, FormMatch>();
    const variants = q[0] === 'у' ? [q, `ў${q.slice(1)}`] : q[0] === 'ў' ? [q, `у${q.slice(1)}`] : [q];
    for (const v of variants) {
      for (let cut = 0; cut <= v.length; cut++) {
        const stem = v.slice(0, cut);
        const end = v.slice(cut);
        for (let i = this.lower(stem); i < this.rows.length && this.rows[i]!.stem === stem; i++) {
          const r = this.rows[i]!;
          const groups = this.pat(r.pat).filter((g) => g.end === end);
          if (!groups.length) continue;
          const old = out.get(i);
          const tags = groups.flatMap((g) => g.tags.map((x) => x.t));
          const V = countVowels(stem);
          if (old) old.t.push(...tags);
          else out.set(i, { f: v, s: groups.map((g) => stressOf(g.stress, r.base, V)).find(Boolean) ?? 0, t: tags });
        }
      }
    }
    return out;
  }

  /** Насколько статья важна ученику: слова из уроков и тем впереди, непроверенные записи позади. */
  private weight(i: number): number {
    const r = this.rows[i]!;
    const info = this.info[r.id];
    const pos = this.ptags[r.ptag]!;
    return (info ? 130 - info.tier * 25 + (info.word ? 5 : 0) : this.ruText?.line(i) ? 8 : 0) - (r.flags.includes('o') || r.flags.includes('b') ? 70 : r.flags.includes('u') ? 35 : r.flags.includes('r') ? 10 : 0) - (r.caps ? 12 : 0) - (pos.startsWith('participle') ? 8 : 0);
  }

  private keep(f: Filter | undefined): (i: number) => boolean {
    if (!f) return () => true;
    const ids = f.ids ? new Set(f.ids.map((id) => this.at.get(id)).filter((i) => i !== undefined).map((i) => this.rep[i]!)) : null;
    return (row) => {
      const i = this.rep[row]!;
      const r = this.rows[i]!;
      const info = this.info[r.id];
      return (
        (!f.pos || this.ptags[r.ptag]!.startsWith(`${f.pos}:`)) &&
        (!f.theme || !!info?.themes?.includes(f.theme)) &&
        (!f.tier || info?.tier === f.tier) &&
        (!f.section || !!info?.lesson?.startsWith(`${f.section}-`)) &&
        (!ids || ids.has(i))
      );
    };
  }

  search(query: string, filter?: Filter, limit = 40): SearchResult {
    const q = queryKey(query);
    const keep = this.keep(filter);
    const lemmaOf = (i: number) => this.rows[i]!.stem + this.rows[i]!.end;
    const top = (scored: Array<[number, number]>) => this.group(scored.sort((a, b) => b[1] - a[1] || lemmaOf(a[0]).length - lemmaOf(b[0]).length || a[0] - b[0]).map(([i]) => i), limit);

    if (!q) {
      const all: Array<[number, number]> = [];
      if (filter && Object.values(filter).some((v) => v !== undefined)) for (let i = 0; i < this.rows.length; i++) if (keep(i)) all.push([i, this.info[this.rows[i]!.id] ? 1 : 0]);
      // слова с переводом — первыми, дальше по алфавиту
      all.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      const g = this.group(all.map(([i]) => i), limit);
      return { be: g.list.map((i) => this.hit(i)), beTotal: g.total, ru: [], ruTotal: 0, maybe: [] };
    }

    // 1) слова, у которых запрос — форма или начало формы
    const found = new Map<number, number>();
    const add = (i: number, score: number) => {
      if (keep(i) && score > (found.get(i) ?? -1e9)) found.set(i, score);
    };
    const exact = this.formRows(q);
    for (const [i] of exact) add(i, (lemmaOf(i) === q ? 1000 : 800) + this.weight(i));
    const starts = q[0] === 'у' ? [q, `ў${q.slice(1)}`] : [q];
    for (const v of starts) {
      for (let i = this.lower(v); i < this.rows.length && this.rows[i]!.stem.startsWith(v); i++) add(i, 400 - Math.min(60, lemmaOf(i).length * 3) + this.weight(i));
      for (let cut = 0; cut < v.length; cut++) {
        const stem = v.slice(0, cut);
        const rest = v.slice(cut);
        for (let i = this.lower(stem); i < this.rows.length && this.rows[i]!.stem === stem; i++) {
          const r = this.rows[i]!;
          if (r.end.startsWith(rest)) add(i, 400 - Math.min(60, lemmaOf(i).length * 3) + this.weight(i));
          else if (this.pat(r.pat).some((g) => g.end.startsWith(rest))) add(i, 250 - Math.min(60, lemmaOf(i).length * 3) + this.weight(i));
        }
      }
    }
    const beTop = top([...found]);
    const be = beTop.list.map((i) => {
      const m = exact.get(i);
      return this.hit(i, m && m.f !== lemmaOf(i) ? m : undefined);
    });

    // 2) по русскому переводу
    const rq = ruKey(query);
    const rw = ruWords(query);
    const ruFound: Array<[number, number]> = [];
    // «молоко» — точный перевод слова «малако»: тогда редкие похожие слова без перевода только мешают
    let known = false;
    // «дом» по-русски пишется так же: статья уже показана среди беларусских слов, повторять её незачем
    const inBe = new Set(beTop.list.map((i) => this.rep[i]!));
    if (rw.length) {
      for (const { row, keys, words } of this.ruIndex) {
        if (!keep(row)) continue;
        const score = ruScore(rq, rw, keys, words);
        if (!score) continue;
        const total = score + this.weight(row) - Math.min(40, keys[0]!.length);
        if (total > 800) known = true;
        if (!inBe.has(this.rep[row]!)) ruFound.push([row, total]);
      }
      for (const [row, score] of this.ruText?.find(query) ?? []) {
        if (!keep(row) || this.info[this.rows[row]!.id]) continue;
        const total = score + this.weight(row) - Math.min(40, this.ruText!.line(row).length);
        if (score === 900) known = true;
        if (!inBe.has(this.rep[row]!)) ruFound.push([row, total]);
      }
    }
    const ruTop = top(ruFound);
    const ru = ruTop.list.map((i) => this.hit(i));

    // 3) такой формы нет — другое написание (план → плян), а если нет совсем ничего, то и опечатки
    const shown = new Set([...be, ...ru].map((h) => h.id));
    const maybe = exact.size || q.length < 3 ? [] : this.suggest(q, keep, 8, !found.size && !ruFound.length).filter((h) => !shown.has(h.id) && (!known || h.info));
    return { be, beTotal: beTop.total, ru, ruTotal: ruTop.total, maybe };
  }

  /** «Возможно, вы имели в виду»: официальное написание → тарашкевица, затем похожие буквы, затем опечатки. */
  suggest(q: string, keep: (i: number) => boolean = () => true, limit = 8, typos = true): Hit[] {
    const best = new Map<number, { score: number; via?: FormMatch }>();
    const add = (i: number, score: number, m?: FormMatch) => {
      if (!keep(i)) return;
      const total = score + this.weight(i) - (m && m.f !== this.rows[i]!.stem + this.rows[i]!.end ? 30 : 0);
      if (total > (best.get(i)?.score ?? -1e9)) best.set(i, { score: total, ...(m && m.f !== this.rows[i]!.stem + this.rows[i]!.end ? { via: m } : {}) });
    };
    // план → плян, снег ← сьнег, клас → кляса
    for (const c of [novyWord(q), ...[...baseCandidates(q), ...loanCandidates(q)].map((x) => novyWord(x.text))]) for (const [i, m] of this.formRows(c)) add(i, 600, m);
    for (const [i, m] of this.looseRows(q)) add(i, 450, m);
    // одна опечатка — среди всех форм
    if (typos) for (const e of edits1(q)) for (const [i, m] of this.formRows(e)) add(i, 300, m);
    // две — только среди начальных форм и только если вариантов мало
    if (typos && best.size < 4 && q.length > 4) {
      for (let i = 0; i < this.rows.length; i++) {
        const lemma = this.rows[i]!.stem + this.rows[i]!.end;
        if (Math.abs(lemma.length - q.length) <= 2 && within(q, lemma, 2) <= 2) add(i, 150);
      }
    }
    const order = [...best].sort((a, b) => b[1].score - a[1].score || a[0] - b[0]).map(([i]) => i);
    return this.group(order, limit).list.map((i) => this.hit(i, best.get(i)!.via));
  }

  /** Формы, которые отличаются только мягким знаком, апострофом, «ў/у», «ё/е/я/э», «ы/і», «о/а», «ґ/г». */
  private looseRows(q: string): Map<number, FormMatch> {
    if (!this.looseStems) {
      this.looseStems = new Map();
      this.rows.forEach((r, i) => {
        const k = loose(r.stem);
        const list = this.looseStems!.get(k);
        if (list) list.push(i);
        else this.looseStems!.set(k, [i]);
      });
    }
    const out = new Map<number, FormMatch>();
    const lq = loose(q);
    for (let cut = 0; cut <= lq.length; cut++) {
      for (const i of this.looseStems.get(lq.slice(0, cut)) ?? []) {
        const r = this.rows[i]!;
        for (const g of this.pat(r.pat)) {
          if (loose(g.end) !== lq.slice(cut) || out.has(i)) continue;
          out.set(i, { f: r.stem + g.end, s: stressOf(g.stress, r.base, countVowels(r.stem)), t: g.tags.map((x) => x.t) });
        }
      }
    }
    return out;
  }

  /**
   * Что значит слово, на которое нажали. Если ударение известно, статьи с другим ударением отбрасываются
   * (за́мак — замо́к); сначала слова с переводом.
   */
  lookup(form: string, stress = 0, limit = 6): Hit[] {
    const found = [...this.formRows(queryKey(form))];
    const fits = stress ? found.filter(([, m]) => !m.s || m.s === stress) : found;
    const list = fits.length ? fits : found;
    const lemmaKey = queryKey(form);
    const order = list
      .map(([i, m]) => ({ i, m, w: this.weight(i) + (this.rows[i]!.stem + this.rows[i]!.end === lemmaKey ? 20 : 0) + (stress && m.s === stress ? 15 : 0) }))
      .sort((a, b) => b.w - a.w || a.i - b.i);
    const via = new Map(order.map((x) => [x.i, x.m]));
    return this.group(order.map((x) => x.i), limit).list.map((i) => this.hit(i, via.get(i)));
  }
}

function edits1(q: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= q.length; i++) {
    const a = q.slice(0, i);
    const b = q.slice(i);
    if (b) out.add(a + b.slice(1));
    if (b.length > 1) out.add(a + b[1] + b[0] + b.slice(2));
    for (const c of LETTERS) {
      out.add(a + c + b);
      if (b) out.add(a + c + b.slice(1));
    }
  }
  out.delete(q);
  return out;
}
