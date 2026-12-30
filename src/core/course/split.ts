/** Перенос слова по складам (§ 1 учебника). */

/**
 * Перенос допустим (§ 1 учебника: по складам), если в каждой части есть гласный и не меньше двух букв,
 * согласный не оторван от следующего гласного, часть не начинается с ь, ’, ў, й и не разорваны дз/дж.
 */
export function splitValid(s: string): boolean {
  const parts = s.split('-');
  if (parts.length < 2) return false;
  const V = /[аеёіоуыэюя]/i;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k]!;
    if (p.replace(/’/g, '').length < 2 || !V.test(p)) return false;
    if (k === 0) continue;
    const prev = parts[k - 1]!;
    const last = prev[prev.length - 1]!.toLowerCase();
    const first = p[0]!.toLowerCase();
    if ('ьў’й'.includes(first)) return false;
    if (V.test(first) && !V.test(last)) return false;
    if (last === 'д' && (first === 'з' || first === 'ж')) return false;
  }
  return true;
}
