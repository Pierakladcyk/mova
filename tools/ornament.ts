/** Полосы вышивки «крыжыкам» (tools/stitch.ts) для оформления, src/app/ui/ornament/:
 *    topbar.svg       — красно-чёрная «цепочка» под верхней панелью (светлая тема)
 *    topbar-dark.svg  — та же цепочка красным и белым (тёмная тема: чёрная нить на тёмном не видна)
 *    hero.svg         — край рушника на главном баннере: ромбы с рожками на небелёном льне, по краям строчка
 *    band-white.svg   — белая цепочка для цветных баннеров разделов
 *  Записывает их tools/art.ts (npm run art). */
import { bandSvg, MOTIFS } from './stitch.ts';

export const ornaments = (): Record<string, string> => ({
  'topbar.svg': bandSvg({ rows: MOTIFS.lancug!, repeat: 4 }),
  'topbar-dark.svg': bandSvg({ rows: MOTIFS.lancug!, repeat: 4, swap: { K: 'W' } }),
  'hero.svg': bandSvg({ rows: ['~', ...MOTIFS.romb!, '~'], linen: true, repeat: 3 }),
  'band-white.svg': bandSvg({ rows: MOTIFS.lancug!, repeat: 4, swap: { R: 'W', K: 'W' } }),
});
