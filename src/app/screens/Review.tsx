/**
 * Повторение: карточки FSRS «пора повторить», прогноз на неделю, «Мае памылкі» (последняя попытка — ошибка),
 * «Слабыя месцы» (правила с частыми ошибками) и отдельные режимы: быстрый раунд, формы, без ограничений, чтение.
 * Сами занятия — Practice.tsx (#/practice/<режим>).
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { dueCards, forecast } from '../../core/srs/fsrs.ts';
import { mistakeCards, weakRules } from '../../core/srs/session.ts';
import { useLearning } from '../state/learning.ts';
import { T, useT } from '../i18n/i18n.tsx';
import { Forecast } from '../ui/Forecast.tsx';
import { Icon } from '../ui/Icons.tsx';
import { Modal } from '../ui/components.tsx';
import { RuleTitle, RuleView, useRuleName } from '../ui/RuleView.tsx';
import { go } from '../router.ts';
import { MAX_DUE } from './Practice.tsx';

/** Отдельный режим: картинка, название, одна строка пояснения. */
function ModeCard({ to, icon, color, title, text }: { to: string; icon: ReactNode; color: string; title: string; text: string }) {
  return (
    <a className="card mode-card icon-head" href={`#/${to}`} style={{ '--c': color } as CSSProperties}>
      <span className="ih">{icon}</span>
      <span>
        <b>
          <T k={title} />
        </b>
        <span className="muted">
          <T k={text} />
        </span>
      </span>
    </a>
  );
}

export function Review() {
  const { data } = useLearning();
  const [rule, setRule] = useState<string | null>(null);
  const ruleName = useRuleName(rule, useT().lang);
  const now = Date.now();
  const due = data ? dueCards(data.cards, now) : [];
  const mistakes = data ? mistakeCards(data.events) : [];
  const weak = data ? weakRules(data.events).slice(0, 5) : [];
  return (
    <div className="stack">
      <h1>
        <T k="review.title" />
      </h1>
      <div className="card stack" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="icon-head" style={{ '--c': 'var(--lv-B)' } as CSSProperties}>
            <span className="ih">
              <Icon.review />
            </span>
            <h2>
              <T k="review.due" />
            </h2>
          </div>
          <span className="chip">{due.length}</span>
        </div>
        <span className="muted">
          <T k="review.cards" params={{ n: data?.cards.length ?? 0 }} />
        </span>
        {due.length > 0 ? (
          <button type="button" className="btn btn-primary" onClick={() => go('practice/due')}>
            <T k="review.start" params={{ n: Math.min(due.length, MAX_DUE) }} />
          </button>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            <T k={data && data.cards.length ? 'review.allDone' : 'review.empty'} />
          </p>
        )}
        {data && data.cards.length > 0 && (
          <>
            <h3 style={{ margin: '6px 0 0' }}>
              <T k="review.forecast" />
            </h3>
            <Forecast data={forecast(data.cards, 7, now)} />
          </>
        )}
      </div>
      <div className="grid2">
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="icon-head" style={{ '--c': 'var(--bad)' } as CSSProperties}>
              <span className="ih">
                <Icon.flag />
              </span>
              <h2>
                <T k="review.mistakes" />
              </h2>
            </div>
            <span className="chip">{mistakes.length}</span>
          </div>
          {mistakes.length > 0 ? (
            <button type="button" className="btn btn-secondary" onClick={() => go('practice/mistakes')}>
              <T k="review.practice" />
            </button>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              <T k="review.mistakesNone" />
            </p>
          )}
        </div>
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="icon-head" style={{ '--c': 'var(--accent)' } as CSSProperties}>
              <span className="ih">
                <Icon.fire />
              </span>
              <h2>
                <T k="review.weak" />
              </h2>
            </div>
            <span className="chip">{weak.length}</span>
          </div>
          {weak.length > 0 ? (
            <>
              {weak.map((w) => (
                <button key={w.rule} type="button" className="rule-row btn-plain" onClick={() => setRule(w.rule)}>
                  <span style={{ flex: 1, textAlign: 'left' }}>
                    <RuleTitle id={w.rule} />
                    <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>
                      <T k="review.errorsOf" params={{ w: w.wrong, t: w.total }} />
                    </span>
                  </span>
                </button>
              ))}
              <button type="button" className="btn btn-secondary" onClick={() => go('practice/weak')}>
                <T k="review.practice" />
              </button>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              <T k="review.weakNone" />
            </p>
          )}
        </div>
      </div>
      <h2 style={{ margin: '8px 0 0' }}>
        <T k="modes.title" />
      </h2>
      <div className="grid2">
        <ModeCard to="practice/quick" icon={<Icon.fire />} color="var(--accent)" title="modes.quick" text="modes.quickText" />
        <ModeCard to="practice/forms" icon={<Icon.rules />} color="var(--lv-B)" title="modes.forms" text="modes.formsText" />
        <ModeCard to="practice/intense" icon={<Icon.star />} color="var(--lv-C)" title="modes.intense" text="modes.intenseText" />
        <ModeCard to="read" icon={<Icon.read />} color="var(--ok)" title="read.title" text="read.about" />
      </div>
      <Modal open={!!rule} onClose={() => setRule(null)} label={ruleName}>
        {rule && <RuleView id={rule} />}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={() => setRule(null)}>
            <T k="common.close" />
          </button>
        </div>
      </Modal>
    </div>
  );
}
