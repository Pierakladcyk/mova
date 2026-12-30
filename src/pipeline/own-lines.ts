/**
 * Чьи это строки словаря.
 *
 * Строка словаря — формы одного слова. Но написание часто совпадает с формой другого слова: «гадаў» — это формы
 * слова «гад», а не «год»; «гульнём» — глагол «гульнуць», а не «гульня»; «разьдзела» — глагол «разьдзець», а не
 * «разьдзел». Поэтому для каждой статьи отделяем её собственные строки от чужих: таблица слова должна состоять
 * только из его форм.
 */
import { countVowels, isVowel } from '../core/text/normalize.ts';
import { bareStart, isReflexive, soundTwins } from './twins.ts';

export interface OwnForm { f: string; t: string; s: string; src: string; ref?: string }
export interface OwnLexeme { id: string; lemma: string; pos: string; ptag: string; forms: OwnForm[] }

const keyOf = (x: OwnLexeme): string => x.lemma.toLowerCase();
/** Форма есть у слова: «увайшла» в официальной норме — это и «ўвайшла» словаря, а «імхі» — и «мхі». */
const includes = (set: ReadonlySet<string>, f: string): boolean => set.has(f) || soundTwins(f, (x) => set.has(x)).length > 0;
const isPlural = (t: string): boolean => /^[NGDAILQ]P$/.test(t);
const PLURAL_END = /([ая](м|мі|х|ў)|[оё][мхў]|[эе]й|[ыі])$/;
/** Прыслоўі, злучнікі и другие неизменяемые слова законно стоят в чужих строках: «добра» — в строке «добры». */
const INFLECTED = new Set(['noun', 'adj', 'participle', 'verb']);
const FIXED = new Set(['adv', 'conj', 'prep', 'part', 'intj', 'other']);
/** Метка начальной формы. */
const BASE_TAG: Record<string, RegExp> = { noun: /^(NS|[MFN]NS)$/, adj: /^[MF]NS$/, participle: /^MNS$/, verb: /^0$/ };
/** Строка «про это слово», если его формы — большая её часть. */
const MOST = 0.6;
/** Творны жаночага роду на -ь: сольлю, моладзьдзю, ночча. */
const F3_INSTR = /(льлю|ньню|дзьдзю|цьцю|зьзю|сьсю|жжу|шшу|ччу|ццу)$/;

export class OwnLines {
  /** Строка → сколько её форм есть у каждой статьи. */
  private readonly cover = new Map<number, Map<OwnLexeme, number>>();
  private readonly sets = new Map<OwnLexeme, Set<string>>();
  /** Творны адзіночнага: он у каждого рода и каждого ударения свой (валкай — валком, ва́дай — вадо́й). */
  private readonly instr = new Map<OwnLexeme, Set<string>>();
  private readonly lineForms: ReadonlyMap<number, readonly string[]>;
  private readonly formLines: ReadonlyMap<string, readonly number[]>;
  private readonly names: ReadonlySet<number>;

  /** `names` — строки, записанные с большой буквы: в них собственные имена. */
  constructor(lexemes: Iterable<OwnLexeme>, lineForms: ReadonlyMap<number, readonly string[]>, formLines: ReadonlyMap<string, readonly number[]>, names: ReadonlySet<number> = new Set()) {
    this.lineForms = lineForms;
    this.formLines = formLines;
    this.names = names;
    for (const x of lexemes) this.add(x);
  }

  add(x: OwnLexeme): void {
    const set = new Set(x.forms.filter((y) => y.t !== '?').map((y) => y.f));
    this.sets.set(x, set);
    this.instr.set(x, new Set(x.pos === 'noun' ? x.forms.filter((y) => y.t === 'IS').map((y) => y.f) : []));
    for (const line of this.linesOf(x)) {
      const row = this.cover.get(line) ?? this.cover.set(line, new Map()).get(line)!;
      row.set(x, this.lineForms.get(line)!.reduce((n, f) => n + (includes(set, f) ? 1 : 0), 0));
    }
  }

  remove(x: OwnLexeme): void {
    for (const line of this.linesOf(x)) this.cover.get(line)?.delete(x);
    this.sets.delete(x);
    this.instr.delete(x);
  }

