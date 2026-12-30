/** Части карточки слова, общие для словаря, окна «Усе формы» и «Слоўніка (вучобы)». */
import { useEffect, useState, type ReactNode } from 'react';
import type { Hit } from '../../core/dictionary/engine.ts';
import { posKey } from '../../core/lexicon/gram.ts';
import type { WordStatus } from '../../core/srs/status.ts';
import { searchKey } from '../../core/text/normalize.ts';
import { dict, type Variant } from '../dict/client.ts';
import { T, TWith } from '../i18n/i18n.tsx';
import { toggleWord } from '../state/progress.ts';
import { MY_DECK, toggleFav, useMarks } from '../state/words.ts';
import { Icon } from './Icons.tsx';
import { LearnWord } from './Word.tsx';
import { FormsTable } from './WordForms.tsx';
import { StatusDot } from './WordRow.tsx';

/**
 * Ответ засчитан ошибкой, но такое слово в словаре есть. Значит то же, что и нужное, — говорим, что по смыслу оно подходит;
 * значит другое — показываем, что именно; перевода нет — честно пишем, что оно, возможно, тоже верное.
 */
export function MaybeRight({ typed, target, lang }: { typed: string; target: string; lang?: 'be' | 'ru' }) {
  const [found, setFound] = useState<{ hit: Hit; same: string[] } | null>(null);
  useEffect(() => {
    let alive = true;
    // причастие и прилагательное взаимозаменяемы: «змораны» вместо «стомлены»
    const kind = (h: Hit) => (h.pos === 'participle' ? 'adj' : h.pos);
    Promise.all([dict.lookup(typed.trim()), dict.lookup(target)]).then(
      ([mine, right]) => {
        const hit = mine.find((h) => searchKey(h.lemma) === searchKey(typed) && (h.ru || right.some((r) => kind(r) === kind(h))));
        const want = new Set(right.filter((r) => searchKey(r.lemma) === searchKey(target)).flatMap((r) => r.ru ?? []));
        if (alive) setFound(hit ? { hit, same: hit.ru?.filter((r) => want.has(r)) ?? [] } : null);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [typed, target]);
  if (!found) return null;
  const { hit, same } = found;
  return (
    <div className="sheet-note">
      <TWith
        k={same.length ? 'study.alsoRight' : hit.ru ? 'study.means' : 'study.maybe'}
        parts={{ w: <LearnWord word={hit.lemma} stress={hit.s} />, ru: <span lang="ru">{(same.length ? same : (hit.ru ?? [])).slice(0, 2).join(', ')}</span> }}
        {...(lang ? { lang } : {})}
      />
    </div>
  );
}

/** Признаки слова, которые известны из тега: род, «только множественное», имя собственное, вид глагола. */
export function features(h: Hit): string[] {
  const t = h.ptag;
  if (h.pos === 'noun') {
    const out: string[] = [];
    if (t[1] === 'P') out.push('proper');
    const g = t[5];
    if (g === 'M') out.push('m');
    else if (g === 'F') out.push('f');
    else if (g === 'N') out.push('n');
    else if (g === 'C') out.push('common');
    else if (g === 'P') out.push('plural');
    return out;
  }
  if (h.pos === 'verb') {
    const out: string[] = [];
    // «саляваць» бывает обоих видов
    if (t[2] === 'M' || t[2] === 'B') out.push('imperf');
    if (t[2] === 'P' || t[2] === 'B') out.push('perf');
    if (t[3] === 'R') out.push('refl');
    return out;
  }
  return [];
}

/** Часть речи, род или вид, частотность, урок курса, статус изучения. */
export function WordChips({ hit, status, links = true }: { hit: Hit; status?: WordStatus | undefined; links?: boolean }) {
  return (
    <div className="wc-chips">
      <span className="chip">
        <T k={hit.pos === '?' ? 'card.posUnknown' : `drill.pos.${posKey(hit.pos, hit.ptag)}`} />
      </span>
      {features(hit).map((k) => (
        <span key={k} className="chip">
          <T k={k.length === 1 ? `gram.${k}` : `feat.${k}`} />
        </span>
      ))}
      {links && hit.info && (
        <span className="chip">
          <T k={`dict.tier${hit.info.tier}`} />
        </span>
      )}
      {links && hit.info?.lesson && (
        <a className="chip" href={`#/lesson/${hit.info.lesson}`}>
          <T k="card.lesson" params={{ n: hit.info.lesson.replace('-', '.') }} />
        </a>
      )}
      {status && status !== 'new' && <StatusDot status={status} />}
    </div>
  );
}

/** Ложный друг: «Русское «диван» — это канапа». */
export function TrapNote({ hit }: { hit: Hit }) {
  const trap = hit.info?.trap;
  if (!trap) return null;
  const w = <span lang="ru">{trap.ru}</span>;
  return (
    <p className="trap">
      <span className="trap-i" aria-hidden="true">
        <Icon.flag />
      </span>
      {trap.also ? (
        <TWith k="trap.also" parts={{ w }} />
      ) : trap.be ? (
        <TWith k="trap.be" parts={{ w, be: <LearnWord word={trap.be[0]} stress={trap.be[1]} /> }} />
      ) : (
        <TWith k="trap.no" parts={{ w }} />
      )}
    </p>
  );
}

/** «Вучыць гэта слова» и «У абранае». */
export function WordButtons({ hit, children }: { hit: Pick<Hit, 'id'>; children?: ReactNode }) {
  const marks = useMarks();
  const fav = !!marks?.fav.includes(hit.id);
  const deck = marks?.decks.find((d) => d.words.includes(hit.id));
  return (
    <div className="row wc-actions">
      <button type="button" className={`btn ${deck ? 'btn-secondary' : 'btn-primary'}`} aria-pressed={!!deck} disabled={!marks} onClick={() => void toggleWord(deck?.id ?? MY_DECK, hit.id)}>
        <span className="btn-i">{deck ? <Icon.check /> : <Icon.study />}</span>
        <T k={deck ? 'card.learning' : 'card.learn'} />
      </button>
      <button type="button" className={`btn btn-secondary fav${fav ? ' on' : ''}`} aria-pressed={fav} disabled={!marks} onClick={() => void toggleFav(hit.id)}>
        <span className="btn-i">
          <Icon.star />
        </span>
        <T k={fav ? 'card.unfav' : 'card.fav'} />
      </button>
      {children}
    </div>
  );
}

/** Таблицы форм: основная и, если в словаре есть ещё записи этого слова, — остальные в свёрнутом виде. */
export function AllForms({ variants }: { variants: Variant[] }) {
  return (
    <>
      <FormsTable table={variants[0]!.table} />
      {variants.slice(1).map((v) => (
        <details key={v.hit.id} className="wc-variant">
          <summary>
            <T k="card.variant" />
          </summary>
          <FormsTable table={v.table} />
        </details>
      ))}
    </>
  );
}
