/** Все картинки приложения — из кода. Других картинок в проекте нет, это проверяет tests/art.test.ts.
 *  Бусла и пейзажа среди файлов нет: их рисует само приложение (src/core/stork, src/app/ui/scene). */
import { Canvas, scale } from './engine.ts';
import { icon, ICONS, SIZE } from './icon.ts';
import { ornaments } from '../ornament.ts';

/** Папки, где лежат картинки (от корня проекта). */
export const PLACES = { icons: 'public/icons', ornament: 'src/app/ui/ornament' };

export function drawIcon(name: string): Canvas {
  const { px, ...spec } = ICONS[name]!;
  return new Canvas(px, px).draw(icon(spec), scale(px / SIZE));
}

/** Узоры вышивки (SVG). */
export const drawTexts = (): Record<string, string> => Object.fromEntries(Object.entries(ornaments()).map(([name, svg]) => [`${PLACES.ornament}/${name}`, svg + '\n']));

export const iconPaths = (): Record<string, string> => Object.fromEntries(Object.keys(ICONS).map((name) => [`${PLACES.icons}/${name}`, name]));