  /** Все строки, где встретилась хоть одна форма статьи. */
  linesOf(x: OwnLexeme): Set<number> {
    const out = new Set<number>();
    for (const f of this.sets.get(x) ?? []) for (const line of this.formLines.get(f) ?? []) out.add(line);
    return out;
  }

  /** Строка записана под этим словом. */
  isBase(x: OwnLexeme, line: number): boolean {
    return bareStart(this.lineForms.get(line)![0]!) === bareStart(keyOf(x));
  }

  /** Строка принадлежит слову: записана под ним, или это его формы больше, чем чьи-нибудь ещё, или оно в ней второе. */
  owns(x: OwnLexeme, line: number): boolean {
    if (this.isBase(x, line)) return this.opens(x, line);
    const row = this.cover.get(line);
    const n = row?.get(x) ?? 0;
    if (!row || !n) return false;
    const all = this.lineForms.get(line)!;
    const set = this.sets.get(x)!;
    // «вяну, вяне… вянуць, завяну… завянуць»: в строке начальная форма глагола и ещё несколько его форм;
    // а «вымаляць» в строке «вымаліць, вымалю…» — просто «яны вымаляць»: всё это есть у глагола, чья строка
    if (x.pos === 'verb' && all.some((f) => bareStart(f) === bareStart(keyOf(x))) && (n >= 3 || includes(set, all[0]!))) {
      const here = all.filter((f) => includes(set, f));
      if (![...row].some(([y, m]) => y !== x && m > n && here.every((f) => includes(this.sets.get(y)!, f)))) return true;
    }
    // «абапіваю, абапіваемся…» — глагол и его возвратная пара записаны вместе: у каждого своя половина строки
    const back = isReflexive(keyOf(x));
    const fs = x.pos === 'verb' ? all.filter((f) => isReflexive(f) === back) : all;
    const shared = fs.filter((f) => includes(set, f));
    if (!shared.length) return false;
    // соперники — слова, которым подходят те же самые формы
    const rivals: OwnLexeme[] = [];
    let rival = 0;
    // «рага, рагам, рагом…» — это «рог» (рага); у второго слова «рог» (рогу) тут только часть форм
    const twin = [...row].some(([y, m]) => y !== x && keyOf(y) === keyOf(x) && m > n);
    for (const [y, m] of row) {
      if (y === x || keyOf(y) === keyOf(x)) continue;
      const other = this.sets.get(y)!;
      // «інфанта, інфантам, інфантаў…» — это «інфант», хотя строка открывается и словом «інфанта» (інфантай)
      if (!shared.some((f) => includes(other, f)) || (!twin && this.isBase(y, line) && this.isNamesake(y, line))) continue;
      rivals.push(y);
      rival = Math.max(rival, m);
    }
    if (includes(set, fs[0]!)) {
      if (this.opensOther(x, line)) return false;
      // одна форма из длинной строки ещё ничего не значит: «дальлю» есть и у слова «даль», и у глагола «даліць»;
      // но «пячэй, пячам, пячамі, пячах» — явно множественное число слова «печ»
      if (n / fs.length < 0.3 && (rival > 0 || x.pos !== 'noun' || !fs.every((f) => PLURAL_END.test(f)))) return false;
      return n > rival || (n === rival && !rivals.some((y) => this.opens(y, line) && !this.hasFuller(y, line))) || this.isPluralLine(x, line) || this.isPluralOf(x, line);
    }
    // в строке бывает два слова: «біты, нябіты…» — у второго свои формы, которых нет у первого
    const mine = shared.filter((f) => !rivals.some((y) => includes(this.sets.get(y)!, f)));
    if (mine.length / n < 0.6 || (mine.length < 3 && n / fs.length < 0.6)) return false;
    // а догадка о заимствовании («кланаў» → «клянаў») чужую строку своей не делает, если у слова есть собственная
    return mine.length * 2 >= set.size || x.forms.some((y) => y.ref !== 'loan' && mine.includes(y.f)) || ![...this.linesOf(x)].some((own) => this.isBase(x, own));
  }

  /**
   * Строка открывается этим словом и рассказывает о нём: «ярка, яркам, ярком, яркоў…» — не прыслоўе «ярка», а формы слова
   * «ярок»; «валка, валкам, валком…» — не «валка», а «валок».
   */
  private opens(x: OwnLexeme, line: number): boolean {
    return this.isBase(x, line) && !this.isNamesake(x, line) && !(FIXED.has(x.pos) && this.lineForms.get(line)!.length > 3);
  }

