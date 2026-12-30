/**
 * Урок по маршруту #/lesson/<id> (например, 1-3; 1-R — итоговое повторение раздела; A-T — контрольная уровня):
 * строит задания генератором, проводит занятие и записывает итоги (FSRS, журнал, профиль).
 */
import { useEffect, useState } from 'react';
import type { CourseWord, PracticeData, SectionData, CourseIndex } from '../../core/course/types.ts';
import type { Task } from '../../core/course/generate.ts';
import { lessonTasks, sectionReviewTasks, levelTestTasks, levelTestId, LEVEL_TEST_PASS } from '../../core/course/compose.ts';
import { loadIndex, loadPractice, loadReadySections, loadSection, reviewLessonId, useData } from '../data/course.ts';
import { getLessons, saveSession, type SessionSummary } from '../state/learning.ts';
import { accuracy } from '../../core/srs/session.ts';
import { T, useT } from '../i18n/i18n.tsx';
import { Be } from '../ui/Rich.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Confetti, Stars } from '../ui/Celebrate.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { go } from '../router.ts';
import { Session } from './Session.tsx';

/** Все уроки раздела по порядку, включая итоговое повторение. */
export function sectionLessonIds(s: SectionData): string[] {
  return [...s.lessons.map((l) => l.id), reviewLessonId(s.n)];
}

/** Все уроки курса по порядку; после разделов уровня — его контрольная (когда все разделы уровня готовы). */
export function courseOrder(index: CourseIndex): string[] {
  const out: string[] = [];
  for (const lv of ['A', 'B', 'C']) {
    const secs = index.sections.filter((s) => s.level === lv);
    for (const s of secs.filter((x) => x.ready)) out.push(...s.lessons.map((l) => l.id), reviewLessonId(s.n));
    if (secs.length && secs.every((x) => x.ready)) out.push(levelTestId(lv));
  }
  return out;
}

/** Следующий урок после данного (в этом или следующем готовом разделе). */
export function nextLessonId(index: CourseIndex, id: string): string | undefined {
  const all = courseOrder(index);
  const i = all.indexOf(id);
  return i >= 0 ? all[i + 1] : undefined;
}

export function Lesson({ id }: { id: string }) {
  return /^[ABC]-T$/.test(id) ? <LevelTest level={id[0]!} /> : <SectionLesson id={id} />;
}

/**
 * Контрольная уровня: задания из всех его разделов. Сдана — при {LEVEL_TEST_PASS} % правильных
 * с первого раза; тогда она отмечается пройденной. Ответы в любом случае идут в повторения.
 */
function LevelTest({ level }: { level: string }) {
  const { data: index } = useData(loadIndex, []);
  const [sections, setSections] = useState<SectionData[] | null>(null);
  const [practice, setPractice] = useState<PracticeData | undefined>(undefined);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [started, setStarted] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; summary: SessionSummary } | null>(null);
  const [run, setRun] = useState(0);
  const id = levelTestId(level);

  useEffect(() => {
    if (!index) return;
    const ns = index.sections.filter((s) => s.level === level && s.ready).map((s) => s.n);
    let alive = true;
    void Promise.all([Promise.all(ns.map((n) => loadSection(n))), loadPractice().catch(() => undefined)]).then(([secs, extra]) => {
      if (!alive) return;
      setPractice(extra);
      setSections(secs);
    });
    return () => {
      alive = false;
    };
  }, [index, level]);
  useEffect(() => {
    if (sections) setTasks(levelTestTasks(sections, (Date.now() ^ (run * 7919)) >>> 0, 3, practice));
  }, [sections, practice, run]);

  if (!sections || !tasks) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }
  const restart = () => {
    setResult(null);
    setTasks(null);
    setStarted(false);
    setRun((r) => r + 1);
  };
  if (result) {
    const nextId = index && result.passed ? nextLessonId(index, id) : undefined;
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        {result.passed && <Confetti />}
        <Busel mood={result.passed ? 'celebrate' : 'sad'} size={130} />
        <h1>
          <T k={result.passed ? 'test.passed' : 'test.failed'} />
        </h1>
        {result.passed && <Stars accuracy={result.summary.accuracy} />}
        <ResultCards accuracy={result.summary.accuracy} xp={result.summary.xp} ok={result.passed} />
        {!result.passed && (
          <p>
            <T k="test.need" params={{ n: LEVEL_TEST_PASS }} />
          </p>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          {nextId && (
            <button type="button" className="btn btn-primary" onClick={() => go(`lesson/${nextId}`)}>
              <T k="lesson.nextLesson" />
            </button>
          )}
          <button type="button" className={result.passed ? 'btn btn-secondary' : 'btn btn-primary'} onClick={restart}>
            <T k="lesson.again" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go('home')}>
            <T k="lesson.home" />
          </button>
        </div>
      </div>
    );
  }
  if (!started) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood="think" size={120} />
        <h1>
          <T k="test.title" params={{ lv: level }} />
        </h1>
        <p>
          <T k="test.intro" params={{ lv: level, n: LEVEL_TEST_PASS }} />
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => setStarted(true)}>
            <T k="common.start" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go('home')}>
            <T k="lesson.home" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <Session
      key={run}
      tasks={tasks}
      title={<T k="test.title" params={{ lv: level }} />}
      lives={false}
      onExit={() => go('home')}
      onFinish={(answers, startedAt) => {
        const passed = accuracy(answers) >= LEVEL_TEST_PASS;
        void saveSession({ ctx: `test:${level}`, answers, startedAt, ...(passed ? { lessonId: id } : {}) }).then((summary) => setResult({ passed, summary }));
      }}
    />
  );
}

