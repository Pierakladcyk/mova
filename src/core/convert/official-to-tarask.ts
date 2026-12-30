/**
 * Кандидаты написания в тарашкевице для формы в официальном правописании (наркамаўцы).
 * Используется ТОЛЬКО для сопоставления с словарём тарашкевицы: из кандидатов берутся те,
 * что есть в словаре (wordlist.txt). Сам конвертер ничего не «решает» за словарь.
 *
 * Слово представлено массивом единиц {ch, stressed}: так ударение (номер ударной гласной)
 * правильно переносится, даже если при конвертации меняется число букв или гласных.
 */
import { isVowel } from '../text/normalize.ts';

export interface Unit {
  ch: string;
  stressed: boolean;
}

export interface Candidate {
  text: string;
  /** Номера ударных гласных (1 — первая), может быть пусто или несколько (сложные слова). */
  stress: number[];
  /** Какие правила применены (для отчёта и отладки). */
  rules: string[];
}

const SOFT_VOWELS = new Set(['е', 'ё', 'ю', 'я', 'і']);
/** Согласные, перед мягкими вариантами которых з, с, ц, дз пишутся с ь (§ 99 учебника). */
const SOFTENABLE_NEXT = new Set(['б', 'в', 'з', 'л', 'м', 'н', 'п', 'с', 'ф', 'ц']);
const ASSIM = new Set(['з', 'с', 'ц']);
const MAX_VARIANTS = 64;

/** Разбор записи грамматической базы: «+» стоит после ударной гласной. */
export function parseMarked(marked: string): Unit[] {
  const units: Unit[] = [];
  for (const ch of marked.toLowerCase()) {
    if (ch === '+') {
      for (let i = units.length - 1; i >= 0; i--) {
        if (isVowel(units[i]!.ch)) {
          units[i]!.stressed = true;
          break;
        }
      }
      continue;
    }
    units.push({ ch, stressed: false });
  }
  return units;
}

function render(units: Unit[], rules: string[]): Candidate {
  let text = '';
  const stress: number[] = [];
  let v = 0;
  for (const u of units) {
    text += u.ch;
    if (isVowel(u.ch)) {
      v++;
      if (u.stressed) stress.push(v);
    }
  }
  return { text, stress, rules: [...rules] };
}

const U = (ch: string): Unit => ({ ch, stressed: false });

/** Позиция i — «мягкий» согласный: за ним мягкая гласная, ь или мягкий согласный. */
function isSoftAt(units: Unit[], i: number): boolean {
  const c = units[i]?.ch;
  if (!c || isVowel(c)) return false;
  const n = units[i + 1]?.ch;
  if (!n) return false;
  if (SOFT_VOWELS.has(n) || n === 'ь') return true;
  // цепочка идёт только через з, с, ц (они сами получают ь): «сьцьвярдзіць», но «сплю» без ь
  if (ASSIM.has(c) && SOFTENABLE_NEXT.has(n)) return isSoftAt(units, i + 1);
  return false;
}

type Variant = { units: Unit[]; rules: string[] };

/** Шаг, у которого в каждой точке есть выбор «оставить / изменить». */
function branch(variants: Variant[], step: (v: Variant) => Variant[]): Variant[] {
  const out: Variant[] = [];
  for (const v of variants) {
    for (const r of step(v)) {
      out.push(r);
      if (out.length >= MAX_VARIANTS) return out;
    }
  }
  return out;
}

/** 1) апостроф после з, с, дз, ц перед йотированной → ь (з’ява → зьява). */
function stepApostrophe(v: Variant): Variant[] {
  const u = v.units;
  const idx: number[] = [];
  for (let i = 1; i < u.length - 1; i++) {
    if ((u[i]!.ch === '’' || u[i]!.ch === "'") && ASSIM.has(u[i - 1]!.ch) && SOFT_VOWELS.has(u[i + 1]!.ch)) idx.push(i);
  }
  if (idx.length === 0) return [v];
  const nu = u.map((x, i) => (idx.includes(i) ? { ch: 'ь', stressed: false } : x));
  return [v, { units: nu, rules: [...v.rules, 'apostrophe→ь'] }];
}

