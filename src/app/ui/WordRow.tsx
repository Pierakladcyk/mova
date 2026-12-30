/** Слово словаря в списке: ударение, часть речи, перевод, найденная форма с характеристикой, отметки ученика. */
import type { Hit } from '../../core/dictionary/engine.ts';
import { gramKeys, posKey } from '../../core/lexicon/gram.ts';
import type { WordStatus } from '../../core/srs/status.ts';
import { T } from '../i18n/i18n.tsx';
import { useMarks } from '../state/words.ts';
import { LearnWord } from './Word.tsx';
import { Icon } from './Icons.tsx';

export const wordHref = (id: string) => `#/word/${id}`;

/** «родны склон, адзіночны лік; назоўны склон, множны лік» — не больше max разных характеристик. */
export function Characteristics({ pos, tags, max = 2 }: { pos: string; tags: string[]; max?: number }) {
  const seen = new Set<string>();
  const list = tags.map((t) => gramKeys(pos, t)).filter((g) => {
    const k = g.join();
    if (!g.length || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return (
    <>
      {list.slice(0, max).map((g, i) => (
        <span key={g.join()}>
          {i > 0 && '; '}
          {g.map((k, j) => (
            <span key={k}>
              {j > 0 && ', '}
              <T k={`gram.${k}`} />
            </span>
          ))}
        </span>
      ))}
      {list.length > max && '…'}
    </>
  );
}

/** Перевод слова: из словаря приложения, свой или «перевода пока нет». */
export function Meaning({ hit }: { hit: Hit }) {
  const marks = useMarks();
  const own = marks?.notes[hit.id];
  if (hit.info) return <span lang="ru">{hit.info.ru.join(', ')}</span>;
  if (own) {
    return (
      <span>
        {own}{' '}
        <small className="muted">
          (<T k="dict.ownTr" />)
        </small>
      </span>
    );
  }
  if (hit.ru) return <span lang="ru">{hit.ru.join(', ')}</span>;
  return (
    <span className="muted dw-none">
      <T k="dict.noTr" />
    </span>
  );
}

export function StatusDot({ status }: { status: WordStatus }) {
  return (
    <span className={`st-dot st-${status}`}>
      <T k={`status.${status}`} />
    </span>
  );
}

export function WordRow({ hit, status }: { hit: Hit; status?: WordStatus | undefined }) {
  const marks = useMarks();
  return (
    <a className="dw-row" href={wordHref(hit.id)}>
      <span className="dw-main">
        <LearnWord word={hit.lemma} stress={hit.s} />
        <small className="muted dw-pos">{hit.pos === '?' ? null : <T k={`drill.pos.${posKey(hit.pos, hit.ptag)}`} />}</small>
        {marks?.fav.includes(hit.id) && (
          <span className="dw-star" aria-hidden="true">
            <Icon.star />
          </span>
        )}
        {status && status !== 'new' && <StatusDot status={status} />}
      </span>
      <span className="dw-ru">
        <Meaning hit={hit} />
      </span>
      {hit.via && (
        <span className="dw-via">
          <LearnWord word={hit.via.f} stress={hit.via.s} />
          {hit.via.t.some((t) => gramKeys(hit.pos, t).length) && ' — '}
          <Characteristics pos={hit.pos} tags={hit.via.t} />
        </span>
      )}
    </a>
  );
}
