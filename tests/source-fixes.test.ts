/** Описки грамматической базы и ручной список data/curated/dict-forms.txt (src/pipeline/source-fixes.ts, dict-forms.ts). */
import { describe, expect, it } from 'vitest';
import { applyFix, fixTags, parseFixes, type SourceForm } from '../src/pipeline/source-fixes.ts';
import { mergeInto, personTags, type RawLexeme } from '../src/pipeline/dict-forms.ts';

/** «месны:NS месным:MAS/2» → формы источника. */
const forms = (text: string): SourceForm[] => text.split(' ').map((x) => {
  const [form, rest] = x.split(':') as [string, string];
  const [tag, stress] = rest.split('/');
  return { form, tag: tag!, stress: stress ?? '1', rule: '' };
});
const text = (list: readonly SourceForm[]) => list.map((x) => `${x.form}:${x.tag}`).sort().join(' ');
const same = (a: string, b: string) => a === b;

describe('строки «= номер слово : правка»', () => {
  it('снять помету, добавить, оставить без пометы, сменить тег слова', () => {
    const { fixes, errors } = parseFixes('# заметка\n= g1 месны : месным -MAS\n= g2 слова : форма -FDS +FGS/3; другая +?\n= w3 Кузьма [NPAPNM2]\n');
    expect(errors).toEqual([]);
    expect(fixes.get('g1')).toMatchObject({ word: 'месны', forms: [{ form: 'месным', drop: ['MAS'], add: [] }] });
    expect(fixes.get('g2')!.forms).toEqual([{ form: 'форма', drop: ['FDS'], add: [{ tag: 'FGS', stress: '3' }] }, { form: 'другая', drop: [], add: [{ tag: '?', stress: '' }] }]);
    expect(fixes.get('w3')).toMatchObject({ word: 'Кузьма', ptag: 'NPAPNM2', forms: [] });
  });
  it('непонятная строка — ошибка, а не тихий пропуск', () => {
    for (const bad of ['= g1 месны', '= g1 месны : месным', '= 1 месны : месным -MAS', '= g1 месны : месным MAS']) expect(parseFixes(bad).errors, bad).toHaveLength(1);
  });
  it('правка применяется, а устаревшая правка — ошибка', () => {
    const { fixes } = parseFixes('= g1 месны : месным -MAS\n= g2 барыла : барыле -DS +LS/2');
    const items = forms('месны:MNS месным:MAS месным:MIS');
    expect(text(applyFix(items, fixes.get('g1')!, same).items)).toBe('месны:MNS месным:MIS');
    expect(applyFix(forms('месны:MNS месным:MIS'), fixes.get('g1')!, same).errors).toHaveLength(1);
    expect(applyFix(forms('месны:MNS'), fixes.get('g1')!, same).errors).toHaveLength(1);
    expect(applyFix(forms('барыла:NS барыле:DS/3'), fixes.get('g2')!, same).items).toContainEqual({ form: 'барыле', tag: 'LS', stress: '2', rule: '' });
  });
});

describe('помета, которая противоречит окончанию', () => {
  it('прошлы час: «акумулявалі» — множны лік, а не жаночы род', () => {
    const done = fixTags('VTMN1', forms('акумуляваў:PMS/5 акумулявалі:PFS/5 акумулявала:PNS/5 акумулявалі:PXP/5'));
    expect(text(done)).toBe('акумулявала:PFS акумулявала:PNS акумулявалі:PXP акумуляваў:PMS');
  });
  it('верные пометы не меняются', () => {
    const items = forms('браць:0 браў:PMS брала:PFS/2 брало:PNS/2 бралі:PXP/2');
    expect(fixTags('VTMN1', items)).toEqual(items);
  });
  it('Творны «кіназалям» — это Давальны множнага', () => {
    const items = forms('кіназаль:NS кіназалям:IS кіназалям:DP').map((x) => ({ ...x, rule: 'l' }));
    expect(text(fixTags('NCIINM1', items))).toBe('кіназаль:NS кіназалям:DP');
  });
});

describe('статья — часть другой статьи', () => {
  it('лицо видно по окончанию', () => {
    const f = (w: string) => personTags(w, 'абліпнуць', 'F').join(' ');
    expect(['абліпну', 'абліпнеш', 'абліпне', 'абліпнем', 'абліпнеце', 'абліпнуць'].map(f)).toEqual(['F1S', 'F2S', 'F3S', 'F1P', 'F2P', '0 F3P']);
    const back = (w: string) => personTags(w, 'ліцца', 'R').join(' ');
    expect(['льлецца', 'льлюцца', 'льешся'].map(back)).toEqual(['R3S', 'R3P', 'R2S']);
    // «абліп» — прошлы час: по окончанию лица нет, помету не выдумываем
    expect(personTags('абліп', 'абліпнуць', 'F')).toEqual([]);
  });
  const word = (lemma: string, pos: string, ptag: string, list: string): RawLexeme => ({
    id: lemma, lemma, pos, ptag, lines: [lemma.length], status: pos === '?' ? 'needs_review' : 'source',
    forms: list.split(' ').map((x) => ({ f: x.split(':')[0]!, t: x.split(':')[1]!, s: '', src: 'dict' as const })),
  });
  const list = (x: RawLexeme) => x.forms.map((f) => `${f.f}:${f.t}${f.s ? `/${f.s}` : ''}`).sort().join(' ');
  it('«абліпну, абліпне…» и «абліпнуць»', () => {
    const to = word('абліпнуць', 'verb', 'VIPN1', 'абліпнуць:0');
    mergeInto(word('абліпну', '?', '', 'абліпну:? абліпне:?'), to, '', 2);
    expect(list(to)).toBe('абліпне:F3S/2 абліпну:F1S/2 абліпнуць:0');
    expect(to.lines).toEqual([7, 9]);
  });
  it('глагол без части речи получает её вместе с видом', () => {
    const to = word('ґерґетаць', '?', '', 'ґерґетаць:?');
    mergeInto(word('ґерґечу', '?', '', 'ґерґечу:? ґерґеча:?'), to, 'M', 0);
    expect([to.pos, to.ptag, to.status, list(to)]).toEqual(['verb', 'V.MN1', 'generated_by_rule', 'ґерґетаць:0 ґерґеча:R3S ґерґечу:R1S']);
  });
  it('склоны фамилии присоединяются к начальной форме', () => {
    const to = word('Лукашанец', '?', '', 'Лукашанец:?');
    mergeInto(word('Лукашанца', 'noun', 'NPAPNM1', 'Лукашанца:GS Лукашанца:AS Лукашанцам:IS'), to, '', 0);
    expect([to.pos, to.ptag, list(to)]).toEqual(['noun', 'NPAPNM1', 'Лукашанец:NS Лукашанца:AS Лукашанца:GS Лукашанцам:IS']);
  });
  it('одна форма с названной пометой: тае — Родны слова «тая»', () => {
    const to = word('той', 'pron', 'SAD0', 'той:MNS');
    mergeInto(word('тае', '?', '', 'тае:?'), to, 'FGS/2', 0);
    expect(list(to)).toBe('тае:FGS/2 той:MNS');
  });
});
