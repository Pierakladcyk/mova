/**
 * Пары форм из одной строки словаря, у которых подпись общая, — её не нужно угадывать:
 *   «узгараньне» и «ўзгараньне» — ў пишется после гласной;
 *   «мху» и «імху», «львіца» и «ільвіца» — приставное «і» перед м, л, р с согласной;
 *   «нальеш» и «нальесься» — возвратная форма глагола равна обычной плюс «ся».
 */
import { countVowels } from '../core/text/normalize.ts';

const CLUSTER = /^[млр][бвгґджзйкльмнпрстфхцчш]/;

/** Форма без приставного звука: ўзяць → узяць, імху → мху. Если приставки нет — сама форма. */
export const bareStart = (f: string): string => (f[0] === 'ў' ? `у${f.slice(1)}` : f[0] === 'і' && CLUSTER.test(f.slice(1)) ? f.slice(1) : f);

/** Та же форма с другим началом, если она есть среди данных: імху ↔ мху, ўзяць ↔ узяць. */
export function soundTwins(f: string, has: (x: string) => boolean): string[] {
  const all = [bareStart(f), ...(f[0] === 'у' ? [`ў${f.slice(1)}`] : []), ...(CLUSTER.test(f) ? [`і${f}`] : [])];
  return all.filter((x) => x !== f && has(x));
}

/** Ударение той же формы с другим началом: лишняя гласная в начале сдвигает счёт (імху́ — 2, мху — 1). */
export function shiftStress(from: string, s: string, to: string): string {
  const n = Number(s) + countVowels(to) - countVowels(from);
  return s && !s.includes(',') && n > 0 ? String(n) : '';
}

export const isReflexive = (f: string): boolean => /(ся|цца|сца)$/.test(f);

/** Метки, которые обычная форма передаёт возвратной. */
const PASSED = /^(0|[RF][123][SP]|I2S|I2P|I1P|P[MFN]S|PXP|RG|PG)$/;
/** Обычные формы, от которых образуется возвратная, и метки, которые при этом возможны. */
export function plainOf(f: string): Array<{ form: string; fits: (tag: string) => boolean }> {
  const any = (tag: string) => PASSED.test(tag);
  // нальеш — нальесься
  if (f.endsWith('сься')) return [{ form: `${f.slice(0, -4)}ш`, fits: (t) => /^[RF]2S$/.test(t) }];
  // наліць — наліцца, гаворыць — гаворыцца, нальюць — нальюцца; налье — нальецца
  if (f.endsWith('цца')) {
    return [
      { form: `${f.slice(0, -3)}ць`, fits: (t) => /^(0|[RF]3[SP])$/.test(t) },
      { form: f.slice(0, -3), fits: (t) => /^[RF]3S$/.test(t) },
    ];
  }
  if (f.endsWith('ся')) return [{ form: f.slice(0, -2), fits: any }];
  return [];
}