  private hasInstr(x: OwnLexeme, line: number): boolean {
    const is = this.instr.get(x);
    return !!is?.size && this.lineForms.get(line)!.some((f) => is.has(f));
  }

  /**
   * Строка открывается этим же словом, но она о другом: «валка, валкам, валком, валкоў…» без «валкай» — это Родны слова
   * «валок», а у слова «валка» есть своя строка с Творным.
   */
  isNamesake(x: OwnLexeme, line: number): boolean {
    if (x.pos !== 'noun' || !this.instr.get(x)?.size || this.lineForms.get(line)!.length < 4 || this.hasInstr(x, line)) return false;
    return (this.formLines.get(keyOf(x)) ?? []).some((own) => own !== line && this.isBase(x, own) && this.hasInstr(x, own));
  }

  /** В строке стоит Творны другого рода: «батыяльлю» при мужском «батыяль», «Копысем» при жаночым «Копысь». */
  private clashes(x: OwnLexeme, line: number): boolean {
    const all = this.lineForms.get(line)!;
    const stem = keyOf(x).replace(/[аяоёеь]$/, '');
    const has = (re: RegExp) => all.some((f) => f.startsWith(stem) && re.test(f.slice(stem.length)));
    const kind = x.ptag.slice(5);
    if (kind === 'F2') return has(/^([ая]м|[оё]м|ем)$/) && !has(/^([аяоёеэ][йю])$/);
    if (kind === 'F3') return has(/^[её]м$/);
    if (kind === 'N1') return has(/^([аяоё][йю])$/) && !has(/^([ая]м|[оё]м|ем)$/);
    return kind === 'M1' && keyOf(x).endsWith('ь') && all.some((f) => F3_INSTR.test(f) && f.startsWith(stem));
  }

  /**
   * Существительное, чья начальная форма в словаре встретилась, но самого слова там нет: «адсадка» — это Родны слова
   * «адсадак», «выбег» — прошлы час («выбег, выбегла, выбеглі»), «ва́да» — формы слова «вада́». Настоящее слово записано
   * со своим Творным либо отдельной строкой, которую больше никто не объясняет.
   */
  isUnwritten(x: OwnLexeme): boolean {
    const set = this.sets.get(x);
    if (!set?.size || x.pos !== 'noun' || !/^N....[MFN][123]$/.test(x.ptag) || !x.forms.some((y) => y.t === 'NS')) return false;
    if ([...this.instr.get(x)!].some((f) => this.stands(x, f))) return false;
    // «будучае», «рукапашная» выросли из прыметы и законно стоят в её строке
    if (/(ая|яя|ае|яе|ое)$/.test(keyOf(x))) return false;
    const clash = [...this.linesOf(x)].some((line) => this.isBase(x, line) && this.clashes(x, line));
    for (const line of this.linesOf(x)) {
      const all = this.lineForms.get(line)!;
      const here = all.filter((f) => includes(set, f));
      if (this.isBase(x, line)) {
        if (all.length === 1) return false;
        if (all.length > 2 && this.clashes(x, line)) continue;
      } else if (here.length * 2 < all.length) continue;
      // своя строка — с Творным другого рода, а эту открывает другое слово: «пістоля, пістоляй…» при «пістоль, пістольлю»
      if (clash && !this.isBase(x, line) && [...this.cover.get(line)!.keys()].some((y) => y !== x && y.pos === x.pos && this.opens(y, line))) continue;
      if (![...this.cover.get(line)!].some(([y, m]) => y !== x && here.every((f) => includes(this.sets.get(y)!, f)) && (m > here.length || this.hasInstr(y, line)))) return false;
    }
    return true;
  }

  /** Записанное слово с той же начальной формой, чей Творны стоит в строке: «кучма́, кучмой» при «ку́чма». */
  writtenTwin(x: OwnLexeme): OwnLexeme | undefined {
    for (const line of this.linesOf(x)) {
      if (!this.isBase(x, line)) continue;
      for (const y of this.cover.get(line)!.keys()) if (y !== x && y.pos === x.pos && keyOf(y) === keyOf(x) && y.ptag.slice(5) === x.ptag.slice(5) && this.hasInstr(y, line)) return y;
    }
    return undefined;
  }

