// Формат файлов курса как у автора: элементы списков — по одному в строке, пустая строка между уроками,
// объяснения — по полю в строке. check <файлы…> — проверить, что формат(разбор(файл)) == файл; apply <файлы…> — переформатировать.
const fs = require('fs');
const [mode, ...files] = process.argv.slice(2);

function inline(v) {
  if (Array.isArray(v)) return '[' + v.map(inline).join(', ') + ']';
  if (v && typeof v === 'object') {
    const e = Object.entries(v);
    return e.length ? '{ ' + e.map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ') + ' }' : '{}';
  }
  return JSON.stringify(v);
}

function format(obj) {
  const lines = ['{'];
  const entries = Object.entries(obj);
  entries.forEach(([k, v], i) => {
    const comma = i < entries.length - 1 ? ',' : '';
    if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
      lines.push(`  ${JSON.stringify(k)}: [`);
      v.forEach((item, j) => {
        if (j > 0 && item.lesson !== undefined && v[j - 1].lesson !== item.lesson) lines.push('');
        const end = j < v.length - 1 ? ',' : '';
        // слово с заметкой: заметка — на второй строке
        if (item && item.note && typeof item.note === 'object') {
          const e = Object.entries(item);
          const ni = e.findIndex(([k]) => k === 'note');
          const head = e.slice(0, ni).map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ');
          const tail = e.slice(ni).map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ');
          lines.push('    { ' + head + ',');
          lines.push('      ' + tail + ' }' + end);
        } else lines.push('    ' + inline(item) + end);
      });
      lines.push('  ]' + comma);
    } else if (k === 'explain' && v && typeof v === 'object') {
      lines.push('  "explain": {');
      const es = Object.entries(v);
      es.forEach(([id, e], j) => {
        lines.push(`    ${JSON.stringify(id)}: {`);
        const fsx = Object.entries(e);
        fsx.forEach(([fk, fv], m) => {
          const c = m < fsx.length - 1 ? ',' : '';
          if (fv && typeof fv === 'object' && !Array.isArray(fv)) {
            lines.push(`      ${JSON.stringify(fk)}: {`);
            const sub = Object.entries(fv);
            sub.forEach(([sk, sv], q) => lines.push(`        ${JSON.stringify(sk)}: ${inline(sv)}` + (q < sub.length - 1 ? ',' : '')));
            lines.push('      }' + c);
          } else lines.push(`      ${JSON.stringify(fk)}: ${inline(fv)}` + c);
        });
        lines.push('    }' + (j < es.length - 1 ? ',' : ''));
      });
      lines.push('  }' + comma);
    } else lines.push(`  ${JSON.stringify(k)}: ${inline(v)}${comma}`);
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}

let bad = 0;
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const data = JSON.parse(text);
  // раздел 5 записан обычным JSON с отступом 2
  const out = /s05\.json$/.test(f) ? JSON.stringify(data, null, 2) + '\n' : format(data);
  if (mode === 'check') {
    if (out === text) console.log('совпадает:', f);
    else {
      bad++;
      const a = text.split('\n');
      const b = out.split('\n');
      const i = a.findIndex((x, k) => x !== b[k]);
      console.log('РАЗЛИЧИЕ:', f, 'строка', i + 1, '\n  было:  ', (a[i] ?? '').slice(0, 160), '\n  стало: ', (b[i] ?? '').slice(0, 160));
    }
  } else {
    fs.writeFileSync(f, out);
    console.log('отформатирован:', f);
  }
}
process.exitCode = bad ? 1 : 0;
