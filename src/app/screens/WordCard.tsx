/**
 * Карточка слова: ударение, часть речи, род или вид, перевод, полная таблица форм, примеры, родственные слова,
 * источник и статус проверки. Кнопки: «Вучыць гэта слова», «У абранае», «Паведаміць пра памылку».
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { Hit } from '../../core/dictionary/engine.ts';
import { statusOf } from '../../core/srs/status.ts';
import type { Card } from '../../core/srs/fsrs.ts';
import { useWordCard, type CardData, type Variant } from '../dict/client.ts';
import { srsAll } from '../state/db.ts';
import { toggleWord } from '../state/progress.ts';
import { setNote, useMarks } from '../state/words.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { Be } from '../ui/Rich.tsx';
import { Busel } from '../ui/Busel.tsx';
import { ReportButton } from '../ui/components.tsx';
import { AllForms, TrapNote, WordButtons, WordChips } from '../ui/WordParts.tsx';
import { Meaning, wordHref } from '../ui/WordRow.tsx';
import { LearnWord } from '../ui/Word.tsx';

function Words({ hits }: { hits: Hit[] }) {
  return (
    <div className="wc-words">
      {hits.map((h) => (
        <a key={h.id} className="chip wc-word" href={wordHref(h.id)}>
          <LearnWord word={h.lemma} stress={h.s} />
          {h.ru && <small lang="ru">{h.ru[0]}</small>}
        </a>
      ))}
    </div>
  );
}

function Section({ k, children }: { k: string; children: ReactNode }) {
  return (
    <section className="card wc-sec">
      <h2>
        <T k={k} />
      </h2>
      {children}
    </section>
  );
}

/** Перевод, который ученик вписал сам. */
function OwnTranslation({ hit }: { hit: Hit }) {
  const { t } = useT();
  const marks = useMarks();
  const saved = marks?.notes[hit.id] ?? '';
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState('');
  if (!marks) return null;
  if (!edit) {
    return (
      <button type="button" className="btn btn-secondary btn-small wc-tr" onClick={() => (setText(saved), setEdit(true))}>
        <T k={saved ? 'card.editTr' : 'card.addTr'} />
      </button>
    );
  }
  return (
    <form
      className="wc-own"
      onSubmit={(e) => {
        e.preventDefault();
        void setNote(hit.id, text);
        setEdit(false);
      }}
    >
      <input className="field" value={text} maxLength={120} autoFocus onChange={(e) => setText(e.target.value)} placeholder={t('card.trPlace')} aria-label={t('card.trPlace')} />
      <button type="submit" className="btn btn-primary">
        <T k="common.save" />
      </button>
    </form>
  );
}

function Source({ v, hit }: { v: Variant; hit: Hit }) {
  const flags = [...v.hit.flags].filter((f) => 'muxlcnob'.includes(f));
  const checked = !v.hit.flags.includes('r');
  return (
    <div className="wc-src">
      <p>
        <span className={`chip ${checked ? 'chip-ok' : 'chip-warn'}`}>
          <T k={checked ? 'src.checked' : 'src.unchecked'} />
        </span>
      </p>
      <p>
        <T k={v.lines.length > 1 ? 'src.lines' : 'src.line'} params={{ n: v.lines.slice(0, 12).join(', ') + (v.lines.length > 12 ? '…' : '') }} />
      </p>
      <p>
        <T k="src.forms" />
      </p>
      {flags.map((f) => (
        <p key={f}>
          <T k={`src.flag.${f}`} />
        </p>
      ))}
      {hit.ru && (
        <p>
          <T k={hit.info ? 'src.translation' : 'src.translationAll'} />
        </p>
      )}
    </div>
  );
}

