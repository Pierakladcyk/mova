/**
 * Однокоренные слова по составу: только безопасные случаи, где оба слова точно есть в словаре.
 * Это подбор по правилам словообразования, а не сведения из источника, — так и подписано в карточке.
 */
import type { DictEngine, Hit } from './engine.ts';

export type RelKind = 'family' | 'base' | 'prefix' | 'reflexive' | 'noun' | 'adverb' | 'quality' | 'adj' | 'neg';
export interface Related {
  k: RelKind;
  hits: Hit[];
}

const PREFIXES = ['перад', 'пера', 'звыш', 'паў', 'най', 'пад', 'над', 'раз', 'рас', 'без', 'бяс', 'аба', 'ада', 'адаб', 'зне', 'вы', 'да', 'за', 'на', 'не', 'ня', 'па', 'пра', 'пры', 'аб', 'ад', 'уз', 'ус', 'са', 'у', 'з', 'с', 'а'];
const VERB_PREFIXES = PREFIXES.filter((p) => !['най', 'не', 'ня', 'паў', 'звыш', 'без', 'бяс', 'а'].includes(p));

/** Кандидаты в родственники: вид связи → начальные формы, которые стоит поискать. */
export function relatedLemmas(lemma: string, pos: string): Array<{ k: RelKind; pos: string[]; lemma: string }> {
  const w = lemma.toLowerCase();
  const out: Array<{ k: RelKind; pos: string[]; lemma: string }> = [];
  const push = (k: RelKind, p: string[], l: string) => {
    if (l !== w && l.length > 2) out.push({ k, pos: p, lemma: l });
  };
  if (pos === 'verb') {
    const refl = /(цца|ціся|чыся)$/.test(w);
    const plain = refl ? w.replace(/цца$/, 'ць').replace(/ціся$/, 'ці').replace(/чыся$/, 'чы') : w;
    if (refl) push('base', ['verb'], plain);
    else push('reflexive', ['verb'], w.replace(/ць$/, 'цца').replace(/ці$/, 'ціся').replace(/чы$/, 'чыся'));
    // прыставачныя: пісаць — напісаць; короткие глаголы («ліць» — «паліць») пропускаем
    if (w.length >= 5) for (const p of VERB_PREFIXES) push('prefix', ['verb'], p + w);
    for (const p of VERB_PREFIXES) if (w.startsWith(p) && w.length - p.length >= 5) push('base', ['verb'], w.slice(p.length));
    for (const [a, b] of [['аць', 'анне'], ['яць', 'янне'], ['іць', 'енне'], ['іць', 'энне'], ['ыць', 'энне'], ['ыць', 'анне'], ['ваць', 'ванне'], ['аць', 'ацце'], ['ыць', 'ыццё'], ['іць', 'іццё']] as const) if (plain.endsWith(a)) push('noun', ['noun'], plain.slice(0, -a.length) + b);
  }
  if (pos === 'adj' || pos === 'participle') {
    const stem = w.replace(/[ыі]$/, '');
    if (stem !== w) {
      push('adverb', ['adv'], `${stem}а`);
      push('quality', ['noun'], `${stem}асць`);
      push('quality', ['noun'], `${stem}ясць`);
    }
    push('neg', ['adj'], `не${w}`);
    push('neg', ['adj'], `ня${w}`);
    if (/^н[ея]/.test(w)) push('base', ['adj'], w.slice(2));
  }
  if (pos === 'adv' && /а$/.test(w)) {
    push('adj', ['adj'], w.replace(/а$/, 'ы'));
    push('adj', ['adj'], w.replace(/а$/, 'і'));
  }
  if (pos === 'noun') {
    if (/[ая]сць$/.test(w)) {
      push('adj', ['adj'], w.replace(/[ая]сць$/, 'ы'));
      push('adj', ['adj'], w.replace(/[ая]сць$/, 'і'));
    }
    for (const [a, b] of [['анне', 'аць'], ['янне', 'яць'], ['енне', 'іць'], ['энне', 'ыць'], ['энне', 'іць'], ['анне', 'ыць']] as const) if (w.endsWith(a) && w.length > a.length + 2) push('base', ['verb'], w.slice(0, -a.length) + b);
  }
  return out;
}

const CLOSED = /[ruob]/; // непроверенные записи и остатки строк в родственники не берём

export function relatedTo(engine: DictEngine, h: Hit, family: string[] = []): Related[] {
  const groups = new Map<RelKind, Hit[]>();
  const taken = new Set([`${h.lemma}|${h.pos}`]);
  const add = (k: RelKind, x: Hit) => {
    const key = `${x.lemma}|${x.pos}`;
    if (taken.has(key)) return;
    taken.add(key);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(x);
  };
  for (const id of family) {
    const x = engine.hitById(id);
    if (x) add('family', x);
  }
  for (const c of relatedLemmas(h.lemma, h.pos)) for (const x of engine.byLemma(c.lemma)) if (c.pos.includes(x.pos) && !CLOSED.test(x.flags)) add(c.k, x);
  return [...groups].map(([k, hits]) => ({ k, hits }));
}
