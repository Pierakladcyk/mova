/**
 * Имена и фамилии, которых нет в официальной норме: часть речи и склоны видны по самому набору окончаний строки.
 *   Быкаў, Быкава, Быкавай, Быкаву, Быкавы, Быкавым, Быкавымі, Быкавых — фамилия с притяжательным окончанием
 *   Ігнатоўскі, Ігнатоўскага, Ігнатоўская… — фамилия, которая склоняется как прымета
 *   Броўка, Броўкам, Броўку, Броўкі — мужское имя на -а: Творны на -ам, а не -ай
 *   Івашкевіч, Івашкевіча, Івашкевічам, Івашкевічу, Івашкевічы; Агей, Агея, Агеем, Агею, Агеі
 *   Пестрака, Пестраком, Пестраку; Лукашанца, Лукашанцам… — косвенные склоны фамилии на согласную (Пестрак, Лукашанец)
 * Подписывается только то, что однозначно: «Ёркшыры» — это и Месны («у Ёркшыры»), и множны лік, поэтому помета «?»;
 * «Падляшша, Заволжа» — не мужчина, а край: у ніякага роду на шипящую те же окончания, что у имени на -а.
 */
export interface NameTable {
  ptag: string;
  /** Форма → пометы; «?» — форма словаря без пометы. */
  tags: Map<string, string[]>;
}

/** «Падляшша, Заіртышша, Заволжа» — край возле чего-то: ніякі род, хотя окончания как у мужского имени на -а. */
export const isRegion = (first: string): boolean => /([жшч])\1а$|лжа$/.test(first);

type Ends = Record<string, readonly string[]>;
const POSSESSIVE: Ends = {
  '': ['MNS'], а: ['MGS', 'MAS', 'FNS'], у: ['MDS', 'FAS'], ым: ['MIS', 'PDP'], ай: ['FGS', 'FDS', 'FIS', 'FLS'], аю: ['FIS'],
  ы: ['PNP'], ых: ['PGP', 'PAP', 'PLP'], ымі: ['PIP'],
};
const LIKE_ADJ: ReadonlyArray<[RegExp, readonly string[]]> = [
  [/^[ыі]$/, ['MNS']], [/^[аоя]га$/, ['MGS', 'MAS']], [/^[аоя]му$/, ['MDS']], [/^[ыі]м$/, ['MIS', 'MLS', 'PDP']],
  [/^(ая|яя)$/, ['FNS']], [/^[аоя]й$/, ['FGS', 'FDS', 'FIS', 'FLS']], [/^[аоя]ю$/, ['FIS']], [/^(ую|юю)$/, ['FAS']],
  [/^[ыі]я$/, ['PNP']], [/^[ыі]х$/, ['PGP', 'PAP', 'PLP']], [/^[ыі]мі$/, ['PIP']],
];

/** Месны на -е смягчает согласную: Лагута — Лагуце, Бярында — Бярындзе, Тэсла — Тэсьле. */
function locative(stem: string, f: string): boolean {
  if (!f.endsWith('е')) return false;
  const soft = stem.replace(/т$/, 'ц').replace(/д$/, 'дз').replace(/([сзнл])([нлв])$/, '$1ь$2');
  return f === `${stem}е` || f === `${soft}е`;
}