/** 2) удвоения перед мягкой гласной: нн→ньн, лл→льл, сс→сьс, зз→зьз, цц→цьц, ддз→дзьдз. */
function stepGemination(v: Variant): Variant[] {
  const u = v.units;
  const sites: Array<{ at: number; kind: string }> = [];
  for (let i = 0; i < u.length - 2; i++) {
    const a = u[i]!.ch;
    const b = u[i + 1]!.ch;
    const c = u[i + 2]!.ch;
    if (a === b && ['н', 'л', 'с', 'з', 'ц'].includes(a) && SOFT_VOWELS.has(c)) sites.push({ at: i, kind: a });
    if (a === 'д' && b === 'д' && c === 'з' && SOFT_VOWELS.has(u[i + 3]?.ch ?? '')) sites.push({ at: i, kind: 'ддз' });
  }
  if (sites.length === 0) return [v];
  let res: Variant[] = [v];
  for (const s of sites) {
    res = branch(res, (cur) => {
      const nu = cur.units.slice();
      // индексы могли сдвинуться: ищем то же место по исходным единицам
      const pos = nu.indexOf(u[s.at]!);
      if (pos < 0) return [cur];
      if (s.kind === 'ддз') nu.splice(pos, 1, U('д'), U('з'), U('ь'));
      else nu.splice(pos + 1, 0, U('ь'));
      return [cur, { units: nu, rules: [...cur.rules, 'gemination+ь'] }];
    });
  }
  return res;
}

/** 3) з, с, ц, дз перед мягким согласным → зь, сь, ць, дзь (§ 99). */
function stepAssimilation(v: Variant): Variant[] {
  const u = v.units;
  const sites: Unit[] = [];
  for (let i = 0; i < u.length - 1; i++) {
    const c = u[i]!.ch;
    const isDz = c === 'з' && u[i - 1]?.ch === 'д';
    if (!ASSIM.has(c) && !isDz) continue;
    const next = u[i + 1]!.ch;
    if (next === 'ь') continue;
    // «дз» как следующий согласный
    const nextIsDz = next === 'д' && u[i + 2]?.ch === 'з';
    if (!SOFTENABLE_NEXT.has(next) && !nextIsDz) continue;
    const softPos = nextIsDz ? i + 2 : i + 1;
    if (isSoftAt(u, softPos)) sites.push(u[i]!);
  }
  if (sites.length === 0) return [v];
  let res: Variant[] = [v];
  for (const site of sites) {
    res = branch(res, (cur) => {
      const pos = cur.units.indexOf(site);
      if (pos < 0) return [cur];
      const nu = cur.units.slice();
      nu.splice(pos + 1, 0, U('ь'));
      return [cur, { units: nu, rules: [...cur.rules, 'assimilation+ь'] }];
    });
  }
  return res;
}

/** 4) Возвратная форма 2 ед.: -ешся → -есься, -ішся → -ісься (мыесься, робісься в словаре). */
function stepReflexive2sg(v: Variant): Variant[] {
  const u = v.units;
  const n = u.length;
  if (n < 4 || u[n - 3]!.ch !== 'ш' || u[n - 2]!.ch !== 'с' || u[n - 1]!.ch !== 'я') return [v];
  const nu = u.slice();
  nu.splice(n - 3, 1, U('с'), U('ь'));
  return [v, { units: nu, rules: [...v.rules, 'шся→сься'] }];
}

/** Основные кандидаты: правила орфографии, общие для всех слов. */
export function baseCandidates(marked: string): Candidate[] {
  let vs: Variant[] = [{ units: parseMarked(marked), rules: [] }];
  vs = branch(vs, stepApostrophe);
  vs = branch(vs, stepGemination);
  vs = branch(vs, stepAssimilation);
  vs = branch(vs, stepReflexive2sg);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const v of vs) {
    const c = render(v.units, v.rules);
    if (!seen.has(c.text)) {
      seen.add(c.text);
      out.push(c);
    }
  }
  return out;
}

