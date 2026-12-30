/** Полоска: сколько слов вывучана, ведаю, вывучаю, новых. */
import { STATUSES, type WordStatus } from '../../core/srs/status.ts';
import { T } from '../i18n/i18n.tsx';

export function StatusBar({ counts }: { counts: Record<WordStatus, number> }) {
  const all = STATUSES.reduce((n, s) => n + counts[s], 0);
  return (
    <div className="st-all">
      <div className="st-bar" aria-hidden="true">
        {[...STATUSES].reverse().map((s) => (counts[s] ? <span key={s} className={`st-${s}`} style={{ flexGrow: counts[s] / Math.max(1, all) }} /> : null))}
      </div>
      <div className="st-legend">
        {[...STATUSES].reverse().map((s) => (
          <span key={s} className={`st-dot st-${s}`}>
            <T k={`status.${s}`} /> <b>{counts[s]}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
