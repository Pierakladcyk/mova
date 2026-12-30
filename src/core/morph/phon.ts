/**
 * Фонетика и графика для движка морфологии: аканье и яканье на письме (§ 9, § 94),
 * зависимость окончаний от мягкости основы, чередования перед -е (§ 31).
 *
 * Запись основы: обычные буквы пишутся как есть; гласные, которые меняются от ударения,
 * обозначаются заглавными буквами:
 *   O — «о» под ударением, иначе «а» (вол — вала́);
 *   Э — «э» под ударением, иначе «а»;
 *   Ё — «ё» под ударением; без ударения в 1-м предударном слоге «я», иначе «е» (сёлы — сяло́);
 *   Е — «е» под ударением; без ударения в 1-м предударном «я», иначе «е» (зе́млі — зямля́).
 * Норма '1918' дополнительно применяет правило § 94 о втором предударном слоге.
 */
import { isVowel } from '../text/normalize.ts';

export type Norm = 'modern' | '1918';

export const MARKERS: Record<string, true> = { O: true, Э: true, Ё: true, Е: true };
export const HUSHING = new Set(['ж', 'ч', 'ш', 'р', 'ц']);
export const VELAR = new Set(['к', 'г', 'х']);

export function isVowelOrMarker(ch: string): boolean {
  return isVowel(ch) || ch in MARKERS;
}

export function vowelCount(s: string): number {
  let n = 0;
  for (const ch of s) if (isVowelOrMarker(ch)) n++;
  return n;
}

/** Реализует маркеры в строке при ударении на гласной номер `stress` (1 — первая). */
export function realizeMarkers(s: string, stress: number, norm: Norm): string {
  const chars = [...s];
  // сначала поверхностные гласные (нужны для правила 1918 о 2-м предударном слоге)
  const vowelPos: number[] = [];
  chars.forEach((ch, i) => {
    if (isVowelOrMarker(ch)) vowelPos.push(i);
  });
  const out = chars.slice();
  const surfaceOf = (k: number): string => {
    const i = vowelPos[k - 1];
    return i === undefined ? '' : (out[i] ?? '');
  };
  // идём от ударения к началу слова, чтобы знать гласную 1-го предударного слога
  for (let k = vowelPos.length; k >= 1; k--) {
    const i = vowelPos[k - 1]!;
    const ch = chars[i]!;
    if (!(ch in MARKERS)) continue;
    const stressed = k === stress;
    const d = stress - k; // >0 — предударный слог номер d
    let r: string;
    if (ch === 'O') r = stressed ? 'о' : 'а';
    else if (ch === 'Э') r = stressed ? 'э' : 'а';
    else {
      const full = ch === 'Ё' ? 'ё' : 'е';
      if (stressed) r = full;
      else if (d === 1) r = 'я';
      else if (norm === '1918' && d === 2 && !/[ая]/.test(surfaceOf(k + 1))) r = 'я';
      else r = 'е';
    }
    out[i] = r;
  }
  return out.join('');
}

export interface Ending {
  /** Вариант под ударением и без ударения (после твёрдой основы). */
  s: string;
  u: string;
}
export const E = (s: string, u: string = s): Ending => ({ s, u });

const SOFTEN: Record<string, string> = { а: 'я', у: 'ю', ы: 'і', о: 'ё', э: 'е' };

/** Мягкий вариант окончания: а→я, у→ю, ы→і, о→ё, э→е (только первая буква). */
export function softenEnding(e: string): string {
  if (e === '') return e;
  const f = e[0]!;
  return (SOFTEN[f] ?? f) + e.slice(1);
}

/**
 * Соединяет основу с окончанием: мягкость (ь, й), апостроф, ы→і после к, г, х,
 * ў вместо в в конце слова (§ 13).
 */
export function join(stem: string, ending: string): { stem: string; ending: string } {
  if (ending === '') {
    let s = stem;
    if (/[вВ]$/.test(s) && isVowelOrMarker(s[s.length - 2] ?? '')) s = s.slice(0, -1) + 'ў';
    return { stem: s, ending };
  }
  const first = ending[0]!;
  const startsVowel = isVowel(first);
  if (!startsVowel) return { stem, ending };
  const last = stem[stem.length - 1] ?? '';
  if (last === 'ь') return { stem: stem.slice(0, -1), ending: softenEnding(ending) };
  if (last === 'й') {
    const base = stem.slice(0, -1);
    const prev = base[base.length - 1] ?? '';
    const soft = softenEnding(ending);
    if (isVowelOrMarker(prev)) return { stem: base, ending: soft === 'і' || soft.startsWith('і') ? soft : soft };
    return { stem: base + '’', ending: soft };
  }
  if (VELAR.has(last) && first === 'ы') return { stem, ending: 'і' + ending.slice(1) };
  return { stem, ending };
}