  /**
   * «чох, чохам, чоху…»: такие формы есть и у слова «чоха», но «чох» у него — только Родны множнага, а его строка
   * записана отдельно. Раз в строке есть адзіночны лік, это другое слово (чох, Юлій), а не множественное число.
   */
  private opensOther(x: OwnLexeme, line: number): boolean {
    if (x.pos !== 'noun') return false;
    const fs = this.lineForms.get(line)!;
    const tags = (f: string) => x.forms.filter((y) => y.t !== '?' && bareStart(y.f) === bareStart(f)).map((y) => y.t);
    const first = tags(fs[0]!);
    if (!first.length || !first.every((t) => /^[GA]P$/.test(t))) return false;
    if (![...this.linesOf(x)].some((own) => own !== line && this.isBase(x, own))) return false;
    return fs.some((f) => {
      const t = tags(f);
      return t.length ? !t.some(isPlural) : !PLURAL_END.test(f);
    });
  }

  /**
   * У слова есть другая, более полная строка: «бака, бакай, бакам…» — жаночы род, а «бака, бакам, бакамі…» без «бакай» —
   * это Родны слова «бак», у которого начальная форма записана отдельно.
   */
  private hasFuller(x: OwnLexeme, line: number): boolean {
    const here = this.cover.get(line)?.get(x) ?? 0;
    for (const own of this.linesOf(x)) if (own !== line && this.isBase(x, own) && (this.cover.get(own)?.get(x) ?? 0) > here) return true;
    return false;
  }

  /** «стрэлы, стрэл, стрэлам…» — отдельная строка множественного числа слова «страла», хотя такие формы есть и у «стрэл». */
  private isPluralLine(x: OwnLexeme, line: number): boolean {
    if (x.pos !== 'noun') return false;
    const fs = this.lineForms.get(line)!;
    const tags = (f: string) => x.forms.filter((y) => y.f === f).map((y) => y.t);
    if (!tags(fs[0]!).includes('NP') || fs.filter((f) => tags(f).some(isPlural)).length < 3) return false;
    const oblique = new Set(x.forms.filter((y) => /^[DIL]P$/.test(y.t)).map((y) => y.f));
    for (const own of this.linesOf(x)) if (this.isBase(x, own) && this.lineForms.get(own)!.some((f) => oblique.has(f))) return false;
    return true;
  }

  /** «паскрэбкі» — множественное число от «паскрэбак» с тем же ударением: их строки общие; а «каралі» (бусы) — не от «кароль». */
  private isPluralOf(x: OwnLexeme, line: number): boolean {
    if (x.pos !== 'noun' || x.ptag[5] !== 'P') return false;
    const own = new Set(x.forms.filter((y) => y.t === 'NP' && y.f === keyOf(x)).map((y) => y.s));
    for (const y of this.cover.get(line)!.keys()) {
      if (y !== x && y.pos === 'noun' && this.isBase(y, line) && y.forms.some((f) => f.t === 'NP' && f.f === keyOf(x) && own.has(f.s))) return true;
    }
    return false;
  }

  /** Форма стоит хотя бы в одной собственной строке слова. */
  stands(x: OwnLexeme, form: string): boolean {
    return (this.formLines.get(form) ?? []).some((line) => this.owns(x, line));
  }

  /** Обе формы стоят в одной строке. */
  together(a: string, b: string): boolean {
    const lines = this.formLines.get(b);
    return !!lines && (this.formLines.get(a) ?? []).some((line) => lines.includes(line));
  }

  hasOwn(x: OwnLexeme): boolean {
    for (const line of this.linesOf(x)) if (this.owns(x, line)) return true;
    return false;
  }

  /** Форму слова `x` объясняет другое слово, которому и принадлежит строка. */
  private explained(x: OwnLexeme, form: string): boolean {
    return (this.formLines.get(form) ?? []).some((line) => {
      for (const y of this.cover.get(line)?.keys() ?? []) if (y !== x && includes(this.sets.get(y)!, form) && this.owns(y, line)) return true;
      return false;
    });
  }

