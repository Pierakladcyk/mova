/**
 * Метаданные картинок: показать и удалить.
 *
 * В JPEG и PNG кроме самой картинки бывают «служебные» блоки: EXIF (модель телефона, дата, GPS-координаты,
 * имя владельца), XMP (программа, автор, история правок), IPTC, цветовой профиль с названием устройства,
 * «удостоверения контента» C2PA (кем и чем создано), комментарии, а у PNG — текстовые блоки и время.
 * Скрипт оставляет ТОЛЬКО то, что нужно для показа картинки, — пиксели не перекодируются, качество не меняется.
 *
 *   npx tsx tools/strip-meta.ts            — очистить все картинки проекта (sources, public, src)
 *   npx tsx tools/strip-meta.ts --check    — только проверить; код выхода 1, если что-то найдено
 *   npx tsx tools/strip-meta.ts файл…      — конкретные файлы (можно вместе с --check)
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const DIRS = ['sources', 'public', 'src', 'dist', 'docs'];
const SKIP = new Set(['node_modules', '.tools', '.git']);
const EXT = new Set(['.jpg', '.jpeg', '.png']);

type Report = { kept: string[]; removed: string[]; notes: string[]; trailing: number };

/** Печатаемые строки внутри блока — чтобы видеть, что там было (программа, устройство, имя…). */
function strings(buf: Buffer, max = 12): string[] {
  const out: string[] = [];
  const text = buf.toString('latin1');
  for (const m of text.matchAll(/[\x20-\x7e]{6,}/g)) {
    const s = m[0].trim();
    if (s.length < 6) continue;
    out.push(s.length > 90 ? s.slice(0, 90) + '…' : s);
    if (out.length >= max) break;
  }
  return out;
}

// ---------- EXIF (TIFF) ----------
const TAGS: Record<number, string> = {
  0x010e: 'ImageDescription', 0x010f: 'Make (производитель)', 0x0110: 'Model (модель)', 0x0131: 'Software (программа)',
  0x0132: 'DateTime', 0x013b: 'Artist (автор)', 0x8298: 'Copyright', 0x8769: 'ExifIFD', 0x8825: 'GPS (координаты!)',
  0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9286: 'UserComment', 0x927c: 'MakerNote',
  0xa420: 'ImageUniqueID', 0xa430: 'CameraOwnerName (владелец)', 0xa431: 'BodySerialNumber (серийный номер)',
  0xa434: 'LensModel', 0x9c9b: 'XPTitle', 0x9c9c: 'XPComment', 0x9c9d: 'XPAuthor (автор)', 0x9c9e: 'XPKeywords',
  0x9c9f: 'XPSubject', 0x4746: 'Rating', 0x0112: 'Orientation', 0xa002: 'PixelXDimension', 0xa003: 'PixelYDimension',
};
function exifTags(tiff: Buffer): string[] {
  const out: string[] = [];
  if (tiff.length < 8) return out;
  const le = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const seen = new Set<number>();
  const walk = (off: number, where: string) => {
    if (off <= 0 || off + 2 > tiff.length || seen.has(off)) return;
    seen.add(off);
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (e + 12 > tiff.length) break;
      const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
      const name = TAGS[tag] ?? `0x${tag.toString(16)}`;
      let val = '';
      if (type === 2) { // ASCII
        const p = cnt <= 4 ? e + 8 : u32(e + 8);
        if (p + cnt <= tiff.length) val = tiff.toString('utf8', p, p + cnt).replace(/\0+$/, '');
      }
      out.push(`${where}:${name}${val ? ` = «${val.slice(0, 80)}»` : ''}`);
      if (tag === 0x8769) walk(u32(e + 8), 'Exif');
      if (tag === 0x8825) walk(u32(e + 8), 'GPS');
    }
    if (where === 'IFD0') { const next = u32(off + 2 + n * 12); if (next) walk(next, 'IFD1(миниатюра)'); }
  };
  walk(u32(4), 'IFD0');
  return out;
}

