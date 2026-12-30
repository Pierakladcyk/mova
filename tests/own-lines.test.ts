/**
 * Таблица слова собирается только из его собственных строк словаря (src/pipeline/own-lines.ts).
 * Примеры — настоящие строки, на которых сборка когда-то ошибалась: «год» получал «гадаў» от слова «гад».
 */
import { describe, expect, it } from 'vitest';
import { OwnLines, stressInStem, stressOf, type OwnLexeme } from '../src/pipeline/own-lines.ts';
import { bareStart, isReflexive, plainOf, shiftStress, soundTwins } from '../src/pipeline/twins.ts';
import { setAnimacy, type RawLexeme } from '../src/pipeline/dict-forms.ts';

/** Формы пишутся «NS:год GS:году»; ударение — «NP:каралі'3», догадка о заимствовании — «DS:бэлу~». */
const word = (lemma: string, ptag: string, forms: string): OwnLexeme => ({
  id: lemma,
  lemma,
  ptag,
  pos: ptag[0] === 'V' ? 'verb' : ptag[0] === 'A' ? 'adj' : 'noun',
  forms: forms.split(' ').map((x) => {
    const m = /^(\w+):([^'~]+)(?:'(\d))?(~)?$/.exec(x)!;
    return { t: m[1]!, f: m[2]!, s: m[3] ?? '', src: 'gdb', ...(m[4] ? { ref: 'loan' } : {}) };
  }),
});
/** Строки словаря (нумеруются с нуля) и слова, которые на них претендуют. */
function world(lines: string[], words: OwnLexeme[], names: number[] = []): OwnLines {
  const lineForms = new Map(lines.map((l, n) => [n, l.split(' ')] as const));
  const formLines = new Map<string, number[]>();
  for (const [n, fs] of lineForms) for (const f of fs) formLines.set(f, [...(formLines.get(f) ?? []), n]);
  return new OwnLines(words, lineForms, formLines, new Set(names));
}

describe('чужая форма в таблицу слова не попадает', () => {
  const god = word('год', 'NCIINM1', 'NS:год AS:год GS:году GS:года DS:году IS:годам LS:годзе NP:гады GP:гадоў DP:гадам IP:гадамі LP:гадах');
  const gad = word('гад', 'NCAINM1', 'NS:гад GS:гада AS:гада DS:гаду IS:гадам LS:гадзе NP:гады GP:гадаў AP:гадаў DP:гадам IP:гадамі LP:гадах');
  it('год — гадоў, а «гадаў» — это формы слова «гад»', () => {
    const own = world(['год года годам годзе году', 'гад гада гадам гадамі гадах гадаў гадзе гаду гады'], [god, gad]);
    expect([own.owns(god, 0), own.owns(god, 1), own.owns(gad, 1)]).toEqual([true, false, true]);
    expect(own.stands(god, 'гадаў')).toBe(false);
    expect(own.stands(gad, 'гадаў')).toBe(true);
  });
  it('раздзел — раздзелу, а «раздзела» — прошедшее время глагола «раздзець»', () => {
    const noun = word('разьдзел', 'NCIINM1', 'NS:разьдзел GS:разьдзелу GS:разьдзела DS:разьдзелу IS:разьдзелам LS:разьдзеле NP:разьдзелы GP:разьдзелаў DP:разьдзелам IP:разьдзеламі LP:разьдзелах');
    const verb = word('разьдзець', 'VTPN1', '0:разьдзець PFS:разьдзела PNS:разьдзела PMS:разьдзеў PXP:разьдзелі PG:разьдзеўшы F1S:разьдзену');
    const own = world(['разьдзел разьдзелам разьдзеламі разьдзелах разьдзелаў разьдзеле разьдзелу разьдзелы', 'разьдзець разьдзела разьдзелася разьдзелі разьдзеліся разьдзецца разьдзеў разьдзеўся разьдзеўшы разьдзеўшыся'], [noun, verb]);
    expect([own.stands(noun, 'разьдзелу'), own.stands(noun, 'разьдзела'), own.stands(verb, 'разьдзела')]).toEqual([true, false, true]);
  });
  it('гульня — гульням, а «гульнём» — «мы гульнём» от глагола «гульнуць»', () => {
    const noun = word('гульня', 'NCIINF2', 'NS:гульня GS:гульні DS:гульні AS:гульню IS:гульнёй IS:гульнёю NP:гульні GP:гульняў DP:гульням DP:гульнём IP:гульнямі LP:гульнях');
    const verb = word('гульнуць', 'VIPN1', '0:гульнуць F1S:гульну F2S:гульнеш F3S:гульне F1P:гульнём F2P:гульняце F3P:гульнуць PMS:гульнуў PFS:гульнула PXP:гульнулі I2S:гульні I2P:гульніце PG:гульнуўшы');
    const own = world(['гульня гульню гульням гульнямі гульнях гульняў гульнёй гульнёю гульні', 'гульну гульне гульнеш гульнула гульнулі гульнуць гульнуў гульнуўшы гульняце гульнём гульні гульніце'], [noun, verb]);
    expect([own.stands(noun, 'гульням'), own.stands(noun, 'гульнём'), own.stands(verb, 'гульнём')]).toEqual([true, false, true]);
  });
  it('у глагола «даліць» нет форм слова «даль», хотя «даль» — его загадны лад', () => {
    const noun = word('даль', 'NCIINF3', 'NS:даль AS:даль GS:далі DS:далі LS:далі NP:далі IS:дальлю GP:даляў DP:далям IP:далямі LP:далях');
    const verb = word('даліць', 'VTPN1', '0:даліць I2S:даль I2S:далі F1S:дальлю PMS:даліў PFS:даліла PXP:далілі PG:даліўшы F1P:даліём');
    const own = world(['даль дальлю далям далямі далях даляў далі', 'даліць даліецца даліла далілася далілі даліліся даліцца даліюцца даліў даліўся даліўшы'], [noun, verb]);
    expect([own.owns(noun, 0), own.owns(verb, 0), own.owns(noun, 1), own.owns(verb, 1)]).toEqual([true, false, false, true]);
  });
  it('вымаляць — «они вымолят» от «вымаліць», а не отдельный глагол', () => {
    const done = word('вымаліць', 'VTPN2', '0:вымаліць F1S:вымалю F2S:вымаліш F3S:вымаліць F1P:вымалім F2P:вымаліце F3P:вымаляць PMS:вымаліў PFS:вымаліла PXP:вымалілі I2S:вымалі I2P:вымаліце PG:вымаліўшы');
    const going = word('вымаляць', 'VTMN1', '0:вымаляць R1S:вымаляю R2S:вымаляеш R3S:вымаляе PMS:вымаляў PFS:вымаляла PXP:вымалялі');
    const own = world(['вымаліць вымалю вымаляць вымалі вымаліла вымалілі вымалім вымаліце вымаліш вымаліў вымаліўшы'], [done, going]);
    expect([own.owns(done, 0), own.owns(going, 0)]).toEqual([true, false]);
    expect(own.attested(going)).toBe(false);
  });
  it('чох и чоха, Юлій и Юлія: у каждого своя строка', () => {
    const f = word('чоха', 'NCIINF2', 'NS:чоха GS:чохі NP:чохі DS:чосе LS:чосе AS:чоху IS:чохай IS:чохаю GP:чох DP:чохам IP:чохамі LP:чохах');
    const own = world(['чох чохам чохамі чохах чохаў чоху чохі', 'чоха чосе чох чохай чохам чохамі чохах чохаю чоху чохі'], [f]);
    expect([own.owns(f, 0), own.owns(f, 1)]).toEqual([false, true]);
  });
  it('бак и бака: строка без «бакай» — Родны слова «бак», у которого начальная форма записана отдельно', () => {
    const m = word('бак', 'NCIINM1', 'NS:бак AS:бак GS:бака DS:баку LS:баку IS:бакам NP:бакі GP:бакаў DP:бакам IP:бакамі LP:баках');
    const f = word('бака', 'NCIINF2', 'NS:бака GS:бакі DS:бацы LS:бацы AS:баку IS:бакай IS:бакаю NP:бакі GP:бакаў DP:бакам IP:бакамі LP:баках');
    const own = world(['бак', 'бака бакай бакам бакамі баках бакаю бакаў баку бакі бацы', 'бака бакам бакамі баках бакаў баку бакі'], [m, f]);
    expect([own.owns(m, 0), own.owns(m, 1), own.owns(m, 2), own.owns(f, 1)]).toEqual([true, false, true, true]);
  });
  it('догадка о заимствовании не отбирает имя: «Бэлу» — это Бэла, а не «бел»', () => {
    const bel = word('бел', 'NCIINM1', 'NS:бел AS:бел DS:бэлу~');
    expect([...world(['бел', 'бэлу'], [bel], [1]).wrongForms(bel)]).toEqual(['бэлу']);
  });
});

describe('своя строка узнаётся, даже если записана не под начальной формой', () => {
  it('стрэлы, стрэл… — множественное число слова «страла»', () => {
    const f = word('страла', 'NCIINF2', 'NS:страла GS:стралы DS:страле LS:страле AS:стралу IS:стралой IS:стралою NP:стрэлы AP:стрэлы GP:стрэл GP:стрэлаў DP:стрэлам IP:стрэламі LP:стрэлах');
    const m = word('стрэл', 'NCIINM1', 'NS:стрэл AS:стрэл GS:стрэлу DS:стрэлу IS:стрэлам LS:стрэле NP:стрэлы AP:стрэлы GP:стрэлаў DP:стрэлам IP:стрэламі LP:стрэлах');
    const own = world(['страла страле стралой стралою стралу стралы', 'стрэл стрэлам стрэламі стрэлах стрэлаў стрэле стрэлу стрэлы', 'стрэлы стрэл стрэлам стрэламі стрэлах стрэлаў'], [f, m]);
    expect([own.owns(f, 0), own.owns(f, 1), own.owns(f, 2), own.owns(m, 1)]).toEqual([true, false, true, true]);
  });
  it('пячэй, пячам, пячамі, пячах — множественное число слова «печ»', () => {
    const pec = word('печ', 'NCIINF3', 'NS:печ AS:печ GS:печы DS:печы LS:печы NP:печы IS:печчу GP:пячэй GP:печаў DP:печам IP:печамі LP:печах');
    expect(world(['печ печам печамі печах печаў печчу печы', 'пячэй пячам пячамі пячах'], [pec]).owns(pec, 1)).toBe(true);
  });
  it('паскрэбкі — множественное от «паскрэбак», а каралі (бусы) — не от «кароль»: ударение другое', () => {
    const pl = word('паскрэбкі', 'NCIINP7', "NP:паскрэбкі'2 AP:паскрэбкі'2 GP:паскрэбак'2 GP:паскрэбкаў'2 DP:паскрэбкам'2 IP:паскрэбкамі'2 LP:паскрэбках'2");
    const sg = word('паскрэбак', 'NCIINM1', "NS:паскрэбак'2 AS:паскрэбак'2 GS:паскрэбка'2 NP:паскрэбкі'2 AP:паскрэбкі'2 GP:паскрэбкаў'2 DP:паскрэбкам'2 IP:паскрэбкамі'2 LP:паскрэбках'2");
    const a = world(['паскрэбак', 'паскрэбкі паскрэбкаў паскрэбкам паскрэбкамі паскрэбках'], [pl, sg]);
    expect([a.owns(pl, 0), a.owns(sg, 0)]).toEqual([true, true]);
    const beads = word('каралі', 'NCIINP7', "NP:каралі'2 AP:каралі'2 GP:караляў'2 DP:каралям'2 IP:каралямі'2 LP:каралях'2");
    const king = word('кароль', 'NCAPNM1', "NS:кароль'2 GS:караля'3 AS:караля'3 DS:каралю'3 LS:каралю'3 IS:каралём'3 NP:каралі'3 GP:каралёў'3 DP:каралям'3 IP:каралямі'3 LP:каралях'3");
    const b = world(['кароль', 'караля каралю каралям каралямі каралях каралём каралёў каралі'], [beads, king]);
    expect([b.owns(beads, 1), b.owns(king, 1)]).toEqual([false, true]);
  });
  it('глагол и его возвратная пара, пара по виду записаны в одной строке', () => {
    const plain = word('абапіваць', 'VTMN1', '0:абапіваць R1S:абапіваю R3S:абапівае PMS:абапіваў PFS:абапівала PXP:абапівалі');
    const self = word('абапівацца', 'VIMR1', '0:абапівацца R1S:абапіваюся R3S:абапіваецца PMS:абапіваўся PFS:абапівалася PXP:абапіваліся');
    const a = world(['абапіваю абапівае абапіваецца абапівала абапівалася абапівалі абапіваліся абапівацца абапіваць абапіваюся абапіваў абапіваўся'], [plain, self]);
    expect([a.owns(plain, 0), a.owns(self, 0)]).toEqual([true, true]);
    const going = word('вянуць', 'VIMN1', '0:вянуць R1S:вяну R2S:вянеш R3S:вяне R1P:вянем R2P:вянеце R3P:вянуць');
    const done = word('завянуць', 'VIPN1', '0:завянуць F1S:завяну F2S:завянеш F3S:завяне F1P:завянем F2P:завянеце F3P:завянуць');
    const b = world(['вяну вяне вянем вянеце вянеш вянула вянулі вянуць вянуў вяні вяніце завяне завянем завянеце завянеш завяну завянула завянулі завянуць завянуў завяні завяніце'], [going, done]);
    expect([b.owns(going, 0), b.owns(done, 0)]).toEqual([true, true]);
  });
});

describe('слов, которых в словаре нет, в приложении быть не должно', () => {
  const line = 'хітрун хітруна хітрунам хітрунамі хітрунах хітруне хітруном хітруноў хітруну хітруны';
  const man = word('хітрун', 'NCAPNM1', 'NS:хітрун GS:хітруна AS:хітруна DS:хітруну IS:хітруном LS:хітруне NP:хітруны GP:хітруноў DP:хітрунам IP:хітрунамі LP:хітрунах');
  it('«хітруны» (хитрунья) собралась из одной формы слова «хітрун» — это призрак', () => {
    const ghost = word('хітруння', 'NCAPNF2', 'GS:хітруны~ DS:хітруны~ LS:хітруны~ NP:хітруны~');
    const own = world([line], [man, ghost]);
    expect([own.isGhost(ghost, 12), own.isGhost(man, 11)]).toEqual([true, false]);
  });
  it('«шале» (домик) стоит только среди форм слова «шал»', () => {
    const shal = word('шал', 'NCIINM1', 'NS:шал AS:шал GS:шалу DS:шалу IS:шалам LS:шале');
    const chalet = word('шале', 'NCIINN0', 'NS:шале GS:шале DS:шале AS:шале IS:шале LS:шале');
    const own = world(['шал шалам шале шалу'], [shal, chalet]);
    expect([own.isUnattested(chalet), own.isUnattested(shal)]).toEqual([true, false]);
    expect(world(['шал шалам шале шалу', 'шале'], [shal, chalet]).isUnattested(chalet)).toBe(false);
  });
  it('вілкі (ухват) и пірожнае остаются: такие слова законно записаны внутри чужой строки', () => {
    const fork = word('вілка', 'NCIINF2', 'NS:вілка GS:вілкі NP:вілкі DS:вілцы AS:вілку IS:вілкай GP:вілак DP:вілкам IP:вілкамі LP:вілках');
    const forks = word('вілкі', 'NCIINP7', 'NP:вілкі AP:вілкі GP:вілак DP:вілкам IP:вілкамі LP:вілках');
    expect(world(['вілка вілак вілкай вілкам вілкамі вілках вілку вілкі вілцы'], [fork, forks]).isUnattested(forks)).toBe(false);
    const adj = word('пірожны', 'ARP', 'MNS:пірожны NNS:пірожнае FNS:пірожная MGS:пірожнага NGS:пірожнага MDS:пірожнаму PNP:пірожныя');
    const cake = word('пірожнае', 'NCIINN5', 'NS:пірожнае GS:пірожнага DS:пірожнаму NP:пірожныя');
    expect(world(['пірожны пірожнага пірожнае пірожнаму пірожная пірожныя'], [adj, cake]).isUnattested(cake)).toBe(false);
  });
  it('догадка о заимствовании «сір» → «сыр» — это уже существующее слово «сыр»', () => {
    const cheese = word('сыр', 'NCIINM1', 'NS:сыр AS:сыр GS:сыру DS:сыру IS:сырам LS:сыры NP:сыры GP:сыроў');
    const sir = word('сір', 'NCAPNM1', 'NS:сыр~ GS:сыру~ DS:сыру~ IS:сырам~');
    const own = world(['сыр сырам сыроў сыру сыры'], [cheese, sir]);
    expect([own.isWrongGuess(sir), own.isWrongGuess(cheese)]).toEqual([true, false]);
  });
});

describe('одна форма с разным началом и возвратные формы', () => {
  it('ў после гласной и приставное «і»', () => {
    expect(['ўзяць', 'імху', 'ільвіца', 'іва', 'мова'].map(bareStart)).toEqual(['узяць', 'мху', 'львіца', 'іва', 'мова']);
    const have = new Set(['ўзяць', 'імху', 'іва']);
    expect([soundTwins('узяць', (x) => have.has(x)), soundTwins('мху', (x) => have.has(x)), soundTwins('ва', (x) => have.has(x))]).toEqual([['ўзяць'], ['імху'], []]);
    // лишняя гласная в начале сдвигает номер ударной
    expect([shiftStress('імху', '2', 'мху'), shiftStress('мху', '1', 'імху'), shiftStress('узяць', '2', 'ўзяць'), shiftStress('мху', '', 'імху')]).toEqual(['1', '2', '1', '']);
  });
  it('возвратная форма берёт метку у обычной', () => {
    const labels = (f: string, tag: string) => plainOf(f).filter((x) => x.fits(tag)).map((x) => x.form);
    expect(labels('нальесься', 'F2S')).toEqual(['нальеш']);
    expect(labels('нальецца', 'F3S')).toEqual(['нальець', 'налье']);
    expect(labels('наліцца', '0')).toEqual(['наліць']);
    expect(labels('наліўся', 'PMS')).toEqual(['наліў']);
    expect(labels('мова', 'NS')).toEqual([]);
    expect(['баяцца', 'баішся', 'мецца', 'вуліца', 'разьдзеўшыся'].map(isReflexive)).toEqual([true, true, true, false, true]);
  });
  it('ударение видно по букве ё; окончание и основа различаются', () => {
    expect([stressOf('бярвёны', ''), stressOf('сталы', '2'), stressOf('сталы', '')]).toEqual(['2', '2', '']);
    expect([stressInStem('гад', '1'), stressInStem('гад', '2'), stressInStem('гад', '')]).toEqual([true, false, false]);
  });
});

describe('живое или нет', () => {
  const noun = (forms: string): RawLexeme => ({ ...word('слова', 'NC..NM1', forms), lines: [], status: '', forms: word('слова', 'NC..NM1', forms).forms.map((f) => ({ ...f, src: 'model' as const })) });
  it('Вінавальны склон: бачу філёзафа, але бачу кампутар', () => {
    const man = noun('NS:філёзаф GS:філёзафа NP:філёзафы GP:філёзафаў');
    setAnimacy(man, 'AP');
    expect(man.ptag).toBe('NCAPNM1');
    expect(man.forms.filter((f) => f.t[0] === 'A').map((f) => `${f.t}:${f.f}`).sort()).toEqual(['AP:філёзафаў', 'AS:філёзафа']);
    const thing = noun('NS:кампутар GS:кампутара NP:кампутары GP:кампутараў');
    setAnimacy(thing, 'II');
    expect(thing.forms.filter((f) => f.t[0] === 'A').map((f) => `${f.t}:${f.f}`).sort()).toEqual(['AP:кампутары', 'AS:кампутар']);
  });
});

describe('слова, которые пишутся одинаково', () => {
  const valok = word('валок', 'NCIINM1', "NS:валок AS:валок GS:валка DS:валку LS:валку IS:валком NP:валкі AP:валкі GP:валкоў DP:валкам IP:валкамі LP:валках");
  const valka = word('валка', 'NCIINF2', 'NS:валка GS:валкі DS:валцы AS:валку IS:валкай LS:валцы NP:валкі AP:валкі GP:валак DP:валкам IP:валкамі LP:валках');
  const lines = ['валка валкай валку валкі валцы', 'валка валкам валкамі валках валком валкоў валку валкі', 'валок'];
  it('«валка, валкам, валком, валкоў» без «валкай» — это «валок», а не «валка»', () => {
    const own = world(lines, [valok, valka]);
    expect([own.isNamesake(valka, 1), own.isNamesake(valka, 0)]).toEqual([true, false]);
    expect([own.owns(valok, 1), own.owns(valka, 1), own.owns(valka, 0)]).toEqual([true, false, true]);
    expect([own.stands(valok, 'валкоў'), own.stands(valka, 'валкам')]).toEqual([true, false]);
  });
  it('адсадка — Родны слова «адсадак»: слова жаночага роду в словаре нет', () => {
    const cut = word('адсадак', 'NCIINM1', 'NS:адсадак GS:адсадка DS:адсадку IS:адсадкам LS:адсадку NP:адсадкі GP:адсадкаў DP:адсадкам IP:адсадкамі LP:адсадках');
    const ghost = word('адсадка', 'NCIINF2', 'NS:адсадка GS:адсадкі DS:адсадцы AS:адсадку IS:адсадкай LS:адсадцы NP:адсадкі GP:адсадак DP:адсадкам IP:адсадкамі LP:адсадках');
    const own = world(['адсадак адсадка адсадкам адсадкамі адсадках адсадкаў адсадку адсадкі'], [cut, ghost]);
    expect([own.isUnwritten(ghost), own.isUnwritten(cut)]).toEqual([true, false]);
  });
  it('выбег, выбегла, выбеглі — прошлы час глагола, а не существительное', () => {
    const verb = word('выбегчы', 'VIPN1', '0:выбегчы PMS:выбег PFS:выбегла PXP:выбеглі PG:выбегшы F1S:выбегу');
    const ghost = word('выбег', 'NCIINM1', 'NS:выбег AS:выбег GS:выбегу DS:выбегу IS:выбегам LS:выбегу');
    const own = world(['выбег выбегла выбеглі выбегу выбегчы выбегшы'], [verb, ghost]);
    expect(own.isUnwritten(ghost)).toBe(true);
    // записано со своим Творным — слово есть
    expect(world(['выбег выбегла выбеглі выбегу выбегчы выбегшы', 'выбег выбегам выбегу'], [verb, ghost]).isUnwritten(ghost)).toBe(false);
  });
  it('батыяль, батыяльлю — жаночы род; батыяль мужчынскага роду в словаре нет', () => {
    const male = word('батыяль', 'NCIINM1', 'NS:батыяль AS:батыяль GS:батыялю DS:батыялю IS:батыялем LS:батыялі');
    expect(world(['батыяль батыяльлю батыялі'], [male]).isUnwritten(male)).toBe(true);
  });
  it('ку́чма и кучма́: Творны показывает, какое из них записано', () => {
    const hat = word('кучма', 'NCIINF2', "NS:кучма'1 GS:кучмы'1 IS:кучмай'1");
    const other = word('кучма', 'NCIINF2', "NS:кучма'2 GS:кучмы'2 IS:кучмой'2");
    other.id = 'кучма-2';
    const own = world(['кучма кучмай кучмы'], [hat, other]);
    expect(own.isUnwritten(other)).toBe(true);
    expect(own.writtenTwin(other)).toBe(hat);
    expect(own.writtenTwin(hat)).toBeUndefined();
  });
  it('инфанта, инфантам, інфантаў: строка про інфанта, даже если есть и «інфанта»', () => {
    const man = word('інфант', 'NCAPNM1', 'NS:інфант GS:інфанта AS:інфанта DS:інфанту IS:інфантам LS:інфанце NP:інфанты GP:інфантаў DP:інфантам IP:інфантамі LP:інфантах');
    const lady = word('інфанта', 'NCAPNF2', 'NS:інфанта GS:інфанты DS:інфанце AS:інфанту IS:інфантай LS:інфанце NP:інфанты GP:інфант DP:інфантам IP:інфантамі LP:інфантах');
    const own = world(['інфанта інфантай інфанту інфанты інфанце', 'інфанта інфантам інфантамі інфантах інфантаў інфанту інфанты інфанце', 'інфант'], [man, lady]);
    expect([own.owns(man, 1), own.owns(lady, 1), own.owns(lady, 0), own.owns(man, 0)]).toEqual([true, false, true, false]);
  });
  it('рог — рага: строка принадлежит тому из двойников, у кого больше форм', () => {
    const horn = word('рог', 'NCIINM1', 'NS:рог AS:рог GS:рогу DS:рогу LS:рагу GP:рагоў DP:рагам IP:рагамі LP:рагах');
    const corner = word('рог', 'NCIINM1', 'NS:рог AS:рог GS:рага DS:рагу IS:рагом LS:рагу NP:рагі GP:рагоў DP:рагам DP:рагом IP:рагамі LP:рагах');
    corner.id = 'рог-2';
    const own = world(['рага рагам рагамі рагах рагом рагоў рагу рагі', 'рог рогу'], [horn, corner]);
    expect(own.owns(corner, 0)).toBe(true);
    expect(own.stands(corner, 'рагом')).toBe(true);
  });
  it('«ярка, яркам, ярком, яркоў» — формы слова «ярок», а не прыслоўе «ярка»', () => {
    const adverb = { ...word('ярка', 'RA', 'P:ярка'), pos: 'adv' };
    const place = word('ярок', 'NCIINM1', 'NS:ярок GS:ярка DS:ярку IS:ярком LS:ярку NP:яркі GP:яркоў DP:яркам IP:яркамі LP:ярках');
    const own = world(['ярка яркам яркамі ярках ярком яркоў ярку яркі', 'ярок'], [adverb, place]);
    expect([own.owns(adverb, 0), own.owns(place, 0)]).toEqual([false, true]);
  });
  it('прымета «каралёў» по строке фамилии «Каралёў» не считается записанной', () => {
    const adj = word('каралёў', 'APP', 'MNS:каралёў MGS:каралёвага FNS:каралёва FGS:каралёвай');
    const line = 'каралёў каралёва каралёвай каралёву каралёвы каралёвым каралёвымі каралёвых';
    expect([world([line], [adj], [0]).attested(adj), world([line], [adj]).attested(adj)]).toEqual([false, true]);
  });
});

describe('слово без начальной формы', () => {
  it('«Бараны» собраны из «Баранаў» — формы фамилии: такое слово убирается', () => {
    const village = word('бараны', 'NPIINP7', 'GP:баранаў DP:баранам IP:баранамі LP:баранах');
    const surname = word('баранаў', 'APP', 'MNS:баранаў MGS:баранава FNS:баранава FGS:баранавай');
    const own = world(['баранаў баранава баранавай'], [village, surname], [0]);
    expect([own.isHeadless(village), own.isStray(village), own.isHeadless(surname)]).toEqual([true, true, false]);
  });
  it('«воплескі, воплескам…» остаётся: о нём говорит целая строка', () => {
    const claps = word('воплеск', 'NCIINM1', 'GS:воплеску DS:воплеску IS:воплескам NP:воплескі AP:воплескі GP:воплескаў DP:воплескам IP:воплескамі LP:воплесках');
    const own = world(['воплескі воплескам воплескамі воплесках воплескаў'], [claps]);
    expect([own.isHeadless(claps), own.isStray(claps)]).toEqual([true, false]);
  });
  it('«замерзці» при записанном «замерзнуць» — то же слово, отдельно не нужно', () => {
    const main = word('замерзнуць', 'VIPN1', '0:замерзнуць F1S:замерзну F3S:замерзне PMS:замерз PFS:замерзла PXP:замерзлі PG:замерзшы');
    const ghost = word('замерзці', 'VIPN1', 'PMS:замерз PFS:замерзла PNS:замерзла PXP:замерзлі PG:замерзшы');
    const own = world(['замерз замерзла замерзлі замерзне замерзну замерзнуць замерзшы'], [main, ghost]);
    expect([own.isHeadless(ghost), own.isStray(ghost), own.isStray(main)]).toEqual([true, true, false]);
  });
});