function CardView({ data }: { data: CardData }) {
  const { lang } = useT();
  const marks = useMarks();
  const main = data.variants[0]!;
  const h = main.hit;
  const [card, setCard] = useState<Card | undefined>();
  useEffect(() => {
    void srsAll().then((list) => setCard(list.find((c) => c.id === h.card)));
  }, [h.card]);
  const inDeck = !!marks?.decks.some((d) => d.words.includes(h.id));
  return (
    <div className="stack">
      <a className="btn btn-ghost btn-small wc-back" href="#/dictionary">
        ← <T k="dict.title" />
      </a>
      <section className="card wc-head">
        <h1>
          <LearnWord word={h.lemma} stress={h.s} />
        </h1>
        <p className="wc-ru">
          <Meaning hit={h} />
        </p>
        <TrapNote hit={h} />
        <WordChips hit={h} status={statusOf(card)} />
        <WordButtons hit={h} />
        {inDeck && marks && marks.decks.length > 1 && (
          <div className="wc-decks">
            {marks.decks.map((d) => (
              <label key={d.id}>
                <input type="checkbox" checked={d.words.includes(h.id)} onChange={() => void toggleWord(d.id, h.id)} /> {d.name || <T k="study.my" />}
              </label>
            ))}
          </div>
        )}
        {inDeck && !h.ru && !marks?.notes[h.id] && (
          <p className="muted" style={{ margin: 0 }}>
            <T k="card.needTr" />
          </p>
        )}
        {!h.info && <OwnTranslation hit={h} />}
      </section>

      <Section k="card.forms">
        <AllForms variants={data.variants} />
      </Section>

      <Section k="card.examples">
        {data.examples.length ? (
          <ul className="wc-ex">
            {data.examples.map((e) => (
              <li key={e.be.t}>
                <Be v={e.be} />
                <span className="muted" lang="ru">
                  {e.ru}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            <T k="card.noExamples" />
          </p>
        )}
      </Section>

      {(data.namesakes.length > 0 || data.related.length > 0 || data.same.length > 0 || data.opposite.length > 0) && (
        <Section k="card.nearby">
          {data.namesakes.length > 0 && (
            <div className="wc-rel">
              <h3>
                <T k="card.namesakes" />
              </h3>
              <Words hits={data.namesakes} />
            </div>
          )}
          {data.related.map((r) => (
            <div key={r.k} className="wc-rel">
              <h3>
                <T k={`rel.${r.k}`} />
              </h3>
              <Words hits={r.hits} />
            </div>
          ))}
          {data.same.length > 0 && (
            <div className="wc-rel">
              <h3>
                <T k="card.same" />
              </h3>
              <Words hits={data.same} />
            </div>
          )}
          {data.opposite.length > 0 && (
            <div className="wc-rel">
              <h3>
                <T k="card.opposite" />
              </h3>
              <Words hits={data.opposite} />
            </div>
          )}
          <p className="muted wf-note">
            <T k="card.relNote" />
          </p>
        </Section>
      )}

      <details className="card wc-sec wc-source">
        <summary>
          <h2>
            <T k="card.source" />
          </h2>
        </summary>
        {data.variants.map((v) => (
          <Source key={v.hit.id} v={v} hit={h} />
        ))}
        {data.variants.length > 1 && (
          <p className="muted">
            <TPlural base="card.records" n={data.variants.length} />
          </p>
        )}
      </details>
      <ReportButton screen={`word/${h.id}`} item={`${h.lemma} (${h.id}), ${lang}`} />
    </div>
  );
}

export function WordCard({ id }: { id: string }) {
  const { data, error } = useWordCard(id);
  if (data) return <CardView key={id} data={data} />;
  if (data === null || error) {
    return (
      <div className="empty">
        <Busel mood="think" size={96} />
        <p>
          <T k={error ? 'dict.error' : 'dict.none'} />
        </p>
        <a className="btn btn-secondary" href="#/dictionary">
          <T k="dict.title" />
        </a>
      </div>
    );
  }
  return (
    <p className="muted dict-wait" role="status">
      <span className="dict-spin" aria-hidden="true" />
      <T k="dict.loading" />
    </p>
  );
}
