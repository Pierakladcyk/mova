/**
 * Движок склонения имён (§§ 16–37 учебника).
 * Нормы: 'modern' — как в словаре (Р1), '1918' — как в таблицах учебника.
 */
import { type Norm, type Ending, E, join, realizeMarkers, vowelCount, HUSHING, VELAR, isVowelOrMarker } from './phon.ts';

export type Case = 'N' | 'G' | 'D' | 'A' | 'I' | 'L' | 'V';
export type Num = 'sg' | 'pl';
export type Slot = `${Case}.${Num}`;
export const CASES: Case[] = ['N', 'G', 'D', 'A', 'I', 'L', 'V'];

export type Gender = 'm' | 'f' | 'n';
/** Где ударение: 'stem' — на основе, 'end' — на окончании (если оно есть). */
export type StressPlace = 'stem' | 'end';
/** Схемы ударения: A — всегда основа; B — всегда окончание; C — ед. основа, мн. окончание; D — ед. окончание, мн. основа. */
export type StressPattern = 'A' | 'B' | 'C' | 'D' | Partial<Record<Slot, StressPlace>>;

export interface NounLexeme {
  lemma: string;
  gender: Gender;
  /** Основа для форм без окончания (Наз. ед. м. р.), с маркерами O/Э/Ё/Е; мягкость — «ь» на конце. */
  stemNom?: string;
  /** Основа для форм с окончанием. */
  stem: string;
  /** Номер ударной гласной основы при ударении на основе (по умолчанию — последняя гласная). */
  stemStress?: number;
  stemNomStress?: number;
  pattern: StressPattern;
  /** Одушевлённость: 'person' — лицо, 'animal' — животное, иначе неодушевлённое. */
  animacy?: 'person' | 'animal';
  /** Род. ед. м. р.: 'а' или 'у' (§ 25.1). */
  genSg?: 'а' | 'у';
  /** Мес. ед.: 'у' (на -к, «пясок»…), 'е' (основное), 'е|у' (оба). */
  locSg?: 'у' | 'е' | 'е|у';
  /** Явные формы (из учебника или словаря), заменяют или дополняют построенные. */
  overrides?: Partial<Record<Slot, string[]>>;
  /** Нет мн. ч. */
  singulareTantum?: boolean;
}

export interface WordForm {
  slot: Slot;
  /** Написание. */
  form: string;
  /** Номер ударной гласной (1 — первая); 0 — неизвестно. */
  stress: number;
  /** Откуда форма: правило движка или явная форма лексемы. */
  source: 'rule' | 'lexeme';
}

function placeFor(p: StressPattern, slot: Slot): StressPlace {
  if (typeof p === 'object') return p[slot] ?? 'stem';
  const num = slot.endsWith('pl') ? 'pl' : 'sg';
  if (p === 'A') return 'stem';
  if (p === 'B') return 'end';
  if (p === 'C') return num === 'sg' ? 'stem' : 'end';
  return num === 'sg' ? 'end' : 'stem';
}

/** Окончания: [твёрдое, мягкое], каждое с вариантами «под ударением / без». */
type EndPair = [Ending, Ending];
const P = (hs: string, hu: string, ss: string, su: string): EndPair => [E(hs, hu), E(ss, su)];

function endingsMN(norm: Norm, g: Gender): Partial<Record<Slot, EndPair>> {
  const neut = g === 'n';
  return {
    'N.sg': neut ? P('о', 'а', 'ё', 'е') : P('', '', '', ''),
    'G.sg': P('а', 'а', 'я', 'я'), // для м. р. неодуш. может быть -у (см. genSg)
    'D.sg': P('у', 'у', 'ю', 'ю'),
    'I.sg': P('ом', 'ам', 'ём', 'ем'),
    'N.pl': P('ы', 'ы', 'і', 'і'),
    'G.pl': P('оў', 'аў', 'ёў', 'яў'),
    'D.pl': norm === '1918' ? P('ом', 'ам', 'ём', 'ям') : P('ам', 'ам', 'ям', 'ям'),
    'I.pl': P('амі', 'амі', 'ямі', 'ямі'),
    'L.pl': norm === '1918' ? P('ох', 'ах', 'ёх', 'ях') : P('ах', 'ах', 'ях', 'ях'),
  };
}

