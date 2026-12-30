/**
 * Склонение примет (прилагательных) по § 39–40 учебника.
 * Типы: ударное окончание (сьвяты), безударное (босы), мягкая основа (сіні).
 * Норма '1918': Род. ед. ж. р. основная форма -ое/-ае/-яе, вариант -ой/-ай/-яй (как в учебнике);
 * 'modern': те же две формы, основной — тоже форма учебника.
 */
import type { Norm } from './phon.ts';
import { realizeMarkers, vowelCount } from './phon.ts';

export type AdjSlot =
  | 'm.N' | 'm.G' | 'm.D' | 'm.A' | 'm.I' | 'm.L'
  | 'f.N' | 'f.G' | 'f.D' | 'f.A' | 'f.I' | 'f.L'
  | 'n.N' | 'n.G' | 'n.D' | 'n.A' | 'n.I' | 'n.L'
  | 'p.N' | 'p.G' | 'p.D' | 'p.A' | 'p.I' | 'p.L';

export interface AdjLexeme {
  lemma: string;
  /** Основа с маркерами O/Э/Ё/Е; мягкая основа оканчивается на «ь». */
  stem: string;
  /** Ударение на окончании (сьвяты) или на основе (босы). */
  endStressed: boolean;
  stemStress?: number;
}

export interface AdjForm {
  slot: AdjSlot;
  form: string;
  stress: number;
  /** 'A=N|G' — вин. совпадает с наз. или род. (одуш.). */
  note?: string;
}

// окончания: под ударением (O → о), без ударения (O → а); мягкие — отдельно
const HARD: Record<string, string[]> = {
  'm.N': ['ы'], 'm.G': ['Oга'], 'm.D': ['Oму'], 'm.I': ['ым'], 'm.L': ['ым'],
  'f.N': ['ая'], 'f.G': ['Oе', 'Oй'], 'f.D': ['Oй'], 'f.A': ['ую'], 'f.I': ['Oю', 'Oй'], 'f.L': ['Oй'],
  'n.N': ['Oе'], 'n.G': ['Oга'], 'n.D': ['Oму'], 'n.I': ['ым'], 'n.L': ['ым'],
  'p.N': ['ыя'], 'p.G': ['ых'], 'p.D': ['ым'], 'p.I': ['ымі'], 'p.L': ['ых'],
};
const SOFT: Record<string, string[]> = {
  'm.N': ['і'], 'm.G': ['яга'], 'm.D': ['яму'], 'm.I': ['ім'], 'm.L': ['ім'],
  'f.N': ['яя'], 'f.G': ['яе', 'яй'], 'f.D': ['яй'], 'f.A': ['юю'], 'f.I': ['яю', 'яй'], 'f.L': ['яй'],
  'n.N': ['яе'], 'n.G': ['яга'], 'n.D': ['яму'], 'n.I': ['ім'], 'n.L': ['ім'],
  'p.N': ['ія'], 'p.G': ['іх'], 'p.D': ['ім'], 'p.I': ['імі'], 'p.L': ['іх'],
};
const ORDER: AdjSlot[] = ['m.N', 'm.G', 'm.D', 'm.A', 'm.I', 'm.L', 'f.N', 'f.G', 'f.D', 'f.A', 'f.I', 'f.L', 'n.N', 'n.G', 'n.D', 'n.A', 'n.I', 'n.L', 'p.N', 'p.G', 'p.D', 'p.A', 'p.I', 'p.L'];

export function declineAdj(lx: AdjLexeme, norm: Norm): AdjForm[] {
  const soft = lx.stem.endsWith('ь');
  const stem = soft ? lx.stem.slice(0, -1) : lx.stem;
  const table = soft ? SOFT : HARD;
  const sv = vowelCount(stem);
  const out: AdjForm[] = [];
  for (const slot of ORDER) {
    if (slot === 'm.A' || slot === 'p.A') {
      out.push({ slot, form: '', stress: 0, note: 'A=N|G' });
      continue;
    }
    if (slot === 'n.A') {
      for (const f of out.filter((x) => x.slot === 'n.N')) out.push({ ...f, slot });
      continue;
    }
    for (const e of table[slot] ?? []) {
      const stress = lx.endStressed ? sv + 1 : lx.stemStress ?? sv;
      const word = realizeMarkers(stem + e, stress, norm);
      out.push({ slot, form: word, stress });
    }
  }
  return out;
}
