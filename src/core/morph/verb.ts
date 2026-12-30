/**
 * Движок спряжения (§§ 65–81 учебника): настоящее и простое будущее время,
 * прошедшее время, повелительное наклонение (типы I–IV, § 76).
 * Нормы: 'modern' — как в словаре (Р1), '1918' — как в таблицах учебника.
 *
 * Окончания записаны с маркерами O/Э/Ё/Е (см. phon.ts); «+» после гласной окончания —
 * ударение на ней (по умолчанию ударная — первая гласная окончания).
 */
import { type Norm, realizeMarkers, isVowelOrMarker, HUSHING } from './phon.ts';

export type VerbSlot =
  | 'inf'
  | 'pres.1sg' | 'pres.2sg' | 'pres.3sg' | 'pres.1pl' | 'pres.2pl' | 'pres.3pl'
  | 'past.m' | 'past.f' | 'past.n' | 'past.pl'
  | 'imp.2sg' | 'imp.1pl' | 'imp.2pl';

export interface VerbLexeme {
  inf: string;
  conj: 1 | 2;
  /** Основа настоящего времени (с маркерами; мягкая основа — на «ь»). */
  presStem?: string;
  /** Основа 1 ед. и 3 мн. (пяк-у, пяк-уць) или только 1 ед. (сядж-у), если отличается. */
  stem1sg?: string;
  stem3pl?: string;
  /** 'end' — ударение на окончаниях; 'stem' — на основе; 'mobile' — 1 ед. на окончании, остальные на основе. */
  presStress: 'end' | 'stem' | 'mobile';
  presStemStress?: number;
  /** Прошедшее время: основа для -ла/-ло/-лі и готовая форма м. р. */
  pastStem?: string;
  pastMasc?: string;
  pastStress?: 'end' | 'stem';
  pastStemStress?: number;
  /** Повелительное: тип § 76 и основа 2 ед. (без окончания для типов I, II). */
  impType?: 'I' | 'II' | 'III' | 'IV';
  /** Для III и IV — готовая форма 2 ед. (чуй, лі, кінь, еж); для I, II — основа. */
  impBase?: string;
  /** Для III с усечённой формой 2 ед. (лі ← лій): полная основа для -ма, -це. */
  impFull?: string;
  /** Не образовывать вариант 3 ед. на -ць (1918): учебник даёт «будзе» без него (§ 73, § 80). */
  no3sgTs?: boolean;
  /** Неправильные формы по нормам (есьці, даць, быць — § 80): заменяют построенные для этих слотов. */
  irregular?: Partial<Record<Norm, Partial<Record<VerbSlot, string[]>>>>;
}

export interface VerbForm {
  slot: VerbSlot;
  form: string;
  stress: number;
  variant?: '1918' | 'modern';
}

const HARDEN: Record<string, string> = { Е: 'Э', Ё: 'O', е: 'э', ё: 'о', і: 'ы', ю: 'у', я: 'а' };
const SOFTEN_AFTER: Record<string, string> = { у: 'ю', а: 'я', ы: 'і', O: 'Ё', Э: 'Е', о: 'ё', э: 'е' };

/** Соединение основы и окончания: мягкость (ь), отвердевшие ж, ч, ш, р, ц, гласная основа. */
function joinV(stem: string, ending: string): { stem: string; ending: string } {
  if (ending === '') return { stem, ending };
  const last = stem[stem.length - 1] ?? '';
  const f = ending[0]!;
  if (last === 'ь') {
    return { stem: stem.slice(0, -1), ending: (SOFTEN_AFTER[f] ?? f) + ending.slice(1) };
  }
  if (isVowelOrMarker(last)) {
    // думаю, думаюць; Е/Ё после гласной остаются
    const g = f === 'у' ? 'ю' : f === 'а' ? 'я' : f;
    return { stem, ending: g + ending.slice(1) };
  }
  if (HUSHING.has(last) || stem.endsWith('дж')) {
    // отвердевает только первая гласная окончания: пяч-ыцё, но «цё» остаётся
    return { stem, ending: (HARDEN[f] ?? f) + ending.slice(1) };
  }
  return { stem, ending };
}

interface EndSpec {
  e: string;
}

function presEndings(conj: 1 | 2, norm: Norm, stressed: boolean): Record<string, string[]> {
  if (conj === 1) {
    return {
      'pres.1sg': ['у'],
      'pres.2sg': ['Еш'],
      'pres.3sg': norm === '1918' ? ['Е', 'Ець'] : ['Е'],
      'pres.1pl': ['Ём'],
      'pres.2pl': stressed ? (norm === '1918' ? ['іцё+'] : ['Еце+']) : ['Еце'],
      'pres.3pl': ['уць'],
    };
  }
  return {
    'pres.1sg': ['у'],
    'pres.2sg': ['іш'],
    'pres.3sg': ['іць'],
    'pres.1pl': stressed && norm === '1918' ? ['ім', 'Ём'] : ['ім'],
    'pres.2pl': stressed ? (norm === '1918' ? ['іцё+'] : ['іце+']) : ['іце'],
    'pres.3pl': ['аць'],
  };
}

