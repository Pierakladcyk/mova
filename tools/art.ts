/** Рисует картинки-файлы приложения: значки (PNG) и полосы вышивки (SVG). Бусла и пейзаж рисует само приложение.
 *  Чужих картинок и программ не нужно: рисунок описан в tools/draw/, tools/ornament.ts и tools/stitch.ts.
 *  Запуск: npm run art */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { drawIcon, drawTexts, iconPaths } from './draw/files.ts';

const ROOT = join(import.meta.dirname, '..');
function save(path: string, body: string | Buffer): void {
  const file = join(ROOT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  console.log(`${path}: ${(body.length / 1024).toFixed(1)} КБ`);
}
for (const [path, body] of Object.entries(drawTexts())) save(path, body);
for (const [path, name] of Object.entries(iconPaths())) save(path, drawIcon(name).png());
