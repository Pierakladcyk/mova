/** Вышыўка «крыжыкам»: из схемы (строки символов) рисуется SVG-плитка, где каждый стежок —
 *  «крыжык» из двух ниток: нижняя (\) темнее, верхняя (/) ярче и с бликом, как настоящая нить.
 *  Схема: R — красная нить, K — чёрная, W — белая, «.» — пусто. Строка «~» — шов «назад иголкой»
 *  (тонкая строчка-рамка через всю ширину). Используется tools/ornament.ts и страницей предпросмотра. */

export interface Thread {
  under: string;
  over: string;
  shine: string;
}

export const THREADS: Record<string, Thread> = {
  R: { under: '#8a0d1b', over: '#c8172e', shine: '#f27682' },
  K: { under: '#0a0a0c', over: '#2a2a30', shine: '#73737e' },
  W: { under: '#e4ddd2', over: '#ffffff', shine: '#ffffff' },
  /** тёмно-красная — вместо чёрной там, где фон тёмный */
  D: { under: '#6d0914', over: '#9c1122', shine: '#d2505c' },
};

export interface BandSpec {
  rows: string[];
  /** фон — небелёный лён с дырочками канвы; без него — прозрачный */
  linen?: boolean;
  /** замена ниток: например { K: 'D' } — чёрную вышить тёмно-красной */
  swap?: Record<string, string>;
  /** сколько раз повторить узор в одной плитке (меньше швов при повторе) */
  repeat?: number;
}

const A = 0.13; // отступ стежка от края клетки
const f = (n: number) => String(Math.round(n * 1000) / 1000);

export function bandSvg({ rows, linen = false, swap = {}, repeat = 1 }: BandSpec): string {
  const period = Math.max(...rows.map((r) => (r.startsWith('~') ? 0 : r.length)));
  const W = period * repeat;
  const H = rows.length;
  const under: Record<string, string[]> = {};
  const over: Record<string, string[]> = {};
  const shine: Record<string, string[]> = {};
  const back: string[] = [];
  rows.forEach((row, y) => {
    if (row.startsWith('~')) {
      // шов «назад иголкой»: короткие стежки встык по середине строки
      for (let x = 0; x < W; x++) back.push(`M${f(x + 0.08)} ${f(y + 0.5)}h.84`);
      return;
    }
    for (let k = 0; k < repeat; k++) {
      [...row].forEach((ch, c) => {
        const t = swap[ch] ?? ch;
        if (!THREADS[t]) return;
        const x = c + k * period;
        (under[t] ??= []).push(`M${f(x + A)} ${f(y + A)}L${f(x + 1 - A)} ${f(y + 1 - A)}`);
        (over[t] ??= []).push(`M${f(x + 1 - A)} ${f(y + A)}L${f(x + A)} ${f(y + 1 - A)}`);
        (shine[t] ??= []).push(`M${f(x + 0.72)} ${f(y + 0.2)}L${f(x + 0.2)} ${f(y + 0.72)}`);
      });
    }
  });
  const parts: string[] = [];
  if (linen) {
    parts.push(
      `<defs><pattern id="h" x="-.5" y="-.5" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".09" fill="#d6c9b2"/></pattern></defs>`,
      `<rect width="${W}" height="${H}" fill="#f4ede0"/>`,
      `<rect width="${W}" height="${H}" fill="url(#h)"/>`,
      `<rect width="${W}" height=".22" fill="#e3d7c3"/>`,
      `<rect y="${f(H - 0.22)}" width="${W}" height=".22" fill="#e3d7c3"/>`,
    );
  }
  parts.push('<g fill="none" stroke-linecap="round">');
  if (back.length) parts.push(`<path stroke="${THREADS.R!.over}" stroke-width=".26" d="${back.join('')}"/>`);
  for (const t of Object.keys(under)) {
    const th = THREADS[t]!;
    parts.push(`<path stroke="${th.under}" stroke-width=".36" d="${under[t]!.join('')}"/>`);
    parts.push(`<path stroke="${th.over}" stroke-width=".36" d="${over[t]!.join('')}"/>`);
    parts.push(`<path stroke="${th.shine}" stroke-width=".1" stroke-opacity=".55" d="${shine[t]!.join('')}"/>`);
  }
  parts.push('</g>');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 4}" height="${H * 4}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

/** Узоры. Ромб з рожкамі (ромб с «рогами») в цепочке — один из самых частых мотивов беларускіх ручнікоў. */
export const MOTIFS: Record<string, string[]> = {
  /** 7 рядов: ромб с чёрной серединкой, между ромбами — малый ромбик с рожками сверху и снизу */
  rozhki: ['...R....R.R.', '..R.R....R..', '.R.K.R...R..', 'R.KRK.RRRKRR', '.R.K.R...R..', '..R.R....R..', '...R....R.R.'],
  /** 9 рядов: сплошной ромб с рожками и чёрным сердцем, между ромбами — косой крест */
  romb: [
    '...R.R........',
    '....R.........',
    '...RRR...R...R',
    '..RRKRR...R.R.',
    'RRRKKKRRRR.K.R',
    '..RRKRR...R.R.',
    '...RRR...R...R',
    '....R.........',
    '...R.R........',
  ],
  /** 9 рядов: восьмиконечная звезда (зорка) */
  zorka: ['....R.......', '.R..R..R....', '..R.R.R...R.', '...RKR...R.R', 'RRRKKKRRR.K.', '...RKR...R.R', '..R.R.R...R.', '.R..R..R....', '....R.......'],
  /** 5 рядов: цепочка ромбиков с крестиками — для тонкой полосы */
  lancug: ['..R.....', '.R.R..R.', 'R.K.RRRR', '.R.R..R.', '..R.....'],
};
