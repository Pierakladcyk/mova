/** Спісы выключэнняў спрошчанага напісання (data/curated/novy/*.txt) — для скрыптоў зборкі і праверак. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P } from './paths.ts';
import { parseList, novyWord, novyMarkedWord, novyText, type NovyLists } from '../core/convert/novy.ts';

let cached: NovyLists | null = null;

export function novyLists(): NovyLists {
  if (cached) return cached;
  const read = (f: string) => parseList(readFileSync(resolve(P.curated, 'novy', f), 'utf8'));
  cached = { protectM: read('protect_m.txt'), nounSS: read('noun_ss.txt'), imperCe: read('imper_ce.txt'), imperSya: read('imper_sya.txt'), keepSoft: read('keep_soft.txt') };
  return cached;
}

/**
 * Форма слоўнікавага артыкула. Па самой форме канвэртар не адрознівае «бязь» (тканіну) ад прыназоўніка «бязь»
 * і «разьбяру» (каму? разьбяру) ад «разьбяру» (што зраблю?), таму тут вырашае пачатковая форма.
 */
export function nwOf(lemma: string, pos: string, form: string): string {
  const l = lemma.toLowerCase();
  if (l === 'бязь' && pos === 'noun' && form.toLowerCase() === 'бязь') return form;
  if (l === 'разьбяр' || l === 'разьбярыць') return form;
  return nw(form);
}

/** Слова і тэксты ў новае напісанне з усімі выключэннямі. */
export const nw = (w: string) => novyWord(w, novyLists());
export const nmw = (w: string, joinHyphens = false) => novyMarkedWord(w, novyLists(), joinHyphens);
export const nt = (t: string) => novyText(t, novyLists());
