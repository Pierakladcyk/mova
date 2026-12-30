/**
 * Проведение занятия (урок, повторение): задания по очереди, проверка, разбор ошибки со ссылкой
 * на правило учебника, повтор ошибочных заданий в конце, жизни (если включены), звук и вибрация.
 * Сам ничего не сохраняет — итоги отдаёт через onFinish. Экраны заданий — в папке tasks.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isGraded, type Task } from '../../core/course/generate.ts';
import type { Answer } from '../../core/srs/session.ts';
import { T, TWith, useT } from '../i18n/i18n.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Icon } from '../ui/Icons.tsx';
import { Modal, ReportButton } from '../ui/components.tsx';
import { RuleTitle, RuleView, useRuleName } from '../ui/RuleView.tsx';
import { useSettings } from '../state/settings.tsx';
import { playSound, vibrate } from '../ui/sound.ts';
import { focusTask, isNext, takeFocus } from '../ui/focus.ts';
import { expectedNode, type Lang, type Result } from './tasks/common.tsx';
import { BuildView, ChoiceView, DrillView, GapView, InputView, IntroView, PairsView, StressView } from './tasks/basic.tsx';
import { ReadView } from './tasks/read.tsx';
import { FixView, MatchView, OrderView, SortView, TableView, TapsView, TypeView } from './tasks/practice.tsx';

const LIVES = 5;
/** Сколько видно «Верно», если следующее задание открывается само (столько же идёт полоска на кнопке, tasks.css). */
const AUTO_MS = 1300;

function TaskView(p: { task: Task; lang: Lang; locked: boolean; onAnswer: (r: Result) => void; onNext: () => void }) {
  const t = p.task;
  switch (t.kind) {
    case 'intro':
      return <IntroView task={t} lang={p.lang} onNext={p.onNext} />;
    case 'read':
      return <ReadView task={t} lang={p.lang} onNext={p.onNext} />;
    case 'choice':
      return <ChoiceView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'input':
      return <InputView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'pairs':
      return <PairsView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'build':
      return <BuildView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'gap':
      return <GapView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'stress':
      return <StressView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'drill':
      return <DrillView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'taps':
      return <TapsView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'order':
      return <OrderView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'sort':
      return <SortView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'match':
      return <MatchView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'table':
      return <TableView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'type':
      return <TypeView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
    case 'fix':
      return <FixView task={t} lang={p.lang} locked={p.locked} onAnswer={p.onAnswer} />;
  }
}

// ---------- занятие ----------
interface SessionProps {
  tasks: Task[];
  onFinish: (answers: Answer[], startedAt: number) => void;
  onExit: () => void;
  title?: ReactNode;
  /** Повторить ошибочные задания в конце занятия. В тестах, где уроки засчитываются без прохождения, — нет. */
  retry?: boolean;
  /** Жизни (если включены в настройках). В контрольных и тестах их нет: там свой порог — процент ответов. */
  lives?: boolean;
  /** Закончить раньше срока: по ответам уже всё ясно (в тесте на уровень — сдать уже нельзя). */
  stopWhen?: (answers: Answer[]) => boolean;
}