function endingsF(): Partial<Record<Slot, EndPair>> {
  return {
    'N.sg': P('а', 'а', 'я', 'я'),
    'G.sg': P('ы', 'ы', 'і', 'і'),
    'A.sg': P('у', 'у', 'ю', 'ю'),
    'I.sg': P('ою', 'аю', 'ёю', 'яю'),
    'N.pl': P('ы', 'ы', 'і', 'і'),
    'G.pl': P('аў', 'аў', 'яў', 'яў'),
    'D.pl': P('ам', 'ам', 'ям', 'ям'),
    'I.pl': P('амі', 'амі', 'ямі', 'ямі'),
    'L.pl': P('ах', 'ах', 'ях', 'ях'),
  };
}

/** Вариант Тв. ед. ж. р. на -ой/-ай (§ 30: «-ою (-ой)»). */
const F_INS_SHORT: EndPair = P('ой', 'ай', 'ёй', 'яй');

interface Built {
  form: string;
  stress: number;
}

/** Строит форму: основа + окончание с учётом ударения. */
function build(stemRaw: string, stemStress: number | undefined, ending: Ending, softEnding: Ending, place: StressPlace, norm: Norm): Built {
  const soft = /[ьй]$/.test(stemRaw);
  const endPick = soft ? softEnding : ending;
  // ударное или безударное окончание — решаем по месту ударения
  const endingHasVowel = [...endPick.s].some(isVowelOrMarker);
  const onEnding = place === 'end' && endingHasVowel;
  const endText = onEnding ? endPick.s : endPick.u;
  const j = join(stemRaw, soft ? endText : endText);
  const stemVowels = vowelCount(j.stem);
  const stress = onEnding ? stemVowels + 1 : stemStress ?? stemVowels;
  const stemReal = realizeMarkers(j.stem, stress, norm);
  return { form: stemReal + j.ending, stress };
}

/** Окончание -е Дав./Мес. с чередованием (§ 25.2, § 31): браце, народзе, назе, руцэ, горцы. */
function eEnding(stem: string, stressed: boolean, gender: Gender): { stem: string; ending: string } {
  const last = stem[stem.length - 1] ?? '';
  const base = stem.slice(0, -1);
  if (last === 'ь') return { stem: base, ending: 'і' };
  if (last === 'й') {
    // абычай → абычаі; верабей (основа «верабй») → вераб’і
    const prev = base[base.length - 1] ?? '';
    return { stem: isVowelOrMarker(prev) ? base : base + String.fromCharCode(0x2019), ending: 'і' };
  }
  if (HUSHING.has(last)) return { stem, ending: 'ы' };
  if (stem.endsWith('дз')) return { stem, ending: 'е' };
  switch (last) {
    case 'т':
      return { stem: base + 'ц', ending: 'е' };
    case 'д':
      return { stem: base + 'дз', ending: 'е' };
    case 'г':
      return { stem: base + 'з', ending: 'е' };
    case 'х':
      return { stem: base + 'с', ending: 'е' };
    case 'к':
      return { stem: base + 'ц', ending: gender === 'f' && stressed ? 'э' : 'ы' };
    default:
      return { stem, ending: 'е' };
  }
}

function buildE(lx: NounLexeme, slot: Slot, norm: Norm): Built {
  const place = placeFor(lx.pattern, slot);
  const probe = eEnding(lx.stem, true, lx.gender);
  const stemVowels = vowelCount(probe.stem);
  const onEnding = place === 'end';
  const stress = onEnding ? stemVowels + 1 : lx.stemStress ?? stemVowels;
  const ee = eEnding(lx.stem, onEnding, lx.gender);
  return { form: realizeMarkers(ee.stem, stress, norm) + ee.ending, stress };
}