// ---------- JPEG ----------
function cleanJpeg(buf: Buffer, r: Report): Buffer {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('не JPEG');
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let p = 2;
  // минимальный JFIF-заголовок (версия 1.01, без плотности и без миниатюры)
  const JFIF = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  let jfifDone = false;
  while (p < buf.length) {
    if (buf[p] !== 0xff) throw new Error(`JPEG: ожидался маркер на ${p}`);
    let m = buf[p + 1] ?? 0xd9;
    while (m === 0xff) { p++; m = buf[p + 1] ?? 0xd9; } // заполняющие FF
    if (m === 0xd9) { // EOI — конец картинки; всё, что дальше, — «хвост» (бывает у телефонов) — выбрасываем
      parts.push(Buffer.from([0xff, 0xd9]));
      r.trailing = buf.length - (p + 2);
      break;
    }
    if (m >= 0xd0 && m <= 0xd7) { parts.push(buf.subarray(p, p + 2)); p += 2; continue; }
    const len = buf.readUInt16BE(p + 2);
    const seg = buf.subarray(p, p + 2 + len);
    const body = buf.subarray(p + 4, p + 2 + len);
    const name = `FF${m.toString(16).toUpperCase()}`;
    if (m === 0xda) { // SOS: заголовок + сжатые данные до следующего настоящего маркера
      let q = p + 2 + len;
      while (q < buf.length - 1 && !(buf[q] === 0xff && buf[q + 1] !== 0x00 && !(buf[q + 1]! >= 0xd0 && buf[q + 1]! <= 0xd7))) q++;
      parts.push(buf.subarray(p, q));
      r.kept.push('SOS+данные');
      p = q;
      continue;
    }
    const isApp = m >= 0xe0 && m <= 0xef;
    if (isApp || m === 0xfe) {
      const id = body.toString('latin1', 0, Math.min(body.length, 30)).split('\0')[0]!;
      if (m === 0xe0 && id === 'JFIF') {
        if (!jfifDone) { parts.push(JFIF); jfifDone = true; }
        r.kept.push('APP0 JFIF (минимальный)');
        if (len > 16) r.removed.push(`APP0 JFIF: миниатюра/лишнее (${len - 16} байт)`);
      } else if (m === 0xee && id.startsWith('Adobe')) {
        parts.push(seg); // нужен для правильных цветов; внутри только номер версии и флаги
        r.kept.push('APP14 Adobe (флаги цвета, без личных данных)');
      } else {
        const label = m === 0xfe ? 'COM (комментарий)' : m === 0xe1 && id === 'Exif' ? 'APP1 EXIF' : m === 0xe1 ? `APP1 ${id.startsWith('http://ns.adobe.com/xap') ? 'XMP' : id}` :
          m === 0xe2 ? `APP2 ${id || '?'} (цветовой профиль и т. п.)` : m === 0xed ? 'APP13 IPTC/Photoshop' : m === 0xeb ? 'APP11 JUMBF/C2PA (удостоверение контента)' : `APP${m - 0xe0} ${id}`;
        r.removed.push(`${label}, ${len} байт`);
        if (m === 0xe1 && id === 'Exif') r.notes.push(...exifTags(body.subarray(6)).map((t) => `  EXIF ${t}`));
        else r.notes.push(...strings(body).map((s) => `  ${label.split(' ')[0]}: ${s}`));
      }
    } else {
      parts.push(seg); // DQT, SOF, DHT, DRI и т. п. — нужны для декодирования
      r.kept.push(name);
    }
    p += 2 + len;
  }
  if (!jfifDone) parts.splice(1, 0, JFIF);
  return Buffer.concat(parts);
}

// ---------- PNG ----------
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA']);
function cleanPng(buf: Buffer, r: Report): Buffer {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('не PNG');
  const parts: Buffer[] = [PNG_SIG];
  let p = 8;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const chunk = buf.subarray(p, p + 12 + len);
    if (PNG_KEEP.has(type)) { parts.push(chunk); if (!r.kept.includes(type)) r.kept.push(type); }
    else {
      r.removed.push(`${type}, ${len} байт`);
      r.notes.push(...strings(buf.subarray(p + 8, p + 8 + len)).map((s) => `  ${type}: ${s}`));
    }
    p += 12 + len;
    if (type === 'IEND') { r.trailing = buf.length - p; break; }
  }
  return Buffer.concat(parts);
}

function listImages(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      if (SKIP.has(e)) continue;
      const f = join(d, e);
      if (statSync(f).isDirectory()) walk(f);
      else if (EXT.has(extname(e).toLowerCase())) out.push(f);
    }
  };
  for (const d of DIRS) { try { walk(join(ROOT, d)); } catch { /* нет папки */ } }
  return out;
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const files = args.filter((a) => a !== '--check');
let dirty = 0;
for (const f of files.length ? files : listImages()) {
  const buf = readFileSync(f);
  const r: Report = { kept: [], removed: [], notes: [], trailing: 0 };
  const isPng = buf.subarray(0, 8).equals(PNG_SIG);
  const out = isPng ? cleanPng(buf, r) : cleanJpeg(buf, r);
  const rel = relative(ROOT, f).replaceAll('\\', '/');
  const found = r.removed.length > 0 || r.trailing > 0 || !out.equals(buf);
  if (!found) { console.log(`ЧИСТО  ${rel}`); continue; }
  dirty++;
  console.log(`${check ? 'НАЙДЕНО' : 'ОЧИЩЕНО'}  ${rel}  (${buf.length} → ${out.length} байт)`);
  for (const x of r.removed) console.log(`  − ${x}`);
  if (r.trailing) console.log(`  − данные после конца картинки: ${r.trailing} байт`);
  for (const n of r.notes.slice(0, 60)) console.log(n);
  if (!check) writeFileSync(f, out);
}
console.log(dirty ? `${check ? 'С метаданными' : 'Очищено'}: ${dirty}` : 'Все картинки чистые.');
if (check && dirty) process.exit(1);