  /**
   * Слова в словаре нет: из всех его форм (`total`) совпало меньше половины, и каждая из них — форма другого слова.
   * Так «хітруны» (женщина) собиралась из одной формы слова «хітрун».
   */
  isGhost(x: OwnLexeme, total: number): boolean {
    const set = this.sets.get(x);
    if (!set || !set.size || !INFLECTED.has(x.pos) || set.size / total >= 0.5 || this.hasOwn(x)) return false;
    return [...set].every((f) => this.explained(x, f));
  }

  /**
   * Слово в словаре записано: в какой-нибудь строке с его начальной формой нет другого слова, которому подходят все те же
   * формы и ещё что-то. «Ранэт» стоит только в строке «ранэта, ранэт, ранэтай…» — это Родны множнага, а не отдельное слово.
   */
  attested(x: OwnLexeme): boolean {
    const w = bareStart(keyOf(x));
    for (const line of new Set([w, `ў${w.slice(1)}`, `і${w}`].filter((f) => bareStart(f) === w).flatMap((f) => this.formLines.get(f) ?? []))) {
      // «Каралёў, Каралёва…» — фамилия, а не прымета «каралёў»
      if (x.ptag === 'APP' && this.names.has(line)) continue;
      const all = this.lineForms.get(line)!;
      if (all.length === 1 || this.isBase(x, line)) return true;
      const row = this.cover.get(line);
      const n = row?.get(x) ?? 0;
      const here = all.filter((f) => includes(this.sets.get(x)!, f));
      // имя, которое выросло из прыметы («будучае», «рукапашная»), законно стоит в её строке
      const fuller = ([y, m]: [OwnLexeme, number]) => bareStart(keyOf(y)) !== w && !(x.pos === 'noun' && (y.pos === 'adj' || y.pos === 'participle')) && (m > n || (m === n && this.isBase(y, line))) && here.every((f) => includes(this.sets.get(y)!, f));
      if (![...(row ?? [])].some(fuller)) return true;
    }
    return false;
  }

  /**
   * Слова в словаре нет, а каждая его форма принадлежит записанным словам: «замерзці» при «замерзнуць», «шале» (домик) в
   * строке «шал, шале…». Множналікавыя имена («вілкі» — ухват) и имена, которые склоняются как прыметы («пірожнае»,
   * «набярэжная»), остаются: их формы законно записаны в строке другого слова.
   */
  isUnattested(x: OwnLexeme): boolean {
    const set = this.sets.get(x);
    if (!set || !set.size || !INFLECTED.has(x.pos) || /^NC...P|^N.....?5$/.test(x.ptag) || this.attested(x)) return false;
    const w = bareStart(keyOf(x));
    return [...set].every((f) => (this.formLines.get(f) ?? []).some((line) => {
      for (const y of this.cover.get(line)?.keys() ?? []) if (bareStart(keyOf(y)) !== w && this.sets.get(y)!.has(f) && this.attested(y)) return true;
      return false;
    }));
  }

  /** Начальной формы слова в словаре нет: записано только «воплескі, воплескам…», «здойваецца» или «замёрз». */
  isHeadless(x: OwnLexeme): boolean {
    const base = x.pos === 'noun' && /[PU]/.test(x.ptag[5] ?? '') ? /^(NP|PNP)$/ : BASE_TAG[x.pos];
    return !!base && !x.ptag.endsWith('0') && !x.forms.some((y) => base.test(y.t));
  }