export function declineNoun(lx: NounLexeme, norm: Norm): WordForm[] {
  const out: WordForm[] = [];
  const push = (slot: Slot, b: Built, source: WordForm['source'] = 'rule') => out.push({ slot, form: b.form, stress: b.stress, source });
  const ends = lx.gender === 'f' ? endingsF() : endingsMN(norm, lx.gender);
  const slots: Slot[] = [];
  for (const n of ['sg', 'pl'] as Num[]) for (const c of CASES) slots.push(`${c}.${n}` as Slot);

  for (const slot of slots) {
    if (lx.singulareTantum && slot.endsWith('pl')) continue;
    const ov = lx.overrides?.[slot];
    if (ov) {
      for (const f of ov) push(slot, parseStressed(f), 'lexeme');
      continue;
    }
    const [c, n] = slot.split('.') as [Case, Num];
    const place = placeFor(lx.pattern, slot);
    // Наз. ед. м. р. — нулевое окончание
    if (lx.gender === 'm' && slot === 'N.sg') {
      const st = lx.stemNom ?? lx.stem;
      push(slot, build(st, lx.stemNomStress ?? lx.stemStress, E(''), E(''), 'stem', norm));
      continue;
    }
    // Вин. = Наз. или Род.
    if (c === 'A' && !(lx.gender === 'f' && n === 'sg')) {
      const animateHere = n === 'sg' ? lx.gender === 'm' && !!lx.animacy : norm === '1918' ? lx.animacy === 'person' : !!lx.animacy;
      const src = animateHere ? `G.${n}` : `N.${n}`;
      for (const f of out.filter((x) => x.slot === src)) push(slot, { form: f.form, stress: f.stress }, f.source);
      continue;
    }
    // Клічны (§ 25.3, § 31.1, § 35.3)
    if (c === 'V') {
      if (lx.gender === 'm' && n === 'sg') {
        const last = lx.stem[lx.stem.length - 1] ?? '';
        if (/[ьй]$/.test(lx.stem) || HUSHING.has(last)) push(slot, build(lx.stem, lx.stemStress, E('у'), E('ю'), place, norm));
        else if (last === 'к' && lx.stemNom) {
          // суффикс с беглой гласной: сынок — сынку, галубочак — галубочку (§ 25.3, п. 2)
          push(slot, build(lx.stem, lx.stemStress, E('у'), E('ю'), place, norm));
        } else if (last === 'к' || last === 'г') {
          // корневое к, г: чалавек — чалавеча, Бог — Божа (§ 25.3, п. 1)
          const st = lx.stem.slice(0, -1) + (last === 'к' ? 'ч' : 'ж');
          push(slot, build(st, lx.stemStress, E('а'), E('а'), 'stem', norm));
        } else push(slot, buildE(lx, 'L.sg', norm));
      } else for (const f of out.filter((x) => x.slot === `N.${n}`)) push(slot, { form: f.form, stress: f.stress }, f.source);
      continue;
    }
    // Мес. ед. ж. р. = Дав. ед. (копируется после цикла)
    if (lx.gender === 'f' && c === 'L' && n === 'sg') continue;
    // Мес. ед. (и Дав. ед. ж. р.)
    if ((c === 'L' && n === 'sg') || (lx.gender === 'f' && c === 'D' && n === 'sg')) {
      const loc = lx.locSg ?? (lx.gender !== 'f' && lx.stem.endsWith('к') ? 'у' : 'е');
      if (loc.includes('е')) push(slot, buildE(lx, slot, norm));
      if (loc.includes('у')) push(slot, build(lx.stem, lx.stemStress, E('у'), E('ю'), place, norm));
      continue;
    }
    // Род. ед. м. р. -а / -у
    if (lx.gender === 'm' && slot === 'G.sg' && lx.genSg === 'у') {
      push(slot, build(lx.stem, lx.stemStress, E('у'), E('ю'), place, norm));
      continue;
    }
    const pair = ends[slot];
    if (!pair) continue;
    push(slot, build(lx.stem, lx.stemStress, pair[0], pair[1], place, norm));
    if (lx.gender === 'f' && slot === 'I.sg') push(slot, build(lx.stem, lx.stemStress, F_INS_SHORT[0], F_INS_SHORT[1], place, norm));
  }
  // Мес. ед. ж. р. = Дав. ед.
  if (lx.gender === 'f') {
    for (const f of out.filter((x) => x.slot === 'D.sg')) out.push({ ...f, slot: 'L.sg' });
  }
  return out;
}

/** «вала́» → {form: 'вала', stress: 2}; без знака ударения stress = 0. */
export function parseStressed(s: string): Built {
  let stress = 0;
  let v = 0;
  let form = '';
  for (const ch of s.normalize('NFD')) {
    if (ch === '́') {
      stress = v;
      continue;
    }
    form += ch;
    if (isVowelOrMarker(ch)) v++;
  }
  form = form.normalize('NFC');
  if (stress === 0 && form.includes('ё')) stress = [...form].filter(isVowelOrMarker).indexOf('ё') + 1;
  return { form, stress };
}

export { VELAR };
