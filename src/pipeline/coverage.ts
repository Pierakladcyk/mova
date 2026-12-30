/** Матрица покрытия: какими видами заданий тренируется каждое правило учебника. */
import type { PracticeData, SectionData } from '../core/course/types.ts';
import { RULE_KINDS, materialOf, ruleKinds, ruleMakers, type RuleKind } from '../core/course/compose.ts';
import { rng } from '../core/course/generate.ts';

/** Каждое правило тренируют не меньше трёх разных видов заданий. */
export const MIN_KINDS = 3;

export const KIND_NAME: Record<RuleKind, string> = {
  why: 'почему так? (выбрать правило)',
  example: 'правило → пример',
  quiz: 'вопрос по правилу',
  sort: 'разложить по группам',
  match: 'соединить пары',
  sign: 'знак и его название',
  gap: 'вставить букву или знак',
  spell: 'выбрать правильное написание',
  fix: 'найти и исправить ошибку',
  split: 'перенос слова',
  form: 'выбрать форму',
  type: 'вписать форму',
  table: 'заполнить таблицу',
  derive: 'образовать слово по образцу',
  parse: 'разбор предложения',
  drill: 'упражнение по правилу',
  stress: 'поставить ударение',
  comma: 'расставить запятые',
  scheme: 'предложение по схеме',
  parts: 'разделить слово на части',
  wordbuild: 'собрать слово из частей',
  root: 'лишнее слово по корню',
  syll: 'разделить на слоги',
  pretonic: 'найти гласный перед ударным',
  sound: 'как читается — как пишется',
  digits: 'число и его запись словами',
  replace: 'заменить местоимением',
};

export interface Coverage {
  rule: string;
  kinds: RuleKind[];
}

/** Считаются только виды, из которых задание получается на самом деле. */
export function ruleCoverage(rules: string[], sections: SectionData[], practice: PracticeData): Coverage[] {
  const m = materialOf(sections, practice);
  return rules.map((rule) => {
    const makers = ruleMakers(rule, m);
    return { rule, kinds: ruleKinds(rule, m).filter((k) => makers.get(k)!.some((make) => [1, 2, 3].some((s) => make(rng(s), 'x') !== null))) };
  });
}

export function coverageReport(list: Coverage[], practice: PracticeData): string {
  const byCount = new Map<number, number>();
  for (const c of list) byCount.set(c.kinds.length, (byCount.get(c.kinds.length) ?? 0) + 1);
  const used = RULE_KINDS.map((k) => [k, list.filter((c) => c.kinds.includes(k)).length] as const);
  return [
    '# Матрица покрытия: правила и виды заданий',
    '',
    `Правил: ${list.length}. Меньше ${MIN_KINDS} видов: ${list.filter((c) => c.kinds.length < MIN_KINDS).length}.`,
    '',
    [...byCount.entries()].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n} — ${c}`).join('; ') + ' (видов — правил).',
    '',
    '## Сколько правил тренирует каждый вид',
    '',
    '| Вид задания | Правил |',
    '|---|---|',
    ...used.map(([k, n]) => `| ${KIND_NAME[k]} | ${n} |`),
    '',
    '## По правилам',
    '',
    '| Правило | Название | Видов | Какие |',
    '|---|---|---|---|',
    ...list.map((c) => `| ${c.rule} | ${practice.rules[c.rule]?.t.ru.t.replace(/\|/g, '/') ?? ''} | ${c.kinds.length} | ${c.kinds.map((k) => KIND_NAME[k]).join(', ')} |`),
    '',
  ].join('\n');
}
