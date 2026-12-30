/** Итоги занятия карточками: точность, очки и, если нужно, третье число (новые слова, минуты). */
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { T } from '../i18n/i18n.tsx';
import { CountUp } from './Celebrate.tsx';
import { focusScreen } from './focus.ts';

const color = (c: string) => ({ '--c': c }) as CSSProperties;

export function ResultCards({ accuracy, xp, ok = true, third }: { accuracy: number; xp: number; ok?: boolean; third?: { n: number; label: ReactNode } }) {
  useEffect(focusScreen, []);
  return (
    <div className="result-cards">
      <div className="stat-card" style={color(ok ? 'var(--ok)' : 'var(--bad)')}>
        <b>
          <CountUp to={accuracy} /> %
        </b>
        <span>
          <T k="lesson.accuracy" />
        </span>
      </div>
      <div className="stat-card" style={color('var(--gold-2)')}>
        <b>
          +<CountUp to={xp} />
        </b>
        <span>
          <T k="lesson.xp" />
        </span>
      </div>
      {third && (
        <div className="stat-card" style={color('var(--lv-B)')}>
          <b>
            <CountUp to={third.n} />
          </b>
          <span>{third.label}</span>
        </div>
      )}
    </div>
  );
}
