/**
 * «Тэст на ўзровень» (#/placement): при первом запуске и из настроек. Уровни идут по очереди, пока сдаются
 * (src/core/course/placement.ts). Сданный засчитывается сразу: если закрыть тест на середине, он не пропадёт.
 * Ответы сданного уровня уходят в повторения, несданного — только для уже знакомых слов.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { CourseIndexEntry, SectionData } from '../../core/course/types.ts';
import type { Answer } from '../../core/srs/session.ts';
import type { Task } from '../../core/course/generate.ts';
import { levelTestId } from '../../core/course/compose.ts';
import { canStillPass, placementLevels, placementTasks, testPercent, SKIP_PASS, type Level } from '../../core/course/placement.ts';
import { currentLesson, loadIndex, loadSection, useData } from '../data/course.ts';
import { creditSections, getLessons, saveSession, type SessionSummary } from '../state/learning.ts';
import { getProfile } from '../state/profile.ts';
import { T, useT } from '../i18n/i18n.tsx';
import { BeText } from '../ui/Word.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Confetti } from '../ui/Celebrate.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { go } from '../router.ts';
import { sectionLessonIds } from './Lesson.tsx';
import { Session } from './Session.tsx';

interface Outcome {
  level: Level;
  percent: number;
  passed: boolean;
  summary: SessionSummary;
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
      {children}
    </div>
  );
}

/** Откуда продолжать курс после теста: номер раздела, его название и урок. */
export function StartFrom({ sections }: { sections: CourseIndexEntry[] }) {
  const { lang } = useT();
  const [next, setNext] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void Promise.all([getLessons(), getProfile()]).then(([lessons, profile]) => {
      if (alive) setNext(currentLesson(sections, lessons, profile.completedSections) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [sections]);
  if (next === undefined) return null;
  const n = next ? Number(next.split('-')[0]) : NaN;
  const section = sections.find((s) => s.n === n);
  return (
    <>
      {section && (
        <p>
          <T k="placement.startAt" params={{ n }} /> <b>{lang === 'ru' ? section.ru : <BeText text={section.be} />}</b>
        </p>
      )}
      <div className="row" style={{ justifyContent: 'center' }}>
        {next && (
          <button type="button" className="btn btn-primary" onClick={() => go(`lesson/${next}`)}>
            <T k="common.start" />
          </button>
        )}
        <button type="button" className={next ? 'btn btn-ghost' : 'btn btn-primary'} onClick={() => go('home')}>
          <T k="lesson.home" />
        </button>
      </div>
    </>
  );
}

export function Placement() {
  const { data: index } = useData(loadIndex, []);
  // уровни, которые ещё не сданы; null — данные загружаются
  const [levels, setLevels] = useState<Level[] | null>(null);
  const [run, setRun] = useState<{ level: Level; sections: SectionData[]; tasks: Task[] } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!index) return;
    let alive = true;
    void getLessons().then((done) => {
      if (alive) setLevels(placementLevels(index.sections).filter((lv) => !done[levelTestId(lv)]));
    });
    return () => {
      alive = false;
    };
  }, [index]);

  if (!index || !levels) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }

  const start = (level: Level) => {
    const ns = index.sections.filter((s) => s.level === level).map((s) => s.n);
    void Promise.all(ns.map((n) => loadSection(n))).then((sections) => {
      setOutcome(null);
      setRun({ level, sections, tasks: placementTasks(sections, Date.now() >>> 0) });
      window.scrollTo(0, 0);
    });
  };

  const finish = async (answers: Answer[], startedAt: number) => {
    if (!run) return;
    const { level, sections, tasks } = run;
    const percent = testPercent(answers, tasks.length);
    const passed = percent >= SKIP_PASS;
    if (passed) await creditSections(sections.map((s) => ({ n: s.n, lessonIds: sectionLessonIds(s) })));
    const summary = await saveSession({ ctx: `placement:${level}`, answers, startedAt, ...(passed ? { lessonId: levelTestId(level) } : { knownOnly: true }) });
    setOutcome({ level, percent, passed, summary });
    setRun(null);
    if (!passed || level === levels.at(-1)) setFinished(true);
  };

  if (run) {
    return (
      <Session
        key={run.level}
        tasks={run.tasks}
        title={<T k="placement.level" params={{ lv: run.level }} />}
        retry={false}
        lives={false}
        stopWhen={(answers) => !canStillPass(answers, run.tasks.length)}
        onExit={() => go('home')}
        onFinish={(answers, startedAt) => void finish(answers, startedAt)}
      />
    );
  }

  if (outcome) {
    const { level, percent, passed, summary } = outcome;
    const secs = index.sections.filter((s) => s.level === level);
    const next = levels[levels.indexOf(level) + 1];
    const all = passed && !next;
    return (
      <Page>
        {passed && <Confetti />}
        <Busel mood={passed ? 'celebrate' : 'happy'} size={130} />
        <h1>
          <T k={all ? 'placement.allDone' : passed ? 'placement.passed' : 'placement.failed'} params={{ lv: level }} />
        </h1>
        <ResultCards accuracy={percent} xp={summary.xp} ok={passed} />
        <p>
          {all ? (
            <T k="placement.allDoneText" />
          ) : passed ? (
            <T k="placement.credited" params={{ from: secs[0]!.n, to: secs.at(-1)!.n }} />
          ) : (
            <T k="placement.failedText" params={{ n: SKIP_PASS }} />
          )}
        </p>
        {passed && next && !finished ? (
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => start(next)}>
              <T k="placement.nextLevel" params={{ lv: next }} />
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setFinished(true)}>
              <T k="placement.stop" />
            </button>
          </div>
        ) : (
          <StartFrom sections={index.sections} />
        )}
      </Page>
    );
  }

  const first = levels[0];
  return (
    <Page>
      <Busel mood="think" size={120} />
      <h1>
        <T k="placement.title" />
      </h1>
      {first ? (
        <>
          <p>
            <T k="placement.intro" params={{ n: SKIP_PASS }} />
          </p>
          <p className="muted">
            <T k="placement.introHint" />
          </p>
        </>
      ) : (
        <p>
          <T k="placement.nothing" />
        </p>
      )}
      <div className="row" style={{ justifyContent: 'center' }}>
        {first && (
          <button type="button" className="btn btn-primary" onClick={() => start(first)}>
            <T k="common.start" />
          </button>
        )}
        <button type="button" className={first ? 'btn btn-ghost' : 'btn btn-primary'} onClick={() => go('home')}>
          <T k="lesson.home" />
        </button>
      </div>
    </Page>
  );
}
