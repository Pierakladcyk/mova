/**
 * «Слово дня» на главной: карточка со словом, по нажатию переворачивается и показывает перевод.
 * Слово можно сразу взять в свою колоду или открыть его страницу со всеми формами.
 */
import { useState } from 'react';
import { wordOfDay } from '../../core/dictionary/day-word.ts';
import { loadDayWords, useData } from '../data/course.ts';
import { T } from '../i18n/i18n.tsx';
import { today } from '../state/profile.ts';
import { Icon } from './Icons.tsx';
import { LearnWord } from './Word.tsx';
import { WordButtons } from './WordParts.tsx';
import { wordHref } from './WordRow.tsx';

export function DayWord() {
  const { data } = useData(loadDayWords, []);
  const [open, setOpen] = useState(false);
  const word = data && wordOfDay(data, today());
  if (!word) return null;
  const [id, be, stress, ru] = word;
  return (
    <section className={`card day-word${open ? ' open' : ''}`} aria-label={be}>
      <div className="dw-head">
        <h2>
          <span className="dw-icon">
            <Icon.star />
          </span>
          <T k="dayword.title" />
        </h2>
        <a className="btn btn-ghost btn-small" href={wordHref(id)}>
          <T k="common.details" />
        </a>
      </div>
      <button type="button" className="dw-card" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="dw-in">
          <span className="dw-face" aria-hidden={open}>
            <span className="dw-word">
              <LearnWord word={be} stress={stress} />
            </span>
            <span className="dw-hint">
              <T k="dayword.show" />
            </span>
          </span>
          <span className="dw-face dw-back" aria-hidden={!open}>
            <span className="dw-ru" lang="ru">
              {ru.join(', ')}
            </span>
            <span className="dw-hint">
              <LearnWord word={be} stress={stress} />
            </span>
          </span>
        </span>
      </button>
      <WordButtons hit={{ id }} />
    </section>
  );
}