/** Запасные кандидаты для заимствований (э, ы, мягкое л, вставное а, -іраваць). */
export function loanCandidates(marked: string): Candidate[] {
  const base = baseCandidates(marked);
  const out: Candidate[] = [];
  const seen = new Set(base.map((b) => b.text));
  const push = (units: Unit[], rule: string, from: Candidate) => {
    const c = render(units, [...from.rules, rule]);
    if (!seen.has(c.text)) {
      seen.add(c.text);
      out.push(c);
    }
  };
  for (const b of base) {
    const units0 = parseMarked(markFromCandidate(b));
    // вставное «а» и -іраваць сочетаются с заменой букв: кіламетр → кілямэтар, сістэматызіраваць → сыстэматызаваць
    const spelled: Unit[][] = [units0];
    // е → э после твёрдого согласного (газета → газэта); начальное е → э (Еўропа → Эўропа)
    const eIdx = units0.map((u, i) => (u.ch === 'е' && (i === 0 || (!isVowel(units0[i - 1]!.ch) && !['ь', 'й', '’', 'л'].includes(units0[i - 1]!.ch))) ? i : -1)).filter((i) => i >= 0);
    // і → ы после согласного (сігнал → сыгнал)
    const iIdx = units0.map((u, i) => (u.ch === 'і' && i > 0 && !isVowel(units0[i - 1]!.ch) && !['ь', 'й', '’', 'л', 'к', 'г', 'х'].includes(units0[i - 1]!.ch) ? i : -1)).filter((i) => i >= 0);
    // л + а/о/у → ля/лё/лю (план → плян, логіка → лёгіка); л перед согласным/в конце → ль
    const lIdx = units0.map((u, i) => (u.ch === 'л' ? i : -1)).filter((i) => i >= 0);
    const sites = [...eIdx.map((i) => ['e', i] as const), ...iIdx.map((i) => ['i', i] as const), ...lIdx.map((i) => ['l', i] as const)];
    if (sites.length > 0 && sites.length <= 6) {
      const total = 1 << sites.length;
      for (let mask = 1; mask < total && out.length < MAX_VARIANTS; mask++) {
        const nu = units0.map((u) => ({ ...u }));
        let ok = true;
        for (let k = 0; k < sites.length; k++) {
          if (!(mask & (1 << k))) continue;
          const [kind, i] = sites[k]!;
          if (kind === 'e') nu[i]!.ch = 'э';
          else if (kind === 'i') nu[i]!.ch = 'ы';
          else {
            const next = nu[i + 1]?.ch;
            if (next === 'а') nu[i + 1]!.ch = 'я';
            else if (next === 'о') nu[i + 1]!.ch = 'ё';
            else if (next === 'у') nu[i + 1]!.ch = 'ю';
            else if (next === undefined || (!isVowel(next) && next !== 'ь')) nu.splice(i + 1, 0, U('ь'));
            else ok = false;
          }
        }
        if (ok) {
          push(nu, 'loan-e/i/l', b);
          spelled.push(nu);
        }
      }
    }
    // вставное а: тэатр → тэатар, метр → мэтар (только конечное «-тр/-др/-бр/-гр/-кр/-пр/-фр/-зр»)
    for (const u of spelled) {
      const n = u.length;
      if (n >= 3 && u[n - 1]!.ch === 'р' && !isVowel(u[n - 2]!.ch)) {
        const nu = u.slice();
        nu.splice(n - 1, 0, U('а'));
        push(nu, 'loan-insert-а', b);
      }
      // -іраваць → -аваць (фарміраваць → фармаваць): убрать «ір» перед «ава/ую/уе…»
      const m = /[іы]р(?=ав|у[йюеі])/.exec(u.map((x) => x.ch).join(''));
      if (m) {
        const nu = u.slice();
        // перед «ір» стоит согласный: «мір» → «м»
        const cut = nu.splice(m.index, 2);
        // «армі́раваць» — «армава́ць, арму́ю»: ударный слог выпал, ударение встаёт туда же, где у всех глаголов на -аваць
        if (cut.some((x) => x.stressed)) {
          const at = nu[m.index]!.ch === 'у' ? m.index : m.index + 2;
          if (nu[at] && isVowel(nu[at]!.ch)) nu[at] = { ...nu[at]!, stressed: true };
        }
        push(nu, 'loan-іраваць', b);
      }
    }
  }
  return out;
}

/** Восстанавливает запись с «+» из кандидата (для повторного разбора). */
function markFromCandidate(c: Candidate): string {
  let v = 0;
  let out = '';
  for (const ch of c.text) {
    out += ch;
    if (isVowel(ch)) {
      v++;
      if (c.stress.includes(v)) out += '+';
    }
  }
  return out;
}