/** Строит форму: основа + окончание; ударение на основе (номер гласной) или на окончании. */
function form(stem: string, ending: string, onEnding: boolean, stemStress: number | undefined, norm: Norm): { form: string; stress: number } {
  // где ударная гласная окончания
  let endStressIdx = 1;
  const plus = ending.indexOf('+');
  if (plus >= 0) {
    endStressIdx = [...ending.slice(0, plus)].filter(isVowelOrMarker).length;
    ending = ending.replace('+', '');
  }
  const j = joinV(stem, ending);
  // § 99: з, с, ц, дз перед мягким согласным окончания → зь, сь, ць, дзь (нясьлі)
  if (/(?:[зсц])$/.test(j.stem) && /^[бвзлмнпсфц][еёюяіь]/.test(j.ending)) j.stem += 'ь';
  const stemVowels = [...j.stem].filter(isVowelOrMarker).length;
  const endVowels = [...j.ending].filter(isVowelOrMarker).length;
  const stress = onEnding && endVowels > 0 ? stemVowels + endStressIdx : stemStress ?? stemVowels;
  return { form: realizeMarkers(j.stem + j.ending, stress, norm), stress };
}

export function conjugate(lx: VerbLexeme, norm: Norm): VerbForm[] {
  const out: VerbForm[] = [];
  const add = (slot: VerbSlot, f: { form: string; stress: number }) => out.push({ slot, ...f });
  const irr = lx.irregular?.[norm] ?? {};
  for (const [slot, list] of Object.entries(irr)) for (const s of list ?? []) add(slot as VerbSlot, parseStressedSimple(s));
  // настоящее (простое будущее) время
  for (const slot of ['pres.1sg', 'pres.2sg', 'pres.3sg', 'pres.1pl', 'pres.2pl', 'pres.3pl'] as VerbSlot[]) {
    if (irr[slot] || !lx.presStem) continue;
    const onEnding = lx.presStress === 'end' || (lx.presStress === 'mobile' && slot === 'pres.1sg');
    let ends = presEndings(lx.conj, norm, onEnding)[slot] ?? [];
    if (slot === 'pres.3sg' && lx.no3sgTs) ends = ends.filter((e) => !e.endsWith('ць'));
    let stem = lx.presStem;
    if (slot === 'pres.1sg' && lx.stem1sg) stem = lx.stem1sg;
    if (slot === 'pres.3pl' && lx.stem3pl) stem = lx.stem3pl;
    for (const e of ends) add(slot, form(stem, e, onEnding, lx.presStemStress, norm));
  }
  // прошедшее время
  if (lx.pastStem) {
    const onEnd = lx.pastStress === 'end';
    if (lx.pastMasc) add('past.m', parseStressedSimple(lx.pastMasc));
    add('past.f', form(lx.pastStem, 'ла', onEnd, lx.pastStemStress, norm));
    add('past.n', form(lx.pastStem, 'лO', onEnd, lx.pastStemStress, norm));
    add('past.pl', form(lx.pastStem, 'лі', onEnd, lx.pastStemStress, norm));
  }
  // повелительное наклонение (§ 76)
  if (lx.impType && lx.impBase) {
    const t = lx.impType;
    if (t === 'I' || t === 'II') {
      const stressed = t === 'I';
      const sg = form(lx.impBase, 'і', stressed, lx.presStemStress, norm);
      add('imp.2sg', sg);
      if (norm === '1918') {
        // і → е, ы → э перед -ма, -це (§ 76)
        add('imp.1pl', form(lx.impBase, 'Ема', stressed, lx.presStemStress, norm));
        add('imp.1pl', form(lx.impBase, 'Ем', stressed, lx.presStemStress, norm));
        add('imp.2pl', form(lx.impBase, 'Еце', stressed, lx.presStemStress, norm));
      } else {
        add('imp.2pl', form(lx.impBase, 'іце', stressed, lx.presStemStress, norm));
      }
    } else {
      const sg = parseStressedSimple(lx.impBase);
      add('imp.2sg', sg);
      const full = lx.impFull ?? sg.form;
      if (norm === '1918') add('imp.1pl', { form: full + 'ма', stress: sg.stress });
      add('imp.2pl', { form: full + 'це', stress: sg.stress });
    }
  }
  return out;
}

/** «вёў» → {form, stress}: ударение по знаку U+0301 или по «ё». */
export function parseStressedSimple(s: string): { form: string; stress: number } {
  let stress = 0;
  let v = 0;
  let f = '';
  for (const ch of s.normalize('NFD')) {
    if (ch === String.fromCharCode(0x301)) {
      stress = v;
      continue;
    }
    f += ch;
    if (isVowelOrMarker(ch)) v++;
  }
  f = f.normalize('NFC');
  if (stress === 0) {
    const vs = [...f].filter(isVowelOrMarker);
    const yo = vs.indexOf('ё');
    stress = yo >= 0 ? yo + 1 : vs.length === 1 ? 1 : 0;
  }
  return { form: f, stress };
}

export type { EndSpec };
