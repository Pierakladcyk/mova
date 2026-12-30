/**
 * «Як чуваць»: упрощённое произношение слова по правилам учебника — для заданий
 * «как читается — как пишется». Не фонетическая транскрипция, а запись буквами, как в учебнике.
 *  § 4, § 14  — пары звонкий/глухой, оглушение на конце слова и перед глухим, озвончение перед звонким;
 *  § 100      — тц, чц → цц; тч, дч → чч; дс → ц; тс → ц; жс, зс → с; стл, здн → сл, зн (на письме тоже).
 */

/** § 4 (TBL-51): звонкий → глухой. р, л, м, н пары не имеют. */
export const VOICED_TO_VOICELESS: Record<string, string> = {
  б: 'п', д: 'т', ґ: 'к', г: 'х', з: 'с', ж: 'ш', дз: 'ц', дж: 'ч',
};
export const VOICELESS_TO_VOICED: Record<string, string> = Object.fromEntries(
  Object.entries(VOICED_TO_VOICELESS).map(([a, b]) => [b, a]),
);

const VOWELS = 'аеёіоуыэюя';
/** Разбивка слова на звуковые единицы: дз, дж — одна единица (§ 7). */
function units(word: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < word.length; i++) {
    const two = word.slice(i, i + 2);
    if (two === 'дз' || two === 'дж') {
      out.push(two);
      i++;
    } else out.push(word[i]!);
  }
  return out;
}

const isVoicedObstruent = (u: string) => u in VOICED_TO_VOICELESS;
const isVoicelessObstruent = (u: string) => u in VOICELESS_TO_VOICED;

/** Как слово произносится (по §§ 4, 14, 100). */
export function pronounce(word: string): string {
  let w = word.toLowerCase();
  // § 100: сочетания согласных
  w = w.replace(/[тдч]ц/g, 'цц').replace(/[тд]ч/g, 'чч').replace(/дзс(?=к)/g, 'цс').replace(/дс(?=к)/g, 'ц');
  const u = units(w);
  // § 100: «людзкі» → «люцкі» (дз перед к звучит как ц)
  for (let i = 0; i < u.length - 1; i++) if (u[i] === 'дз' && u[i + 1] === 'к') u[i] = 'ц';
  // справа налево: оглушение / озвончение по следующему согласному (§ 14)
  for (let i = u.length - 1; i >= 0; i--) {
    const cur = u[i]!;
    const next = u[i + 1];
    // пропускаем ь: «касьба» → смотрим на согласный после ь
    let j = i + 1;
    while (u[j] === 'ь') j++;
    const nextCons = u[j];
    if (next === undefined || (next === 'ь' && nextCons === undefined)) {
      if (isVoicedObstruent(cur)) u[i] = VOICED_TO_VOICELESS[cur]!;
      continue;
    }
    if (nextCons === undefined || VOWELS.includes(nextCons)) continue;
    if (isVoicedObstruent(cur) && isVoicelessObstruent(nextCons)) u[i] = VOICED_TO_VOICELESS[cur]!;
    else if (isVoicelessObstruent(cur) && isVoicedObstruent(nextCons) && nextCons !== 'в') u[i] = VOICELESS_TO_VOICED[cur]!;
  }
  return u.join('');
}
