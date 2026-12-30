/**
 * Перекрёстная проверка движка в современной норме:
 *  1) каждая построенная форма должна быть в словаре (wordlist.txt);
 *  2) ударение движка должно совпасть с ударением из грамматической базы (если оно есть).
 * Запуск: npm run morph:check
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { P, ensureDir } from './paths.ts';
import { declineNoun, type NounLexeme } from '../core/morph/noun.ts';
import { declineAdj, type AdjLexeme } from '../core/morph/adj.ts';
import { conjugate, type VerbLexeme } from '../core/morph/verb.ts';
import { withStressMark } from '../core/text/normalize.ts';

type GroupRow = [number, ...string[]];
const groups: GroupRow[] = JSON.parse(readFileSync(resolve(P.build, 'dictionary/groups.json'), 'utf8'));
const dict = new Set<string>();
for (const g of groups) for (let i = 1; i < g.length; i++) dict.add((g[i] as string).toLowerCase());

const gdb = new Map<string, string[]>();
for (const line of readFileSync(resolve(P.build, 'stress/forms-gdb.tsv'), 'utf8').split('\n').slice(1)) {
  if (!line) continue;
  const [form, st] = line.split('\t');
  if (form && st) gdb.set(form, st.split('|'));
}

const lex = JSON.parse(readFileSync(resolve(P.curated, 'textbook-lexemes.json'), 'utf8')) as { nouns: NounLexeme[]; adjectives: AdjLexeme[]; verbs: VerbLexeme[] };
const rows: string[] = [];
let total = 0;
let inDict = 0;
let stressAgree = 0;
let stressChecked = 0;
const missing: string[] = [];
const stressDiff: string[] = [];

function check(lemma: string, slot: string, form: string, stress: number) {
  if (!form) return;
  total++;
  const ok = dict.has(form.toLowerCase());
  if (ok) inDict++;
  else missing.push(`${lemma}: ${slot} ${form}`);
  const g = gdb.get(form.toLowerCase());
  if (g && stress > 0) {
    stressChecked++;
    if (g.includes(String(stress))) stressAgree++;
    else stressDiff.push(`${lemma}: ${slot} движок ${withStressMark(form, stress)}, база ${g.map((s) => withStressMark(form, Number(s))).join(' / ')}`);
  }
}

for (const n of lex.nouns) for (const f of declineNoun(n, 'modern')) check(n.lemma, f.slot, f.form, f.stress);
for (const a of lex.adjectives) for (const f of declineAdj(a, 'modern')) check(a.lemma, f.slot, f.form, f.stress);
for (const v of lex.verbs) for (const f of conjugate(v, 'modern')) check(v.inf, f.slot, f.form, f.stress);

// закрытые классы и особые слова (данные учебника): какие формы есть в современном словаре
const closed = JSON.parse(readFileSync(resolve(P.curated, 'textbook-closed.json'), 'utf8')) as {
  tables: Array<{ id: string; lemma: string; forms: Record<string, string> }>;
};
let closedTotal = 0;
let closedIn = 0;
const closedOnly1918: string[] = [];
for (const t of closed.tables) {
  if (t.id === 'TBL-21') continue; // таблица чисел — словосочетания, проверяется отдельно
  for (const [slot, val] of Object.entries(t.forms)) {
    if (val.startsWith('=')) continue; // «=N|G» — вин. как наз. или род., не форма
    for (const v of val.split('|')) {
      if (v === '—') continue;
      const plain = v.normalize('NFD').replace(new RegExp(String.fromCharCode(0x301), 'g'), '').normalize('NFC');
      closedTotal++;
      if (dict.has(plain.toLowerCase())) closedIn++;
      else closedOnly1918.push(`${t.id} ${t.lemma} ${slot}: ${plain}`);
    }
  }
}

rows.push(
  '# Проверка движка в современной норме',
  '',
  `Лексем из таблиц учебника: ${lex.nouns.length + lex.adjectives.length + lex.verbs.length}. Построено форм: ${total}.`,
  '',
  '| Проверка | Результат |',
  '|---|---|',
  `| Форма есть в словаре | ${inDict} из ${total} |`,
  `| Ударение совпало с грамматической базой | ${stressAgree} из ${stressChecked} проверенных |`,
  '',
  '## Формы движка, которых нет в словаре',
  '',
  missing.length ? missing.map((m) => '- ' + m).join('\n') : 'Нет.',
  '',
  '## Расхождения ударения с грамматической базой',
  '',
  stressDiff.length ? stressDiff.map((m) => '- ' + m).join('\n') : 'Нет.',
  '',
  '## Закрытые классы и особые слова (данные учебника)',
  '',
  `Форм в таблицах: ${closedTotal}; есть в словаре: ${closedIn}. Формы только из учебника 1918 г. (в уроках не учим, в справочнике показываем с пометой):`,
  '',
  closedOnly1918.length ? closedOnly1918.map((m) => '- ' + m).join('\n') : 'Нет.',
  '',
);
writeFileSync(resolve(ensureDir(P.reports), 'morph-check.md'), rows.join('\n'));
console.log(`Движок (modern): ${inDict}/${total} форм есть в словаре; ударение совпало с грамматической базой ${stressAgree}/${stressChecked}.`);
