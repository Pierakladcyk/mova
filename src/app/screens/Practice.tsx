/**
 * Занятия вне уроков (#/practice/<режим>):
 *   due — карточки, которые пора повторить; mistakes — «Мае памылкі»; weak — «Слабыя месцы»;
 *   rule-<ID> — все виды заданий на одно правило; topic-<тема> — слабые правила темы (из статистики);
 *   forms — «Майстар формаў»;
 *   intense — без ограничений: сроки, ошибки, слабые места и пройденные правила; quick — раунд на время.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { Task } from '../../core/course/generate.ts';
import { rng, shuffle } from '../../core/course/generate.ts';
import { bankOf, cardTasks, formMasterTasks, quickTasks, ruleTasks, type Bank } from '../../core/course/compose.ts';
import { dueCards, type Card } from '../../core/srs/fsrs.ts';
import { mistakeCards, weakRules, type AnswerEvent } from '../../core/srs/session.ts';
import { TOPICS, weakestInTopic, type TopicId } from '../../core/progress/topics.ts';
import { loadPractice, loadReadySections } from '../data/course.ts';
import { courseCards, courseEvents, getLessons, saveSession, type LessonMap, type SessionSummary } from '../state/learning.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Confetti, Stars } from '../ui/Celebrate.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { RuleTitle } from '../ui/RuleView.tsx';
import { go } from '../router.ts';
import { QuickRound } from './QuickRound.tsx';
import { Session } from './Session.tsx';

/** Сколько карточек по сроку берём за одно занятие. */
export const MAX_DUE = 20;
const RULE_TASKS = 10;

interface Data {
  bank: Bank;
  cards: Card[];
  events: AnswerEvent[];
  lessons: LessonMap;
}

const ruleOf = (mode: string) => (mode.startsWith('rule-') ? mode.slice(5) : undefined);
const topicOfMode = (mode: string): TopicId | undefined => TOPICS.find((x) => mode === `topic-${x}`);

/** Правила пройденных уроков. */
function learnedRules(d: Data): string[] {
  return [...new Set(d.bank.sections.flatMap((s) => s.lessons).filter((l) => d.lessons[l.id]).flatMap((l) => l.rules))];
}

function build(mode: string, d: Data, seed: number): Task[] {
  const done = new Set(Object.keys(d.lessons));
  const rule = ruleOf(mode);
  if (rule) return ruleTasks([rule], d.bank, seed, RULE_TASKS);
  const topic = topicOfMode(mode);
  if (topic) return ruleTasks(weakestInTopic(d.events, topic), d.bank, seed);
  switch (mode) {
    case 'weak':
      return ruleTasks(weakRules(d.events).slice(0, 3).map((w) => w.rule), d.bank, seed);
    case 'mistakes':
      return cardTasks(mistakeCards(d.events).slice(0, 15), d.bank, seed);
    case 'forms':
      return formMasterTasks(d.bank, done, seed);
    case 'quick':
      return quickTasks(d.bank, done, seed);
    case 'intense': {
      // сначала то, что пора повторить, потом ошибки, слабые места и случайные пройденные правила
      const r = rng(seed);
      const due = dueCards(d.cards).slice(0, 14).map((c) => c.id);
      const wrong = mistakeCards(d.events).filter((c) => !due.includes(c)).slice(0, 6);
      const weak = weakRules(d.events).slice(0, 2).map((w) => w.rule);
      const rules = [...weak, ...shuffle(learnedRules(d).filter((x) => !weak.includes(x)), r).slice(0, 5 - weak.length)];
      const extra = rules.length ? ruleTasks(rules, d.bank, seed + 1, 20) : [];
      return shuffle([...cardTasks([...due, ...wrong], d.bank, seed), ...extra], r).slice(0, 36);
    }
    default:
      return cardTasks(dueCards(d.cards).slice(0, MAX_DUE).map((c) => c.id), d.bank, seed);
  }
}

const TITLE: Record<string, string> = { due: 'review.due', mistakes: 'review.mistakes', weak: 'review.weak', forms: 'modes.forms', intense: 'modes.intense', quick: 'modes.quick' };

export function Practice({ mode }: { mode: string }) {
  const { lang } = useT();
  const [data, setData] = useState<Data | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  /** Сколько карточек ещё пора повторить после занятия. */
  const [left, setLeft] = useState(0);
  const [run, setRun] = useState(0);
  const rule = ruleOf(mode);
  const topic = topicOfMode(mode);
  const back = () => go(rule ? `rules/${rule}` : topic ? 'profile' : 'review');

  useEffect(() => {
    let alive = true;
    void Promise.all([loadReadySections(), loadPractice(), courseCards(), courseEvents(), getLessons()]).then(([sections, practice, cards, events, lessons]) => {
      if (!alive) return;
      const d = { bank: bankOf(sections, practice), cards, events, lessons };
      setData(d);
      setTasks(build(mode, d, (Date.now() + run) >>> 0));
    });
    return () => {
      alive = false;
    };
  }, [mode, run]);

  const again = () => {
    setSummary(null);
    setTasks(null);
    setRun((r) => r + 1);
  };
  const title: ReactNode = rule ? <RuleTitle id={rule} lang={lang} /> : <T k={topic ? `topic.${topic}` : (TITLE[mode] ?? 'review.due')} />;

  if (!tasks || !data) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }
  if (tasks.length && mode === 'quick') return <QuickRound key={run} tasks={tasks} onExit={back} onAgain={again} />;
  if (!tasks.length || summary) {
    const learned = Object.keys(data.lessons).length > 0;
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood={summary ? 'celebrate' : 'calm'} size={120} />
        {summary ? (
          <>
            <h1>
              <T k={mode === 'due' && left === 0 ? 'review.allDone' : 'review.sessionDone'} />
            </h1>
            <Confetti />
            <Stars accuracy={summary.accuracy} />
            <ResultCards accuracy={summary.accuracy} xp={summary.xp} third={{ n: summary.minutes, label: <TPlural base="min" n={summary.minutes} /> }} />
            {mode === 'due' && left > 0 && (
              <p style={{ margin: 0 }}>
                <T k="review.left" params={{ n: left }} />
              </p>
            )}
          </>
        ) : (
          <p className="muted">
            <T k={mode === 'forms' ? 'modes.needForms' : mode === 'due' || learned ? 'review.empty' : 'modes.needLessons'} />
          </p>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          {summary && mode === 'due' && left > 0 && (
            <button type="button" className="btn btn-primary" onClick={again}>
              <T k="home.continue" />
            </button>
          )}
          {summary && mode !== 'due' && (
            <button type="button" className="btn btn-secondary" onClick={again}>
              <T k="lesson.again" />
            </button>
          )}
          <button type="button" className={summary && mode === 'due' && left > 0 ? 'btn btn-secondary' : 'btn btn-primary'} onClick={back}>
            <T k="common.back" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <Session
      key={run}
      tasks={tasks}
      title={title}
      onExit={back}
      onFinish={(answers, startedAt) => {
        void saveSession({ ctx: `review:${rule ? 'rule' : topic ? 'topic' : mode}`, answers, startedAt }).then(async (s) => {
          setLeft(dueCards(await courseCards()).length);
          setSummary(s);
        });
      }}
    />
  );
}