  /**
   * Слово без начальной формы собрано из чужих: «Бараны» (вёска) — из «Баранаў» в строке фамилии, «путана» — из «путаны,
   * путанай» в строке прыметы «путаны». О таком слове должна говорить целая строка: его формы — большая её часть, и нет
   * слова с начальной формой, которому подходят те же самые. Одна догадка о заимствовании («Гайна» → «Гайнэ») не в счёт.
   */
  isStray(x: OwnLexeme): boolean {
    const set = this.sets.get(x);
    if (!set || !set.size || !this.isHeadless(x)) return false;
    const back = isReflexive(keyOf(x));
    const sure = new Set(x.forms.filter((y) => y.t !== '?' && y.ref !== 'loan').map((y) => y.f));
    let variant = 0;
    let guesses = 0;
    for (const line of this.linesOf(x)) {
      const all = x.pos === 'verb' ? this.lineForms.get(line)!.filter((f) => isReflexive(f) === back) : this.lineForms.get(line)!;
      const here = all.filter((f) => includes(set, f));
      if (!here.length) continue;
      const headed = [...this.cover.get(line)!.keys()].filter((y) => y !== x && !this.isHeadless(y));
      if (here.length / all.length < MOST || headed.some((y) => here.every((f) => includes(this.sets.get(y)!, f)))) continue;
      if (all.length > 1 || includes(sure, all[0]!)) variant++;
      else guesses++;
    }
    if (!variant && guesses < 2) return true;
    // «замерзці» при записанном «замерзнуць», «зграбці» при «згрэбці»: большая часть форм — у другого слова той же части речи
    const others = new Map<OwnLexeme, number>();
    for (const f of set) {
      for (const y of new Set((this.formLines.get(f) ?? []).flatMap((line) => [...(this.cover.get(line)?.keys() ?? [])]))) {
        if (y !== x && y.pos === x.pos && !this.isHeadless(y) && this.sets.get(y)!.has(f)) others.set(y, (others.get(y) ?? 0) + 1);
      }
    }
    return [...others.values()].some((n) => n / set.size >= MOST);
  }

  /** Вся статья — догадка о заимствовании, которая попала в другое слово: «сір» (обращение) → «сыр». */
  isWrongGuess(x: OwnLexeme): boolean {
    const set = this.sets.get(x);
    if (!set || !set.size || !INFLECTED.has(x.pos) || !x.forms.every((y) => y.ref === 'loan')) return false;
    for (const line of this.linesOf(x)) {
      for (const y of this.cover.get(line)!.keys()) {
        if (y === x || y.pos !== x.pos || y.ptag[5] !== x.ptag[5] || y.forms.some((f) => f.ref === 'loan')) continue;
        if ([...set].every((f) => this.sets.get(y)!.has(f))) return true;
      }
    }
    return false;
  }

  /**
   * Формы, которые попали в статью по ошибке: написание подобрано догадкой о заимствовании («сигнал» → «сыгналь»),
   * а стоит только в строке другого слова («сыгналіць, сыгналь…»).
   */
  wrongForms(x: OwnLexeme): Set<string> {
    const out = new Set<string>();
    if (!INFLECTED.has(x.pos) || !this.hasOwn(x)) return out;
    const exact = x.forms.some((y) => y.ref !== 'loan' && y.f === keyOf(x));
    for (const y of x.forms) {
      if (y.ref !== 'loan' || out.has(y.f)) continue;
      // слово «бел» записано как есть, а «Бэлу» из отдельной строки — это имя Бэла
      if (exact && /^NC/.test(x.ptag) && this.formLines.get(y.f)!.every((l) => (this.names.has(l) && this.lineForms.get(l)!.length === 1) || !this.owns(x, l))) {
        out.add(y.f);
        continue;
      }
      // возвратные формы и дзеепрыслоўе («трасуючы») записаны в строке другого слова законно
      if (x.pos === 'verb' && (isReflexive(y.f) || (/^[RP]G$/.test(y.t) && this.formLines.get(y.f)!.some((l) => this.lineForms.get(l)![0] === y.f)))) continue;
      if (!this.stands(x, y.f)) out.add(y.f);
    }
    return out;
  }
}

/** Ударение формы; если оно не записано, его выдаёт буква ё: «бярвёны» — бярвё́ны. */
export function stressOf(f: string, s: string): string {
  if (s) return s;
  const at = f.indexOf('ё');
  return at >= 0 && at === f.lastIndexOf('ё') ? String(countVowels(f.slice(0, at + 1))) : '';
}

/** Номер последней гласной: на ней стоит ударение в окончаниях -ом, -ох, -оў (буква «о» бывает только под ударением). */
export const lastVowel = (f: string): string => String(countVowels(f));

/** Ударение стоит на окончании: дама́м, братка́м. */
export const endStressed = (f: string, s: string): boolean => s !== '' && s === lastVowel(f) && countVowels(f) > 0;

/** Гласная номер `n` (с единицы) входит в основу. */
export function stressInStem(stem: string, s: string): boolean {
  if (s === '' || s.includes(',')) return false;
  return Number(s) >= 1 && Number(s) <= [...stem].filter((ch) => isVowel(ch)).length;
}
