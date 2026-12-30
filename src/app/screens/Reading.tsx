/**
 * Чтение: #/read — все тексты, #/read/<раздел> — один текст (прочитать, ответить на вопросы, найти ошибки).
 * Текст открывается, когда пройден его раздел: почти все его слова уже знакомы, остальные объясняет подсказка.
 * Читать не обязательно: следующий раздел открывается и без этого.
 */
import { useEffect, useState } from 'react';
import type { CourseIndexEntry } from '../../core/course/types.ts';
import type { Task } from '../../core/course/generate.ts';
import { readingTasks } from '../../core/course/reading.ts';
import { loadIndex, loadTexts, useData } from '../data/course.ts';
import { saveSession, useLearning, type SessionSummary } from '../state/learning.ts';
import { useProfile, type Profile } from '../state/profile.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { Be } from '../ui/Rich.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Confetti, Stars } from '../ui/Celebrate.tsx';
import { Icon } from '../ui/Icons.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { go } from '../router.ts';
import { Session } from './Session.tsx';

/** Открыт ли текст раздела. */
export const textOpen = (s: CourseIndexEntry, profile: Profile): boolean => !!s.text && profile.completedSections.includes(s.n);

export function ReadingList() {
  const { lang } = useT();
  const { data: index } = useData(loadIndex, []);
  const { data: learning } = useLearning();
  const profile = useProfile();
  const texts = learning?.texts ?? {};
  return (
    <div className="stack">
      <h1>
        <T k="read.title" />
      </h1>
      <p className="muted" style={{ margin: 0 }}>
        <T k="read.about" />
      </p>
      <div className="rd-list">
        {(index?.sections ?? []).map((s) => {
          if (!s.text) return null;
          const done = texts[s.text.id];
          const open = textOpen(s, profile);
          const inner = (
            <>
              <span className="section-n">{s.n}</span>
              <span className="rd-name">
                <b>
                  <Be v={s.text.title.be} />
                </b>
                <small className="muted">{open ? lang === 'ru' && <span lang="ru">{s.text.title.ru.t}</span> : <T k="read.locked" params={{ n: s.n }} />}</small>
              </span>
              {done ? (
                <span className="chip chip-ok">
                  <span style={{ width: 14, height: 14, display: 'inline-flex' }}>
                    <Icon.check />
                  </span>
                  {done.best}%
                </span>
              ) : (
                !open && <Icon.lock />
              )}
            </>
          );
          return open ? (
            <a key={s.n} className="card rd-item" href={`#/read/${s.n}`}>
              {inner}
            </a>
          ) : (
            <div key={s.n} className="card rd-item locked" aria-disabled="true">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Reading({ section }: { section: number }) {
  const { data, error } = useData(loadTexts, []);
  const text = data?.texts.find((t) => t.section === section);
  const [run, setRun] = useState(0);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  useEffect(() => {
    if (text) setTasks(readingTasks(text, (Date.now() + run) >>> 0));
  }, [text, run]);

  if (error || (data && !text)) {
    return (
      <div className="lesson empty">
        <T k="lesson.notReady" />
      </div>
    );
  }
  if (!text || !tasks) {
    return (
      <div className="lesson empty">
        <T k="lesson.wait" />
      </div>
    );
  }
  if (summary) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Confetti />
        <Busel mood="celebrate" size={120} />
        <h1>
          <T k="read.done" />
        </h1>
        <Stars accuracy={summary.accuracy} />
        <ResultCards accuracy={summary.accuracy} xp={summary.xp} third={{ n: summary.minutes, label: <TPlural base="min" n={summary.minutes} /> }} />
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => go('home')}>
            <T k="lesson.home" />
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => go('read')}>
            <T k="read.other" />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSummary(null);
              setRun((r) => r + 1);
            }}
          >
            <T k="lesson.again" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <Session
      key={run}
      tasks={tasks}
      title={<T k="read.title" />}
      onExit={() => go('home')}
      onFinish={(answers, startedAt) => {
        void saveSession({ ctx: `read:${text.id}`, answers, startedAt, textId: text.id }).then(setSummary);
      }}
    />
  );
}
