/**
 * «Слоўнік (вучоба)» — только запоминание слов: слова на сегодня, свои колоды и готовые (по частотности, урокам, темам
 * и соответствиям с русским). #/study — все колоды, #/study/<колода> — одна колода: статусы слов, режим, список.
 * Само занятие — StudyRun.tsx (#/cards/<колода>).
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { CORR } from '../../core/dictionary/cognates.ts';
import { parseDeck, type DeckSize } from '../../core/dictionary/decks.ts';
import type { Hit } from '../../core/dictionary/engine.ts';
import { dueCards, forecast, type Card } from '../../core/srs/fsrs.ts';
import { STATUSES, statusOf } from '../../core/srs/status.ts';
import { planStudy, statusCounts, STUDY_MODES, type StudyMode } from '../../core/srs/study.ts';
import { dict, useDictStats } from '../dict/client.ts';
import { loadIndex, useData } from '../data/course.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { go } from '../router.ts';
import { useSettings } from '../state/settings.tsx';
import { addExtra, deckHits, newLeft, ownNew, ruOf, setLast, setMode, useStudy, type StudyState } from '../state/study.ts';
import { addDeck, MY_DECK, removeDeck, renameDeck, useMarks, type WordMarks } from '../state/words.ts';
import { toggleWord } from '../state/progress.ts';
import { StatusBar } from '../ui/StatusBar.tsx';
import { Busel } from '../ui/Busel.tsx';
import { CountUp, Sparkles } from '../ui/Celebrate.tsx';
import { Forecast } from '../ui/Forecast.tsx';
import { Icon } from '../ui/Icons.tsx';
import { Segmented } from '../ui/components.tsx';
import { BeText } from '../ui/Word.tsx';
import { WordRow } from '../ui/WordRow.tsx';

/** Сколько новых слов добавляет кнопка «Яшчэ». */
const EXTRA = 5;
const PAGE = 60;
const css = (v: Record<string, string>) => v as CSSProperties;

/** Название колоды на языке интерфейса; у своей — то, что дал ученик. */
export function DeckName({ id }: { id: string }) {
  const { lang } = useT();
  const marks = useMarks();
  const { stats } = useDictStats();
  const { data: index } = useData(loadIndex, []);
  const own = marks?.decks.find((d) => d.id === id);
  if (own) return own.name ? <span>{own.name}</span> : <T k="study.my" />;
  const d = parseDeck(id);
  if (!d) return <T k={`study.deck.${id}`} />;
  if (d.kind === 'tier') return <T k={`study.tier${d.id}`} />;
  if (d.kind === 'corr') return <T k={`corr.${d.id}`} />;
  if (d.kind === 'sec') {
    const s = index?.sections.find((x) => x.n === Number(d.id));
    return (
      <span>
        {d.id}. {s && (lang === 'ru' ? s.ru : <BeText text={s.be} />)}
      </span>
    );
  }
  const t = stats?.themes.find((x) => x.id === d.id);
  return t ? <span lang={lang}>{lang === 'be' ? <BeText text={t.be} /> : t.ru}</span> : null;
}

function DeckRow({ id, n, known, icon }: { id: string; n: number; known?: number | undefined; icon?: ReactNode }) {
  return (
    <a className="deck-row" href={`#/study/${id}`}>
      {icon && <span className="deck-i">{icon}</span>}
      <span className="deck-name">
        <DeckName id={id} />
        {known !== undefined && (
          <span className="deck-bar" aria-hidden="true">
            <span style={{ width: `${n ? Math.round((known / n) * 100) : 0}%` }} />
          </span>
        )}
      </span>
      <span className="deck-n">
        {known ? `${known} / ` : ''}
        {n}
      </span>
    </a>
  );
}

