/** Точность по темам и освоенность правил. Темы объединяют правила учебника по смыслу: «аканне», «склоны», «спражэнне». */
import type { AnswerEvent } from '../srs/session.ts';

/** Тема → правила: «NOUN» — вся группа, «ORTH-02..11» — отрезок. */
const TOPIC_RULES = {
  sounds: 'PHON-04 PHON-06 PHON-12..14 GRAPH-01..03 GRAPH-07..10',
  syllable: 'PHON-01..03 PHON-05 ORTH-36',
  akan: 'PHON-15..17 ORTH-02..11 WF-02',
  soft: 'PHON-09..11 GRAPH-04..06 ORTH-19',
  u: 'PHON-07 PHON-08 PHON-20 PHON-21 ORTH-27',
  consonants: 'PHON-18 PHON-19 PHON-22 PHON-23 ORTH-01 ORTH-15..18 ORTH-20..26',
  loans: 'ORTH-30..34',
  joint: 'ORTH-28 ORTH-29 ORTH-35 PREP-03 PREP-04',
  cases: 'NOUN',
  adj: 'ADJ',
  num: 'NUM',
  pron: 'PRON',
  conj: 'VERB-06..12 VERB-18 VERB-22 ORTH-12..14',
  tense: 'VERB-01..05 VERB-13..17 VERB-19..21 VERB-23',
  small: 'POS ADV PREP-01 PREP-02 PREP-05 CONJ INTJ',
  parts: 'WF-01 WF-03..09',
  sentence: 'SYNT PUNCT',
} as const;
export type TopicId = keyof typeof TOPIC_RULES;
export const TOPICS = Object.keys(TOPIC_RULES) as TopicId[];

const inRange = (rule: string, spec: string): boolean => {
  const [g, no] = rule.split('-') as [string, string];
  const [sg, range] = spec.split('-') as [string, string | undefined];
  if (g !== sg) return false;
  if (!range) return true;
  const [from, to] = range.split('..') as [string, string | undefined];
  return Number(no) >= Number(from) && Number(no) <= Number(to ?? from);
};
const known = new Map<string, TopicId | null>();
export function topicOf(rule: string): TopicId | null {
  let t = known.get(rule);
  if (t === undefined) {
    t = TOPICS.find((id) => TOPIC_RULES[id].split(' ').some((s) => inRange(rule, s))) ?? null;
    known.set(rule, t);
  }
  return t;
}

const score = (list: AnswerEvent[]) => list.reduce((s, e) => s + (e.verdict === 'correct' ? 1 : e.verdict === 'typo' ? 0.5 : 0), 0) / list.length;

export interface TopicStat {
  id: TopicId;
  n: number;
  /** Точность, % — по последним ответам. */
  acc: number;
}
/** Точность темы — по последним 60 ответам: старые ошибки не должны портить картину вечно. */
export function topicStats(events: AnswerEvent[], min = 5, last = 60): TopicStat[] {
  const by = new Map<TopicId, AnswerEvent[]>();
  for (const e of [...events].sort((a, b) => b.ts - a.ts)) {
    const t = e.rule && !e.retry ? topicOf(e.rule) : null;
    if (!t) continue;
    const list = by.get(t) ?? by.set(t, []).get(t)!;
    if (list.length < last) list.push(e);
  }
  return TOPICS.filter((id) => (by.get(id)?.length ?? 0) >= min).map((id) => ({ id, n: by.get(id)!.length, acc: Math.round(score(by.get(id)!) * 100) }));
}

/** Правила темы для тренировки: те, на которые ученик уже отвечал, — сначала те, где точность ниже. */
export function weakestInTopic(events: AnswerEvent[], id: TopicId, n = 5): string[] {
  const by = new Map<string, AnswerEvent[]>();
  for (const e of [...events].sort((a, b) => b.ts - a.ts)) {
    if (!e.rule || e.retry || topicOf(e.rule) !== id) continue;
    const list = by.get(e.rule) ?? by.set(e.rule, []).get(e.rule)!;
    if (list.length < 10) list.push(e);
  }
  return [...by].sort(([a, x], [b, y]) => score(x) - score(y) || a.localeCompare(b)).slice(0, n).map(([r]) => r);
}

/** Правило освоено, если на него было не меньше пяти ответов и из последних десяти верны хотя бы 80 %. */
export function ruleProgress(events: AnswerEvent[]): { known: string[]; learning: string[] } {
  const by = new Map<string, AnswerEvent[]>();
  for (const e of [...events].sort((a, b) => b.ts - a.ts)) {
    if (!e.rule || e.retry) continue;
    const list = by.get(e.rule) ?? by.set(e.rule, []).get(e.rule)!;
    if (list.length < 10) list.push(e);
  }
  const ok = (list: AnswerEvent[]) => list.length >= 5 && score(list) >= 0.8;
  return { known: [...by].filter(([, l]) => ok(l)).map(([r]) => r), learning: [...by].filter(([, l]) => !ok(l)).map(([r]) => r) };
}
