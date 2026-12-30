/**
 * «Хуткі раўнд»: минута на вопросы с выбором. Ответ засчитывается сразу по нажатию, верный — дальше без паузы.
 * В интервальные повторения ответы на время не идут: промах от спешки — не забытое слово.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Task } from '../../core/course/generate.ts';
import type { Answer } from '../../core/srs/session.ts';
import { kvGet, kvSet } from '../state/db.ts';
import { saveSession, type SessionSummary } from '../state/learning.ts';
import { T, TPlural, TPrompt, translate, useT } from '../i18n/i18n.tsx';
import { Be } from '../ui/Rich.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Icon } from '../ui/Icons.tsx';
import { Confetti, CountUp } from '../ui/Celebrate.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { focusTask } from '../ui/focus.ts';
import { useSettings } from '../state/settings.tsx';
import { playSound } from '../ui/sound.ts';
import { Ru, optionNode, useDigits, type Lang } from './tasks/common.tsx';

export const ROUND_SECONDS = 60;
const NEXT_OK = 280;
const NEXT_BAD = 1300;
const BEST_KEY = 'quickBest';

type QuickTask = Extract<Task, { kind: 'choice' | 'gap' | 'drill' }>;
const isQuick = (t: Task): t is QuickTask => t.kind === 'choice' || t.kind === 'gap' || t.kind === 'drill';

function Question({ task, lang, shown }: { task: QuickTask; lang: Lang; shown: ReactNode }) {
  if (task.kind === 'choice')
    return (
      <>
        <TPrompt k={task.mode === 'be-ru' ? 'task.meaning' : 'task.say'} lang={lang} />
        <div className="task-word">{task.mode === 'be-ru' ? <Be v={task.word.be} className="learn-word" {...(task.word.homograph ? { stress: true } : {})} /> : <Ru>{task.word.ru[0]}</Ru>}</div>
      </>
    );
  if (task.kind === 'gap')
    return (
      <>
        <TPrompt k="task.gap" lang={lang} />
        <div className="task-word">
          <Be v={task.gap.text} className="learn-word" gap={{ at: task.gap.at, content: shown }} />
        </div>
      </>
    );
  return (
    <>
      <TPrompt k={task.prompt} lang={lang} />
      {task.target && (
        <div className="task-word">
          <Be v={task.target} className="learn-word" {...(task.forceStress && !task.gap ? { stress: true } : {})} {...(task.gap ? { gap: { at: task.gap, content: shown } } : {})} />
        </div>
      )}
      {task.hint && (
        <div className="hint-word muted">
          (<Be v={task.hint} />)
        </div>
      )}
      {task.ru && (
        <div className="tr">
          <Ru>{task.ru}</Ru>
        </div>
      )}
    </>
  );
}

export function QuickRound({ tasks, onExit, onAgain }: { tasks: Task[]; onExit: () => void; onAgain: () => void }) {
  const { mode, t: tr } = useT();
  const { settings } = useSettings();
  const lang: Lang = mode === 'ru' ? 'ru' : 'be';
  const list = tasks.filter(isQuick);
  const [started, setStarted] = useState(false);
  const [left, setLeft] = useState(ROUND_SECONDS);
  const [pos, setPos] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [result, setResult] = useState<{ summary: SessionSummary; record: boolean } | null>(null);
  const answers = useRef<Answer[]>([]);
  const startedAt = useRef(0);
  const finished = useRef(false);
  const cur = list[pos];

  useEffect(() => {
    void kvGet<number>(BEST_KEY).then((b) => setBest(b ?? 0));
  }, []);
  useEffect(() => {
    if (!started) return;
    startedAt.current = Date.now();
    const t = setInterval(() => setLeft(Math.max(0, ROUND_SECONDS - Math.floor((Date.now() - startedAt.current) / 1000))), 200);
    return () => clearInterval(t);
  }, [started]);

  // время вышло или вопросы кончились — итоги (один раз)
  useEffect(() => {
    if (!started || finished.current || (left > 0 && cur)) return;
    finished.current = true;
    if (settings.sound) playSound('done');
    const record = score > (best ?? 0);
    void (async () => {
      if (record) await kvSet(BEST_KEY, score);
      const summary = await saveSession({ ctx: 'review:quick', answers: answers.current, startedAt: startedAt.current, quick: score });
      setResult({ summary, record });
    })();
  }, [started, left, cur, score, best, settings.sound]);

  const choose = (i: number) => {
    if (!cur || sel !== null || left <= 0) return;
    const ok = i === cur.answer;
    setSel(i);
    if (ok) setScore((s) => s + 1);
    // без карточки: ответ на время не меняет срок повторения
    answers.current.push({ task: cur.id, kind: cur.kind, verdict: ok ? 'correct' : 'wrong', retry: false, ...('rule' in cur && cur.rule ? { rule: cur.rule } : {}) });
    if (settings.sound) playSound(ok ? 'ok' : 'bad');
    setTimeout(
      () => {
        setSel(null);
        setPos((p) => p + 1);
      },
      ok ? NEXT_OK : NEXT_BAD,
    );
  };
  const options: ReactNode[] = !cur ? [] : cur.kind === 'gap' ? cur.options.map((o) => <span lang="be" className="opt-letter">{o === '' ? '—' : o}</span>) : cur.options.map((o) => optionNode(o, lang));
  useDigits(options.length, !started || sel !== null || !cur, choose);

  if (result) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        {result.record && <Confetti />}
        <Busel mood={result.record ? 'celebrate' : 'happy'} size={130} />
        <h1>{result.record ? <T k="quick.newBest" /> : <T k="modes.quick" />}</h1>
        <div className="quick-score">
          <CountUp to={score} />
        </div>
        <p>
          <T k="quick.right" />
          {!result.record && best !== null && best > 0 && (
            <>
              {' '}
              <span className="muted">
                <T k="quick.best" params={{ n: best }} />
              </span>
            </>
          )}
        </p>
        <ResultCards accuracy={result.summary.accuracy} xp={result.summary.xp} third={{ n: answers.current.length, label: <TPlural base="quick.answers" n={answers.current.length} /> }} />
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={onAgain}>
            <T k="lesson.again" />
          </button>
          <button type="button" className="btn btn-secondary" onClick={onExit}>
            <T k="common.back" />
          </button>
        </div>
      </div>
    );
  }
  if (!started) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood="happy" size={120} />
        <h1>
          <T k="modes.quick" />
        </h1>
        <p>
          <T k="quick.intro" />
        </p>
        {best !== null && best > 0 && (
          <span className="chip">
            <T k="quick.best" params={{ n: best }} />
          </span>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => setStarted(true)}>
            <T k="common.start" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={onExit}>
            <T k="common.back" />
          </button>
        </div>
      </div>
    );
  }
  const right = cur && (cur.kind === 'gap' ? cur.options[cur.answer]! || '—' : null);
  const formText = cur?.kind === 'drill' && cur.gap ? cur.options[cur.answer]!.text : null;
  return (
    <div className="lesson">
      <div className="lesson-top">
        <button type="button" className="btn btn-ghost icon-btn" aria-label={tr('common.close')} onClick={onExit}>
          <span style={{ width: 24, height: 24, display: 'inline-flex' }}>
            <Icon.close />
          </span>
        </button>
        <div className={`progress quick-time${left <= 10 ? ' low' : ''}`} role="timer" aria-label={translate(lang, 'quick.left', { n: left })}>
          <div style={{ width: `${(left / ROUND_SECONDS) * 100}%` }} />
        </div>
        <b className="quick-clock" aria-hidden="true">
          {left}
        </b>
        <span className="chip quick-points" aria-live="polite">
          <span style={{ width: 16, height: 16, display: 'inline-flex' }}>
            <Icon.check />
          </span>
          {score}
        </span>
      </div>
      <h1 className="visually-hidden">
        <T k="modes.quick" />
      </h1>
      {cur && (
        <div key={pos} ref={focusTask} role="group" tabIndex={-1} className="task-anim">
          <div className="card task">
            <Question task={cur} lang={lang} shown={sel === null ? '?' : (right ?? formText)} />
            <div className={cur.kind === 'choice' ? 'options' : 'options options-wide'}>
              {options.map((node, i) => (
                <button key={i} type="button" className={`opt${sel === null ? '' : i === cur.answer ? ' ok' : i === sel ? ' bad' : ''}`} disabled={sel !== null} onClick={() => choose(i)}>
                  <span className="opt-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="opt-t">{node}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
