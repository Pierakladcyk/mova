/**
 * «Ужо ведаю гэты раздзел» (#/skip/9): проверка по всему разделу. Сдана (SKIP_PASS %) — раздел засчитан
 * без уроков; не сдана — ничего не меняется, раздел проходят обычным порядком.
 */
import { useEffect, useState } from 'react';
import type { Answer } from '../../core/srs/session.ts';
import type { Task } from '../../core/course/generate.ts';
import { canStillPass, sectionSkipTasks, testPercent, SKIP_PASS } from '../../core/course/placement.ts';
import { loadIndex, loadSection, reviewLessonId, useData } from '../data/course.ts';
import { creditSections, saveSession, type SessionSummary } from '../state/learning.ts';
import { T, useT } from '../i18n/i18n.tsx';
import { BeText } from '../ui/Word.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Confetti } from '../ui/Celebrate.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { go } from '../router.ts';
import { sectionLessonIds } from './Lesson.tsx';
import { StartFrom } from './Placement.tsx';
import { Session } from './Session.tsx';

export function SkipSection({ n }: { n: number }) {
  const { lang } = useT();
  const { data: section, error } = useData(() => loadSection(n), [n]);
  const { data: index } = useData(loadIndex, []);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [started, setStarted] = useState(false);
  const [outcome, setOutcome] = useState<{ percent: number; passed: boolean; summary: SessionSummary } | null>(null);
  useEffect(() => {
    if (section) setTasks(sectionSkipTasks(section, Date.now() >>> 0));
  }, [section]);

  if (error) {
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
  if (!section || !index || !tasks) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }
  const entry = index.sections.find((s) => s.n === n);

  const finish = async (answers: Answer[], startedAt: number) => {
    const percent = testPercent(answers, tasks.length);
    const passed = percent >= SKIP_PASS;
    if (passed) await creditSections([{ n, lessonIds: sectionLessonIds(section) }]);
    const summary = await saveSession({ ctx: `skip:${n}`, answers, startedAt, ...(passed ? { lessonId: reviewLessonId(n) } : { knownOnly: true }) });
    setOutcome({ percent, passed, summary });
  };

  if (outcome) {
    const { percent, passed, summary } = outcome;
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        {passed && <Confetti />}
        <Busel mood={passed ? 'celebrate' : 'happy'} size={130} />
        <h1>
          <T k={passed ? 'skip.passed' : 'skip.failed'} />
        </h1>
        <ResultCards accuracy={percent} xp={summary.xp} ok={passed} />
        {!passed && (
          <p>
            <T k="skip.failedText" params={{ n: SKIP_PASS }} />
          </p>
        )}
        <StartFrom sections={index.sections} />
      </div>
    );
  }
  if (!started) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood="think" size={120} />
        <h1>
          <T k="skip.title" params={{ n }} />
        </h1>
        {entry && <p style={{ margin: 0, fontWeight: 700 }}>{lang === 'ru' ? entry.ru : <BeText text={entry.be} />}</p>}
        <p>
          <T k="skip.intro" params={{ n: SKIP_PASS }} />
        </p>
        <p className="muted">
          <T k="placement.introHint" />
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
      tasks={tasks}
      title={<T k="skip.title" params={{ n }} />}
      retry={false}
      lives={false}
      stopWhen={(answers) => !canStillPass(answers, tasks.length)}
      onExit={() => go('home')}
      onFinish={(answers, startedAt) => void finish(answers, startedAt)}
    />
  );
}