export function Session({ tasks, onFinish, onExit, title, retry = true, lives = true, stopWhen }: SessionProps) {
  const { mode, t: tr } = useT();
  const { settings } = useSettings();
  const withLives = lives && settings.lives;
  const [lang, setLang] = useState<Lang>(mode === 'ru' ? 'ru' : 'be');
  const [queue, setQueue] = useState(() => tasks.map((task) => ({ task, retry: false })));
  const [pos, setPos] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [hearts, setHearts] = useState(LIVES);
  const [failed, setFailed] = useState(false);
  const [rule, setRule] = useState<string | null>(null);
  const ruleName = useRuleName(rule, lang);
  const [combo, setCombo] = useState(0);
  const started = useRef(Date.now());
  const cur = queue[pos];

  const restart = () => {
    setQueue(tasks.map((task) => ({ task, retry: false })));
    setPos(0);
    setResult(null);
    setAnswers([]);
    setHearts(LIVES);
    setFailed(false);
    setCombo(0);
    started.current = Date.now();
  };

  const onAnswer = (r: Result) => {
    if (!cur || result) return;
    const t = cur.task;
    const ruleId = r.rule ?? t.rule;
    setResult(r);
    setCombo((c) => (r.verdict === 'correct' ? c + 1 : 0));
    setAnswers((a) => [...a, { task: t.id, kind: t.kind, verdict: r.verdict, retry: cur.retry, ...(t.card ? { card: t.card } : {}), ...(ruleId ? { rule: ruleId } : {}) }]);
    if (r.verdict === 'wrong') {
      if (settings.sound && !r.gaveUp) playSound('bad');
      if (settings.vibration && !r.gaveUp) vibrate();
      if (retry && !cur.retry) setQueue((q) => [...q, { task: t, retry: true }]);
      if (withLives) setHearts((h) => h - 1);
    } else if (settings.sound) playSound(r.verdict === 'correct' && combo + 1 >= 3 ? 'combo' : 'ok');
  };

  const next = () => {
    if (withLives && hearts <= 0) {
      setFailed(true);
      return;
    }
    setResult(null);
    if (pos + 1 >= queue.length || stopWhen?.(answers)) {
      if (settings.sound) playSound('done');
      onFinish(answers, started.current);
      return;
    }
    setPos(pos + 1);
  };

  const live = useRef({ result, next });
  live.current = { result, next };

  // «Далей» само: только если читать нечего — ответ верный и без замечаний
  const auto = settings.autoNext && result?.verdict === 'correct' && !result.note;
  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(() => live.current.next(), AUTO_MS);
    return () => clearTimeout(timer);
  }, [auto, pos]);

  // Enter после проверки — «Далей». Enter, которым только что проверили ответ, уже помечен
  // (preventDefault в кнопке «Праверыць»), поэтому дальше он не листает.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const s = live.current;
      if (s.result && isNext(e)) s.next();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const graded = queue.filter((q) => isGraded(q.task)).length;
  const doneN = queue.slice(0, pos).filter((q) => isGraded(q.task)).length + (result ? 1 : 0);
  const pct = graded ? Math.round((doneN / graded) * 100) : 0;

  if (failed) {
    return (
      <div className="lesson stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Busel mood="sad" size={120} />
        <h1>
          <T k="lesson.livesOut" />
        </h1>
        <p>
          <T k="lesson.livesText" />
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={restart}>
            <T k="lesson.again" />
          </button>
          <button type="button" className="btn btn-secondary" onClick={onExit}>
            <T k="lesson.home" />
          </button>
        </div>
      </div>
    );
  }
  if (!cur) return null;
  const ruleId = result?.rule ?? cur.task.rule;
  const taskLang = `${tr('lesson.taskLang')}: ${tr(`settings.uiLang.${lang}`)}`;
  return (
    <div className={`lesson${result ? ' has-sheet' : ''}`}>
      <div className="lesson-top">
        <button type="button" className="btn btn-ghost icon-btn" aria-label={tr('common.close')} onClick={onExit}>
          <span style={{ width: 24, height: 24, display: 'inline-flex' }}>
            <Icon.close />
          </span>
        </button>
        <div className="progress" role="progressbar" aria-label={tr('lesson.progress', { i: Math.min(pos + 1, queue.length), n: queue.length })} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        {withLives && (
          <span key={hearts} className={`hearts${hearts < LIVES ? ' lost' : ''}`} role="img" aria-label={tr('lesson.lives', { n: hearts })}>
            <span style={{ width: 22, height: 22, display: 'inline-flex' }}>
              <Icon.heart />
            </span>
            <b>{hearts}</b>
          </span>
        )}
        <button type="button" className="lang-toggle" aria-label={taskLang} title={taskLang} onClick={() => setLang((l) => (l === 'be' ? 'ru' : 'be'))}>
          {(['be', 'ru'] as const).map((l) => (
            <span key={l} className={l === lang ? 'on' : undefined}>
              {l.toUpperCase()}
            </span>
          ))}
        </button>
      </div>
      {title && <h1 className="session-title muted">{title}</h1>}
      {cur.retry && (
        <span className="chip chip-retry">
          <T k="lesson.retry" lang={lang} />
        </span>
      )}
      <div className="combo-row" aria-live="polite">
        {combo >= 3 && (
          <span key={combo} className="combo">
            <span style={{ width: 16, height: 16, display: 'inline-flex' }}>
              <Icon.fire />
            </span>
            <T k="lesson.combo" lang={lang} params={{ n: combo }} />
          </span>
        )}
      </div>
      <div key={pos} ref={focusTask} role="group" tabIndex={-1} className={`task-anim${result?.verdict === 'wrong' && !result.gaveUp ? ' shake' : ''}`} {...(result ? { 'data-done': '' } : {})}>
        <TaskView task={cur.task} lang={lang} locked={!!result} onAnswer={onAnswer} onNext={next} />
        {!result && isGraded(cur.task) && cur.task.kind !== 'pairs' && cur.task.kind !== 'match' && (
          <button type="button" className="btn btn-ghost btn-block dont-know" onClick={() => onAnswer({ verdict: 'wrong', gaveUp: true, msg: 'lesson.dontKnowMsg', expected: expectedNode(cur.task, lang) })}>
            <T k="lesson.dontKnow" lang={lang} />
          </button>
        )}
      </div>

      {result && (
        <div className={`sheet ${result.verdict === 'wrong' ? 'bad' : 'ok'}`} role="dialog" aria-labelledby="sheet-title" aria-describedby="sheet-text">
          <div className="sheet-in">
            <div className="sheet-head">
              <span className="sheet-icon">{result.verdict === 'wrong' ? <Icon.close /> : <Icon.check />}</span>
              <div id="sheet-text" style={{ minWidth: 0 }}>
                <h3 id="sheet-title">
                  <T k={result.msg ?? (result.verdict === 'correct' ? 'lesson.correct' : result.verdict === 'typo' ? 'lesson.typo' : 'lesson.wrong')} lang={lang} />
                </h3>
                {result.verdict !== 'correct' && result.expected && (
                  <div>
                    <T k="lesson.answer" lang={lang} params={{ a: '' }} /> {result.expected}
                  </div>
                )}
                {result.note && <div className="sheet-note">{result.note}</div>}
              </div>
            </div>
            <div className="row">
              {result.verdict !== 'correct' && ruleId && (
                <button type="button" className="btn btn-ghost btn-small rule-link" onClick={() => setRule(ruleId)}>
                  <Icon.rules />
                  <TWith k="lesson.rule" lang={lang} parts={{ name: <RuleTitle id={ruleId} lang={lang} /> }} />
                </button>
              )}
              <ReportButton screen="lesson" item={cur.task.id} />
            </div>
            <button ref={takeFocus} type="button" className={`btn btn-block ${result.verdict === 'wrong' ? 'btn-bad' : 'btn-ok'}${auto ? ' auto' : ''}`} onClick={next}>
              <T k="common.next" />
            </button>
          </div>
        </div>
      )}
      <Modal open={!!rule} onClose={() => setRule(null)} label={ruleName}>
        {rule && <RuleView id={rule} lang={lang} />}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={() => setRule(null)}>
            <T k="common.close" />
          </button>
        </div>
      </Modal>
    </div>
  );
}
