/**
 * § 94 учебника (ORTH-04, ORTH-05, ORTH-09): «не» и «без» перед словом считаются его слогом и пишутся
 * по яканью — «ня»/«не», «бяз»/«без» в зависимости от ударения следующего слова:
 *   ударение на 1-м слоге следующего слова → «ня», «бяз»: ня ве́даю, ня дам, бяз хле́ба, бяз нас;
 *   на 2-м слоге, и в 1-м слоге есть «а» («я») → «не», «без»: не магу́, без мяне́;
 *   на 3-м слоге и дальше → «не», «без»: не даве́даўся, без верацяна́.
 * Спорный случай — ударение на 2-м слоге, в 1-м нет «а»: учебник 1918 г. пишет «ня была́», «бяз дзіця́ці»,
 * а словарь в самих словах яканье во 2-м слоге не делает (лесуна́, у учебника — лясуна́). От ученика принимаются
 * оба варианта, и в упражнения такие случаи не ставятся. А свои тексты приложение пишет так, как само учит: «не», «без».
 * Для проверки нужно ударение, поэтому линтер без ударений этого не делает.
 */
import { isVowel } from '../text/normalize.ts';

/** Яканье в слоге перед словом `next` с ударением на гласной номер `stress`: да, нет или «оба допустимы». */
function yakanje(next: string, stress: number): boolean | 'both' {
  if (stress <= 1) return true;
  if (stress === 2) {
    const first = [...next.toLowerCase()].find(isVowel);
    return first === 'а' || first === 'я' ? false : 'both';
  }
  return false;
}

/** Как пишется частица «не» перед словом `next` («не/ня» — допустимы оба). */
export function expectedNe(next: string, stress: number): 'не' | 'ня' | 'не/ня' {
  const y = yakanje(next, stress);
  return y === 'both' ? 'не/ня' : y ? 'ня' : 'не';
}

/** Как пишется предлог «без» перед словом `next` («без/бяз» — допустимы оба). */
export function expectedBez(next: string, stress: number): 'без' | 'бяз' | 'без/бяз' {
  const y = yakanje(next, stress);
  return y === 'both' ? 'без/бяз' : y ? 'бяз' : 'без';
}

export interface NeNyaIssue {
  index: number;
  found: string;
  expected: string;
  next: string;
}

/**
 * Проверка текста: `stressOf(word)` возвращает номер ударной гласной слова (или 0, если неизвестно).
 * Проверяются «не»/«ня» и «без»/«бяз», за которыми через один пробел идёт слово.
 * В спорном случае свой текст обязан писать «не», «без»; `both` — не считать ошибкой ни то ни другое
 * (так проверяются неправильные варианты в заданиях: спорное написание неправильным назвать нельзя).
 */
export function checkNeNya(text: string, stressOf: (word: string) => number, both = false): NeNyaIssue[] {
  const out: NeNyaIssue[] = [];
  const re = /(^|[^\p{L}’-])(не|ня|Не|Ня|без|бяз|Без|Бяз) ([\p{Script=Cyrillic}’-]+)/gu;
  for (const m of text.matchAll(re)) {
    const found = m[2]!;
    const next = m[3]!;
    const vowels = [...next].filter(isVowel).length;
    if (vowels === 0) continue;
    const st = vowels === 1 ? 1 : stressOf(next);
    if (!st) continue;
    const low = found.toLowerCase();
    const allowed = (low === 'не' || low === 'ня' ? expectedNe(next, st) : expectedBez(next, st)).split('/');
    const exp = allowed[0]!;
    if (both ? allowed.includes(low) : exp === low) continue;
    out.push({ index: (m.index ?? 0) + m[1]!.length, found, expected: found[0] === found[0]!.toUpperCase() ? exp[0]!.toUpperCase() + exp.slice(1) : exp, next });
  }
  return out;
}

/**
 * То же для исходного текста с разметкой: «не», «без» перед буквой, частью слова или словом в {{…}} и в кавычках «…».
 * Буква и часть из одного слога всегда под ударением → «ня», «бяз»: а ня {{і}}, а ня {{-ор}}. У слова из нескольких
 * слогов ударение берётся по знаку «+» или по «ё»; если его нет — не проверяется.
 */
export function checkNeNyaMarked(src: string): NeNyaIssue[] {
  const out: NeNyaIssue[] = [];
  for (const m of src.matchAll(/(^|[^\p{L}+’-])(не|ня|Не|Ня|без|бяз|Без|Бяз) (?:\{\{!?«?|«)-?([\p{L}+]+)/gu)) {
    const found = m[2]!;
    const raw = m[3]!;
    const vowels = [...raw].filter(isVowel);
    const plus = raw.indexOf('+');
    const st = plus > 0 ? [...raw.slice(0, plus)].filter(isVowel).length : vowels.length <= 1 ? 1 : vowels.findIndex((v) => v.toLowerCase() === 'ё') + 1;
    if (!st) continue;
    const next = raw.replaceAll('+', '');
    const low = found.toLowerCase();
    const exp = (low === 'не' || low === 'ня' ? expectedNe(next, st) : expectedBez(next, st)).split('/')[0]!;
    if (exp === low) continue;
    out.push({ index: (m.index ?? 0) + m[1]!.length, found, expected: found[0] === found[0]!.toUpperCase() ? exp[0]!.toUpperCase() + exp.slice(1) : exp, next });
  }
  return out;
}