function SectionLesson({ id }: { id: string }) {
  const sectionN = Number(id.split('-')[0]) || 1;
  const { data: section, error } = useData(() => loadSection(sectionN), [sectionN]);
  const { data: index } = useData(loadIndex, []);
  const { lang } = useT();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [run, setRun] = useState(0);
  const isReview = id.endsWith('-R');
  const lesson = section?.lessons.find((l) => l.id === id);

  useEffect(() => {
    if (!section) return;
    let alive = true;
    // слова для повторения вперемешку — из всех пройденных уроков, не только этого раздела
    void Promise.all([getLessons(), loadPractice().catch(() => undefined), loadReadySections().catch(() => [section])]).then(([done, practice, sections]) => {
      if (!alive) return;
      const seed = (Date.now() ^ (run * 7919)) >>> 0;
      if (isReview) return setTasks(sectionReviewTasks(section, seed, practice));
      if (!lesson) return setTasks([]);
      const known: CourseWord[] = sections.flatMap((s) => s.words).filter((w) => w.lesson !== lesson.id && done[w.lesson]);
      setTasks(lessonTasks({ section, lesson, known, seed, practice }));
    });
    return () => {
      alive = false;
    };
  }, [section, lesson, isReview, run]);

  if (error || (section && !lesson && !isReview)) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood="think" size={110} />
        <p>
          <T k="lesson.notReady" />
        </p>
        <button type="button" className="btn btn-primary" onClick={() => go('home')}>
          <T k="lesson.home" />
        </button>
      </div>
    );
  }
  if (!section || !tasks) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }

  if (summary) {
    const nextId = index ? nextLessonId(index, id) : undefined;
    const words = lesson ? section.words.filter((w) => w.lesson === lesson.id) : [];
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Confetti />
        <Busel mood="celebrate" size={130} />
        <h1>
          <T k={summary.sectionCompleted ? 'lesson.sectionDone' : 'lesson.done'} />
        </h1>
        <Stars accuracy={summary.accuracy} />
        <ResultCards accuracy={summary.accuracy} xp={summary.xp} third={{ n: summary.newWords, label: <T k="lesson.newWords" /> }} />
        {words.length > 0 && (
          <div className="word-chips">
            {words.map((w) => (
              <span key={w.id} className="chip">
                <Be v={w.be} />
              </span>
            ))}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          {nextId && (
            <button type="button" className="btn btn-primary" onClick={() => go(`lesson/${nextId}`)}>
              <T k="lesson.nextLesson" />
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSummary(null);
              setTasks(null);
              setRun((r) => r + 1);
            }}
          >
            <T k="lesson.again" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go('home')}>
            <T k="lesson.home" />
          </button>
        </div>
      </div>
    );
  }

  const title = isReview ? <T k="lesson.sectionReview" /> : lesson ? lang === 'ru' ? lesson.ru : <Be v={lesson.be} /> : null;
  return (
    <Session
      key={run}
      tasks={tasks}
      title={title}
      onExit={() => go('home')}
      onFinish={(answers, startedAt) => {
        void saveSession({
          ctx: `lesson:${id}`,
          answers,
          startedAt,
          lessonId: id,
          section: section.n,
          sectionLessons: sectionLessonIds(section),
          rulesInLesson: lesson?.rules.length ?? 0,
        }).then(setSummary);
      }}
    />
  );
}