function NewDeck() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <button type="button" className="btn btn-ghost btn-small deck-new" onClick={() => setOpen(true)}>
        + <T k="study.newDeck" />
      </button>
    );
  }
  return (
    <form
      className="wc-own deck-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void addDeck(name).then((id) => go(`study/${id}`));
      }}
    >
      <input className="field" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('study.deckName')} aria-label={t('study.deckName')} />
      <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
        <T k="study.create" />
      </button>
    </form>
  );
}

const start = (id: string) => (id === 'today' || id === 'due' ? Promise.resolve() : setLast(id)).then(() => go(`cards/${id}`));

function Today({ state, left, due, marks }: { state: StudyState; left: number; due: number; marks: WordMarks }) {
  const { t } = useT();
  const { settings, update } = useSettings();
  // свои слова, до которых ещё не дошла очередь
  const [mine, setMine] = useState(0);
  useEffect(() => {
    let alive = true;
    dict.hits(marks.decks.flatMap((d) => d.words)).then(
      (h) => alive && setMine(new Set(ownNew(marks, state.cards, h).map((x) => x.card)).size),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [marks, state]);
  const done = !due && !left;
  return (
    <section className="card hero-banner study-hero">
      <Sparkles />
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
        <Busel mood={done ? 'happy' : 'calm'} size={84} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>
            <T k={done ? 'review.allDone' : 'study.today'} />
          </h1>
          <div className="sh-nums">
            <span>
              <b>
                <CountUp to={due} />
              </b>
              <T k="study.n.due" />
            </span>
            <span>
              <b>
                <CountUp to={left} />
              </b>
              <T k="study.n.new" />
            </span>
          </div>
        </div>
      </div>
      <p className="hero-sub">
        {mine > 0 ? <T k="study.fromMine" params={{ n: mine }} /> : <T k="study.from" />}{' '}
        <a href={`#/study/${state.last}`}>
          <DeckName id={state.last} />
        </a>
      </p>
      {done ? (
        <button type="button" className="btn btn-block hero-cta" onClick={() => void addExtra(EXTRA).then(() => start('today'))}>
          <T k="study.more" params={{ n: EXTRA }} />
        </button>
      ) : (
        <button type="button" className="btn btn-block hero-cta" onClick={() => void start('today')}>
          <T k="study.start" />
        </button>
      )}
      <div className="sh-day">
        <T k="settings.newWords" />
        <Segmented<number> label={t('settings.newWords')} value={settings.newWordsPerDay} onChange={(v) => update({ newWordsPerDay: v })} options={[5, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
      </div>
    </section>
  );
}

function StudyHome() {
  const { settings } = useSettings();
  const { state } = useStudy();
  const marks = useMarks();
  const { stats, error } = useDictStats();
  const { data: index } = useData(loadIndex, []);
  const [sizes, setSizes] = useState<Record<string, DeckSize> | null>(null);
  useEffect(() => {
    if (!state) return;
    let alive = true;
    const known = [...state.cards.values()].filter((c) => ['known', 'learned'].includes(statusOf(c))).map((c) => c.id);
    dict.deckSizes(known).then(
      (s) => alive && setSizes(s),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [state]);
  const cards = state ? [...state.cards.values()] : [];
  const due = dueCards(cards).length;
  const row = (id: string, icon?: ReactNode) => <DeckRow key={id} id={id} n={sizes?.[id]?.n ?? 0} known={sizes?.[id]?.known ?? 0} icon={icon} />;
  return (
    <div className="stack study">
      {state && marks && <Today state={state} marks={marks} due={due} left={newLeft(state.day, settings.newWordsPerDay)} />}
      <p className="muted" style={{ margin: 0 }}>
        <T k="study.about" />
      </p>
      {error && (
        <p className="muted">
          <T k="dict.error" />
        </p>
      )}

      <section className="card deck-list">
        <h2>
          <T k="study.myDecks" />
        </h2>
        {marks?.decks.map((d) => <DeckRow key={d.id} id={d.id} n={d.words.length} icon={<Icon.study />} />)}
        {marks && <DeckRow id="fav" n={marks.fav.length} icon={<Icon.star />} />}
        <NewDeck />
      </section>

      <section className="card deck-list">
        <h2>
          <T k="study.byTier" />
        </h2>
        {row('tier-1')}
        {row('tier-2')}
        {row('tier-3')}
      </section>

      <section className="card deck-list">
        <h2>
          <T k="study.special" />
        </h2>
        {row('theme-falsefriends')}
        {row('theme-twins')}
      </section>

      <details className="card deck-list deck-fold">
        <summary>
          <h2>
            <T k="study.corr" />
          </h2>
        </summary>
        <p className="muted">
          <T k="study.corrAbout" />
        </p>
        {CORR.map((k) => row(`corr-${k}`))}
      </details>

      <details className="card deck-list deck-fold">
        <summary>
          <h2>
            <T k="study.byLesson" />
          </h2>
        </summary>
        {index?.sections.filter((s) => sizes?.[`sec-${s.n}`]).map((s) => row(`sec-${s.n}`))}
      </details>

      <details className="card deck-list deck-fold">
        <summary>
          <h2>
            <T k="study.byTheme" />
          </h2>
        </summary>
        {stats?.themes.map((x) => row(`theme-${x.id}`))}
      </details>

      {cards.length > 0 && state && (
        <section className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0 }}>
            <T k="study.stats" />
          </h2>
          <StatusBar counts={statusCounts(cards.map((c) => c.id), state.cards)} />
          <h3 style={{ margin: '6px 0 0' }}>
            <T k="review.forecast" />
          </h3>
          <Forecast data={forecast(cards, 7)} />
        </section>
      )}
    </div>
  );
}

const MODE_ICON: Record<StudyMode, () => ReactNode> = { 'be-ru': Icon.study, 'ru-be': Icon.review, choice: Icon.check, input: Icon.read };

function Modes({ value, onChange }: { value: StudyMode; onChange: (m: StudyMode) => void }) {
  const { t } = useT();
  return (
    <div className="modes" role="radiogroup" aria-label={t('study.mode')}>
      {STUDY_MODES.map((m) => {
        const I = MODE_ICON[m];
        return (
          <button key={m} type="button" role="radio" aria-checked={m === value} className="mode-opt" onClick={() => onChange(m)}>
            <span className="mode-i">
              <I />
            </span>
            <span>
              <b>
                <T k={`study.mode.${m}`} />
              </b>
              <small>
                <T k={`study.mode.${m}.text`} />
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Переименовать или удалить свою колоду. */
function DeckTools({ id, name }: { id: string; name: string }) {
  const { t } = useT();
  const [edit, setEdit] = useState<string | null>(null);
  if (edit !== null) {
    return (
      <form
        className="wc-own deck-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (edit.trim()) void renameDeck(id, edit);
          setEdit(null);
        }}
      >
        <input className="field" autoFocus value={edit} maxLength={60} onChange={(e) => setEdit(e.target.value)} aria-label={t('study.deckName')} />
        <button type="submit" className="btn btn-primary">
          <T k="common.save" />
        </button>
      </form>
    );
  }
  return (
    <div className="row">
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setEdit(name)}>
        <T k="study.rename" />
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-small"
        style={{ color: 'var(--bad)' }}
        onClick={() => {
          if (window.confirm(t('study.removeAsk'))) void removeDeck(id).then(() => go('study'));
        }}
      >
        <T k="study.remove" />
      </button>
    </div>
  );
}

function DeckPage({ id }: { id: string }) {
  const { t } = useT();
  const { settings } = useSettings();
  const { state, reload } = useStudy();
  const marks = useMarks();
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    if (!state || !marks) return;
    let alive = true;
    deckHits(id, marks, state.cards).then(
      (h) => alive && setHits(h),
      () => alive && setHits([]),
    );
    return () => {
      alive = false;
    };
  }, [id, state, marks]);
  const own = marks?.decks.find((d) => d.id === id);
  if (!state || !marks || !hits) {
    return (
      <p className="muted dict-wait" role="status">
        <span className="dict-spin" aria-hidden="true" />
        <T k="dict.loading" />
      </p>
    );
  }
  const ready = hits.filter((h) => ruOf(h, marks.notes).length);
  const ids = [...new Set(ready.map((h) => h.card))];
  const plan = planStudy(ids, state.cards, newLeft(state.day, settings.newWordsPerDay));
  const counts = statusCounts(ids, state.cards);
  const seen = ids.length - counts.new;
  const card = (h: Hit): Card | undefined => state.cards.get(h.card);
  return (
    <div className="stack study">
      <a className="btn btn-ghost btn-small wc-back" href="#/study">
        ← <T k="study.title" />
      </a>
      <section className="card stack deck-head" style={css({ gap: '14px' })}>
        <h1>
          <DeckName id={id} />
        </h1>
        {id.startsWith('corr-') && (
          <p className="muted" style={{ margin: 0 }}>
            <T k="study.corrAbout" />
          </p>
        )}
        {ids.length > 0 ? (
          <>
            <StatusBar counts={counts} />
            <Modes
              value={state.mode}
              onChange={(m) => {
                void setMode(m).then(reload);
              }}
            />
            {plan.due + plan.fresh > 0 ? (
              <button type="button" className="btn btn-primary btn-block" onClick={() => void start(id)}>
                {plan.due && plan.fresh ? (
                  <T k="study.go" params={{ due: plan.due, fresh: plan.fresh }} />
                ) : (
                  <T k={plan.due ? 'study.goDue' : 'study.goNew'} params={{ n: plan.due + plan.fresh }} />
                )}
              </button>
            ) : (
              <>
                <p className="muted" style={{ margin: 0 }}>
                  <T k={counts.new ? 'study.limit' : 'review.allDone'} />
                </p>
                <div className="row">
                  {counts.new > 0 && (
                    <button type="button" className="btn btn-primary" onClick={() => void addExtra(EXTRA).then(() => start(id))}>
                      <T k="study.more" params={{ n: Math.min(EXTRA, counts.new) }} />
                    </button>
                  )}
                  {seen > 0 && (
                    <button type="button" className="btn btn-secondary" onClick={() => void start(id)}>
                      <T k="study.early" />
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <div className="empty">
            <Busel mood="think" size={84} />
            <p className="muted">
              <T k={id === 'fav' ? 'study.emptyFav' : id === MY_DECK ? 'study.emptyMy' : own ? 'study.emptyOwn' : 'study.emptyDeck'} />
            </p>
            <a className="btn btn-secondary" href="#/dictionary">
              <T k="dict.title" />
            </a>
          </div>
        )}
        {hits.length > ready.length && (
          <p className="muted" style={{ margin: 0 }}>
            <T k="study.noTr" params={{ n: hits.length - ready.length }} />
          </p>
        )}
        {own && own.id !== MY_DECK && <DeckTools id={own.id} name={own.name} />}
      </section>
      {hits.length > 0 && (
        <section className="card dw-group">
          <h2>
            <TPlural base="study.words" n={hits.length} />
          </h2>
          {hits.slice(0, shown).map((h) => (
            <div key={h.id} className="deck-word">
              <WordRow hit={h} status={statusOf(card(h))} />
              {own && (
                <button type="button" className="btn btn-ghost icon-btn" aria-label={t('study.drop')} title={t('study.drop')} onClick={() => void toggleWord(own.id, h.id)}>
                  <span style={{ width: 20, height: 20, display: 'inline-flex' }}>
                    <Icon.close />
                  </span>
                </button>
              )}
            </div>
          ))}
          {hits.length > shown && (
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setShown(shown + PAGE)}>
              <T k="dict.more" />
            </button>
          )}
        </section>
      )}
    </div>
  );
}

export function Study({ deck }: { deck?: string | undefined }) {
  return deck ? <DeckPage key={deck} id={deck} /> : <StudyHome />;
}