/** Таблица имени по формам одной строки (первая — та, под которой оно записано). Не похоже на имя — null. */
export function nameTable(all: readonly string[]): NameTable | null {
  // «Ўладзімер, Уладзімер…»: после гласной у пишется как ў, слово одно
  const plain = (f: string) => f.replace(/^ў/, 'у').replace(/^Ў/, 'У');
  const fs = [...new Set(all.map(plain))];
  const first = fs[0]!;
  if (fs.length < 2) return null;
  const table = (ptag: string, tagsOf: (f: string) => readonly string[] | undefined): NameTable | null => {
    const tags = new Map<string, string[]>();
    for (const f of all) {
      const t = tagsOf(plain(f));
      if (!t) return null;
      tags.set(f, [...t]);
    }
    return { ptag, tags };
  };
  const has = (f: string) => fs.includes(f);

  if (/([аеоёя]ў|[іы]н)$/.test(first)) {
    const stem = first.replace(/ў$/, 'в');
    if (has(`${stem}ым`) && has(`${stem}ых`)) return table('NPAPNS5', (f) => (f === first ? POSSESSIVE['']! : f.startsWith(stem) ? POSSESSIVE[f.slice(stem.length)] : undefined));
  }
  if (/[ыі]$/.test(first)) {
    const stem = first.slice(0, -1);
    // «Ігнаці, Ігнація» — имя без «й» в конце
    if (fs.length === 2 && first.endsWith('і') && fs[1] === `${first}я`) return table('NPAPNM1', (f) => (f === first ? ['NS'] : ['GS', 'AS']));
    if (!fs.some((f) => /^[аоя]га$/.test(f.slice(stem.length))) || !fs.some((f) => /^(ая|яя)$/.test(f.slice(stem.length)))) return null;
    return table('NPAPNS5', (f) => (f.startsWith(stem) ? LIKE_ADJ.find(([re]) => re.test(f.slice(stem.length)))?.[1] : undefined));
  }
  if (/[ая]$/.test(first)) {
    const stem = first.slice(0, -1);
    const ends = fs.filter((f) => f.startsWith(stem)).map((f) => f.slice(stem.length));
    // -ом без -ы: у имени на -а был бы Родны «Пестракі», значит это формы слова «Пестрак»
    if (fs.length === 3 && first.endsWith('а') && has(`${stem}ом`) && has(`${stem}у`)) return table('NPAPNM1', (f) => (f === first ? ['GS', 'AS'] : f.endsWith('м') ? ['IS'] : ['DS', 'LS']));
    // «Лукашанца, Лукашанцам, Лукашанцу, Лукашанцы»: ц после согласной — от фамилии на -ец с беглым гласным
    if (/[бвгґджзйклмнпрстўфхшч]ц$/.test(stem)) return table('NPAPNM1', (f) => ({ а: ['GS', 'AS'], ам: ['IS'], у: ['DS', 'LS'], ы: ['NP'] })[f.startsWith(stem) ? f.slice(stem.length) : '']);
    if (isRegion(first) || (/(ньн|льл|дзьдз|цьц|зьз|сьс)$/.test(stem) && ends.includes('ем')) || ends.some((e) => e === 'ом')) return null;
    // без Роднага на -ы, -і это может быть и ніякі род, и Родны слова на согласную — тогда не гадаем
    if (!ends.some((e) => /^([аоеёя]м)$/.test(e)) || !ends.some((e) => /^[ыі]$/.test(e)) || ends.some((e) => /^[аоеёя][йю]$/.test(e))) return null;
    const e = fs.find((f) => f !== first && locative(stem, f));
    return table('NPAPNM2', (f) => {
      if (f === e) return ['LS'];
      if (!f.startsWith(stem)) return undefined;
      const end = f.slice(stem.length);
      if (/^[ая]$/.test(end)) return ['NS'];
      if (/^[ыі]$/.test(end)) return ['GS'];
      if (/^[ую]$/.test(end)) return e ? ['DS', 'AS'] : ['DS', 'AS', 'LS'];
      return /^[аоеёя]м$/.test(end) ? ['IS'] : undefined;
    });
  }
  if (!/[бвгґджзйклмнпрстўфхцчшь]$/.test(first)) return null;
  // мужчынскі род: по отчеству и фамилии на -іч, -ыч видно, что это человек
  const stem = first.replace(/[йь]$/, '');
  const person = /[іы]ч$/.test(first);
  const result = table(person ? 'NPAPNM1' : 'NP..NM1', (f) => {
    if (f === first) return ['NS'];
    if (!f.startsWith(stem)) return undefined;
    const end = f.slice(stem.length);
    if (/^[ая]$/.test(end)) return person ? ['GS', 'AS'] : ['GS'];
    if (/^[ую]$/.test(end)) return person ? ['DS', 'LS'] : ['DS'];
    if (/^[аоеё]м$/.test(end)) return ['IS'];
    if (/^[ыі]$/.test(end)) return person ? ['NP'] : ['?'];
    return end === 'е' ? ['LS'] : undefined;
  });
  // «Перм, Пермі» и «Руф, Руф’ю» — жаночы род: у мужчынскага есть Родны на -а или Творны на -м
  return result && [...result.tags.values()].some((t) => t.includes('GS') || t.includes('IS')) ? result : null;
}
