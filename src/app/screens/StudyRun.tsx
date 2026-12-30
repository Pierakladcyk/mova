/**
 * Занятие со словами (#/cards/<колода>) во весь экран. Режимы: карточка бел. → рус. и рус. → бел. с самооценкой,
 * выбор перевода из вариантов, ввод слова. Новое слово сначала показывают вместе с переводом. На обороте карточки —
 * перевод, пример, часть речи и все формы. Каждая оценка сохраняется сразу.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { checkAnswer, isAnotherWord } from '../../core/answer/check.ts';
import { rng } from '../../core/course/generate.ts';
import type { Hit } from '../../core/dictionary/engine.ts';
import { newCard, type Card, type Rating } from '../../core/srs/fsrs.ts';
import { statusOf } from '../../core/srs/status.ts';
import { choicesFor, comeBack, nextDays, planStudy, spread, stepsOf, type ChoiceWord, type Step, type StudyMode } from '../../core/srs/study.ts';
import { searchKey } from '../../core/text/normalize.ts';
import { dict, useWordCard } from '../dict/client.ts';
import { T, TPlural, TPrompt, TWith, useT } from '../i18n/i18n.tsx';
import { go } from '../router.ts';
import { useSettings } from '../state/settings.tsx';
import { deckHits, finishStudy, loadStudy, newLeft, rate, ruOf, saveRating } from '../state/study.ts';
import { loadMarks } from '../state/words.ts';
import { Busel } from '../ui/Busel.tsx';
import { Confetti, Stars } from '../ui/Celebrate.tsx';
import { Icon } from '../ui/Icons.tsx';
import { ResultCards } from '../ui/ResultCards.tsx';
import { Be } from '../ui/Rich.tsx';
import { playSound, vibrate } from '../ui/sound.ts';
import { LearnWord } from '../ui/Word.tsx';
import { AllForms, MaybeRight, TrapNote, WordChips } from '../ui/WordParts.tsx';
import { WordRow } from '../ui/WordRow.tsx';
import { focusTask, takeFocus } from '../ui/focus.ts';
import { DeckName } from './Study.tsx';
import { CheckButton, LetterField, Options } from './tasks/common.tsx';

/** Слово занятия: статья словаря и её перевод (из словаря или вписанный учеником). */
interface Item {
  hit: Hit;
  ru: string[];
}
interface Plan {
  mode: StudyMode;
  items: Map<string, Item>;
  steps: Step[];
  cards: Map<string, Card>;
  pool: ChoiceWord[];
}

async function makePlan(deck: string, perDay: number): Promise<Plan> {
  const [state, marks] = await Promise.all([loadStudy(), loadMarks()]);
  const hits = await deckHits(deck, marks, state.cards, state.last);
  const items = new Map<string, Item>();
  for (const hit of hits) {
    const ru = ruOf(hit, marks.notes);
    if (ru.length && !items.has(hit.card)) items.set(hit.card, { hit, ru });
  }
  const { queue } = planStudy([...items.keys()], state.cards, newLeft(state.day, perDay));
  const isNew = (id: string) => (state.cards.get(id)?.state ?? 'new') === 'new';
  const word = (id: string, h: Hit, ru: string[]): ChoiceWord => ({ id, be: h.lemma, ru, pos: h.pos, themes: h.info?.themes });
  let pool: ChoiceWord[] = [];
  if (state.mode === 'choice') {
    pool = [...items].map(([id, x]) => word(id, x.hit, x.ru));
    // в маленькой колоде вариантов не хватит — добавляем частые слова
    if (pool.length < 60) pool.push(...(await dict.deck('tier-1')).filter((h) => !items.has(h.card)).map((h) => word(h.card, h, h.info!.ru)));
  }
  return { mode: state.mode, items, steps: stepsOf(queue, isNew), cards: state.cards, pool };
}

/** Нажатие клавиши, пока карточка открыта; окно форм и подсказка перехватывают клавиши сами. */
function useKeys(on: (e: KeyboardEvent) => void) {
  const live = useRef(on);
  live.current = on;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('.modal, .word-tip')) return;
      const press = e.key === 'Enter' || e.key === ' ';
      // удержанная клавиша карточки не перелистывает; на кнопке и на «Усе формы» клавиша нажимает их сами
      if (e.repeat) {
        if (press) e.preventDefault();
      } else if (!(press && e.target instanceof Element && e.target.closest('a, button, summary'))) live.current(e);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
}

/** Оборот карточки: слово, перевод, пример, часть речи, все формы. */
function WordBack({ item, forms, setForms }: { item: Item; forms: boolean; setForms: (open: boolean) => void }) {
  const { hit, ru } = item;
  const { data } = useWordCard(hit.id);
  return (
    <div className="sb tap-ok">
      <div className="sb-word" id="sb-word">
        <LearnWord word={hit.lemma} stress={hit.s} />
      </div>
      <div className="sb-ru" id="sb-ru" lang="ru">
        {ru.join(', ')}
      </div>
      {hit.info?.also && (
        <p className="muted sb-also">
          <TWith k="study.also" parts={{ ru: <span lang="ru">{hit.info.also.join(', ')}</span> }} />
        </p>
      )}
      <TrapNote hit={hit} />
      <WordChips hit={hit} links={false} />
      {data && data.examples.length > 0 && (
        <ul className="wc-ex sb-ex">
          {data.examples.slice(0, 2).map((e) => (
            <li key={e.be.t}>
              <Be v={e.be} />
              <span className="muted" lang="ru">
                {e.ru}
              </span>
            </li>
          ))}
        </ul>
      )}
      <details className="sb-forms" open={forms} onToggle={(e) => setForms(e.currentTarget.open)}>
        <summary>
          <T k="card.forms" />
        </summary>
        {forms && data && <AllForms variants={data.variants} />}
      </details>
    </div>
  );
}

function Interval({ days }: { days: number }) {
  if (!days) return <T k="rate.soon" />;
  if (days < 30) return <TPlural base="days" n={days} />;
  if (days < 365) return <TPlural base="months" n={Math.round(days / 30)} />;
  return <TPlural base="years" n={Math.round(days / 365)} />;
}

/** «Не памятаю / з цяжкасцю / памятаю / лёгка» — под каждой оценкой видно, когда слово вернётся. */
function RateButtons({ card, onRate }: { card: Card; onRate: (g: Rating) => void }) {
  const days = useMemo(() => nextDays(card), [card]);
  useKeys((e) => {
    const g = Number(e.key);
    if (g >= 1 && g <= 4) onRate(g as Rating);
  });
  return (
    <div className="rate">
      {([1, 2, 3, 4] as const).map((g) => (
        <button key={g} type="button" className={`rate-btn r${g}`} onClick={() => onRate(g)}>
          <b>
            <T k={`rate.${g}`} />
          </b>
          <small>
            <Interval days={days[g]} />
          </small>
        </button>
      ))}
    </div>
  );
}

interface CardProps {
  item: Item;
  card: Card;
  back: ReactNode;
  /** Оценка сохраняется сразу, к следующей карточке ведёт onNext. */
  onRate: (g: Rating) => void;
  onNext: () => void;
}

function Intro({ back, onRate, onNext }: CardProps) {
  useKeys((e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    onNext();
  });
  return (
    <>
      <div className="card task flip-in">
        <span className="chip chip-new">
          <T k="task.intro" />
        </span>
        {back}
      </div>
      <button type="button" className="btn btn-primary btn-block" onClick={onNext}>
        <T k="common.next" />
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-block"
        onClick={() => {
          onRate(4);
          onNext();
        }}
      >
        <T k="study.know" />
      </button>
    </>
  );
}

function Flip({ item, card, back, onRate, onNext, mode }: CardProps & { mode: StudyMode }) {
  const [open, setOpen] = useState(false);
  useKeys((e) => {
    if (open || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    setOpen(true);
  });
  if (open) {
    return (
      <>
        <div ref={takeFocus} className="card task flip-in" key="back" role="group" tabIndex={-1} aria-labelledby="sb-word sb-ru">
          {back}
        </div>
        <RateButtons
          card={card}
          onRate={(g) => {
            onRate(g);
            onNext();
          }}
        />
      </>
    );
  }
  return (
    <>
      <button type="button" className="card task study-front" onClick={() => setOpen(true)}>
        <TPrompt k={mode === 'be-ru' ? 'task.meaning' : 'task.say'} />
        <span className="task-word">{mode === 'be-ru' ? <LearnWord word={item.hit.lemma} stress={item.hit.s} /> : <span lang="ru">{item.ru.join(', ')}</span>}</span>
        <span className="muted">
          <T k={item.hit.pos === '?' ? 'card.posUnknown' : `drill.pos.${item.hit.pos}`} />
        </span>
        {mode === 'be-ru' && item.hit.info?.also && (
          <span className="muted">
            <T k="study.namesake" />
          </span>
        )}
      </button>
      <button type="button" className="btn btn-primary btn-block" onClick={() => setOpen(true)}>
        <T k="study.show" />
      </button>
    </>
  );
}

/** Результат выбора или ввода и кнопка «Далей». */
function Sheet({ ok, text, children, onNext }: { ok: boolean; text: string; children?: ReactNode; onNext: () => void }) {
  useKeys((e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    onNext();
  });
  return (
    <div className={`sheet ${ok ? 'ok' : 'bad'}`} role="dialog" aria-labelledby="sheet-title" aria-describedby="sheet-text">
      <div className="sheet-in">
        <div className="sheet-head">
          <span className="sheet-icon">{ok ? <Icon.check /> : <Icon.close />}</span>
          <div id="sheet-text" style={{ minWidth: 0 }}>
            <h3 id="sheet-title">
              <T k={text} />
            </h3>
            {children}
          </div>
        </div>
        <button ref={takeFocus} type="button" className={`btn btn-block ${ok ? 'btn-ok' : 'btn-bad'}`} onClick={onNext}>
          <T k="common.next" />
        </button>
      </div>
    </div>
  );
}

function Choice({ item, back, onRate, onNext, pool, seed }: CardProps & { pool: ChoiceWord[]; seed: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const { options, answer } = useMemo(
    () => choicesFor({ id: item.hit.card, be: item.hit.lemma, ru: item.ru, pos: item.hit.pos, themes: item.hit.info?.themes }, pool, rng(seed)),
    // варианты собираются один раз на карточку
    [item, pool, seed],
  );
  const pick = (i: number) => {
    if (sel !== null) return;
    setSel(i);
    onRate(i === answer ? 3 : 1);
  };
  return (
    <>
      <div className="card task">
        <TPrompt k="task.meaning" />
        <div className="task-word">
          <LearnWord word={item.hit.lemma} stress={item.hit.s} />
        </div>
        <Options items={options.map((o) => <span lang="ru">{o}</span>)} sel={sel} setSel={pick} locked={sel !== null} answer={answer} />
      </div>
      {sel !== null && (
        <>
          <div className="card task study-more">{back}</div>
          <Sheet ok={sel === answer} text={sel === answer ? 'lesson.correct' : 'lesson.wrong'} onNext={onNext} />
        </>
      )}
    </>
  );
}

function Input({ item, back, onRate, onNext }: CardProps) {
  const { lang } = useT();
  const [value, setValue] = useState('');
  const [verdict, setVerdict] = useState<'correct' | 'typo' | 'wrong' | 'unknown' | null>(null);
  const [other, setOther] = useState<Hit | null>(null);
  const [same, setSame] = useState<Hit[]>([]);
  useEffect(() => {
    let alive = true;
    dict.same(item.hit.id).then(
      (h) => alive && setSame(h),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [item]);
  const give = (v: 'correct' | 'typo' | 'wrong' | 'unknown') => {
    setVerdict(v);
    setOther(null);
    onRate(v === 'correct' ? 3 : v === 'typo' ? 2 : 1);
  };
  const busy = useRef(false);
  const check = async () => {
    if (busy.current) return;
    const r = checkAnswer(value, [item.hit.lemma], { allowTypo: true });
    // другое слово с тем же переводом — не ошибка: просим вспомнить ещё одно
    const twin = r.verdict === 'correct' ? undefined : same.find((h) => searchKey(h.lemma) === searchKey(value));
    if (twin) {
      setOther(twin);
      setValue('');
      return;
    }
    busy.current = true;
    const hits = r.verdict === 'typo' ? await dict.lookup(value.trim()).catch((): Hit[] => []) : [];
    give(isAnotherWord(hits.map((h) => h.lemma), item.hit.lemma) ? 'wrong' : r.verdict);
  };
  const locked = verdict !== null;
  return (
    <>
      <div className="card task">
        <TPrompt k="task.write" />
        <div className="task-word" lang="ru">
          {item.ru.join(', ')}
        </div>
        <span className="muted">
          <T k={item.hit.pos === '?' ? 'card.posUnknown' : `drill.pos.${item.hit.pos}`} />
        </span>
        <LetterField value={value} setValue={setValue} locked={locked} lang={lang} />
        {other && (
          <p className="hint" role="status" style={{ margin: '10px 0 0' }}>
            <TWith k="study.other" parts={{ w: <LearnWord word={other.lemma} stress={other.s} /> }} />
          </p>
        )}
      </div>
      <CheckButton ready={value.trim().length > 0} locked={locked} onCheck={() => void check()} />
      {!locked && (
        <button type="button" className="btn btn-ghost btn-block" onClick={() => give('unknown')}>
          <T k="lesson.dontKnow" />
        </button>
      )}
      {verdict && (
        <>
          <div className="card task study-more">{back}</div>
          <Sheet
            ok={verdict === 'correct' || verdict === 'typo'}
            text={verdict === 'unknown' ? 'lesson.dontKnowMsg' : verdict === 'correct' ? 'lesson.correct' : verdict === 'typo' ? 'lesson.typo' : 'lesson.wrong'}
            onNext={onNext}
          >
            {verdict !== 'correct' && (
              <div>
                <TWith k="lesson.answer" parts={{ a: <LearnWord word={item.hit.lemma} stress={item.hit.s} /> }} />
              </div>
            )}
            {verdict === 'wrong' && <MaybeRight typed={value} target={item.hit.lemma} />}
          </Sheet>
        </>
      )}
    </>
  );
}

interface Done {
  accuracy: number;
  xp: number;
  newWords: number;
}

function Run({ deck, plan, onAgain }: { deck: string; plan: Plan; onAgain: () => void }) {
  const { t } = useT();
  const { settings } = useSettings();
  const [steps, setSteps] = useState(plan.steps);
  const [passed, setPassed] = useState(0);
  const [forms, setForms] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const cards = useRef(new Map(plan.cards));
  const repeats = useRef(new Map<string, number>());
  /** Первая оценка каждого слова — по ней точность. */
  const first = useRef(new Map<string, Rating>());
  const fresh = useRef(0);
  const started = useRef(Date.now());
  const closed = useRef(false);
  const [seed] = useState(() => Date.now() >>> 0);

  const totals = useCallback(() => {
    const all = [...first.current.values()];
    return { correct: all.filter((g) => g >= 3).length, score: all.reduce((n, g) => n + (g >= 3 ? 1 : g === 2 ? 0.5 : 0), 0), n: all.length };
  }, []);
  // вышли раньше конца — ответы уже сохранены, остаётся засчитать время и очки
  useEffect(
    () => () => {
      const s = totals();
      if (!closed.current && s.n) {
        closed.current = true;
        void finishStudy({ startedAt: started.current, words: s.n, correct: s.correct, newWords: fresh.current, done: false });
      }
    },
    [totals],
  );

  const cur = steps[0];
  const back = deck === 'today' || deck === 'due' ? 'study' : `study/${deck}`;

  if (done) {
    const words = [...first.current.keys()];
    return (
      <div className="lesson stack study-done">
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
          <Busel mood="celebrate" size={120} />
          <h1>
            <T k="review.sessionDone" />
          </h1>
          <Confetti />
          <Stars accuracy={done.accuracy} />
          <ResultCards accuracy={done.accuracy} xp={done.xp} third={{ n: done.newWords, label: <T k="lesson.newWords" /> }} />
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={onAgain}>
              <T k="home.continue" />
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => go(back)}>
              <T k="common.back" />
            </button>
          </div>
        </div>
        <section className="card dw-group">
          <h2>
            <T k="study.sessionWords" />
          </h2>
          {words.map((id) => (
            <WordRow key={id} hit={plan.items.get(id)!.hit} status={statusOf(cards.current.get(id))} />
          ))}
        </section>
      </div>
    );
  }
  if (!cur) return null;
  const item = plan.items.get(cur.id)!;
  const card = cards.current.get(cur.id) ?? newCard(cur.id);

  const onRate = (g: Rating) => {
    const r = rate(cards.current.get(cur.id), cur.id, g);
    cards.current.set(cur.id, r.card);
    if (!first.current.has(cur.id)) first.current.set(cur.id, g);
    if (r.isNew) fresh.current++;
    void saveRating(r, g, plan.mode);
    if (plan.mode === 'choice' || plan.mode === 'input') {
      if (settings.sound) playSound(g === 1 ? 'bad' : 'ok');
      if (g === 1 && settings.vibration) vibrate();
    }
  };
  const onNext = () => {
    const now = cards.current.get(cur.id);
    let rest = steps.slice(1);
    if (now && now.state !== 'new') {
      if (cur.kind === 'intro') rest = rest.filter((s) => s.id !== cur.id); // «ужо ведаю» — спрашивать не нужно
      else {
        const n = repeats.current.get(cur.id) ?? 0;
        const next = comeBack(rest, cur.id, now, n);
        if (next.length > rest.length) repeats.current.set(cur.id, n + 1);
        rest = next;
      }
    }
    rest = spread(rest, cur.id);
    setPassed(passed + 1);
    setSteps(rest);
    window.scrollTo(0, 0);
    if (!rest.length) {
      closed.current = true;
      const s = totals();
      if (settings.sound) playSound('done');
      void finishStudy({ startedAt: started.current, words: s.n, correct: s.correct, newWords: fresh.current, done: true }).then((r) =>
        setDone({ accuracy: s.n ? Math.round((s.score / s.n) * 100) : 100, xp: r.xp, newWords: fresh.current }),
      );
    }
  };
  const props: CardProps = { item, card, onRate, onNext, back: <WordBack item={item} forms={forms} setForms={setForms} /> };
  const pct = Math.round((passed / (passed + steps.length)) * 100);
  const locked = plan.mode === 'choice' || plan.mode === 'input';
  return (
    <div className={`lesson study-run${locked ? ' has-sheet' : ''}`}>
      <div className="lesson-top">
        <button type="button" className="btn btn-ghost icon-btn" aria-label={t('common.close')} onClick={() => go(back)}>
          <span style={{ width: 24, height: 24, display: 'inline-flex' }}>
            <Icon.close />
          </span>
        </button>
        <div className="progress" role="progressbar" aria-label={t('lesson.progress', { i: passed + 1, n: passed + steps.length })} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <span className="muted study-left">{steps.length}</span>
      </div>
      <h1 className="session-title muted">
        <DeckName id={deck} />
      </h1>
      <div key={passed} ref={focusTask} role="group" tabIndex={-1} className="task-anim">
        {cur.kind === 'intro' ? (
          <Intro {...props} />
        ) : plan.mode === 'choice' ? (
          <Choice {...props} pool={plan.pool} seed={seed + passed} />
        ) : plan.mode === 'input' ? (
          <Input {...props} />
        ) : (
          <Flip {...props} mode={plan.mode} />
        )}
      </div>
    </div>
  );
}

export function StudyRun({ deck }: { deck: string }) {
  const { settings } = useSettings();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState(false);
  const [run, setRun] = useState(0);
  const perDay = settings.newWordsPerDay;
  useEffect(() => {
    let alive = true;
    makePlan(deck, perDay).then(
      (p) => alive && setPlan(p),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
    // лимит новых слов берётся один раз, в начале занятия
  }, [deck, run]);
  if (plan?.steps.length) {
    return (
      <Run
        key={run}
        deck={deck}
        plan={plan}
        onAgain={() => {
          setPlan(null);
          setRun(run + 1);
        }}
      />
    );
  }
  if (!plan && !error) {
    return (
      <div className="lesson">
        <p className="muted dict-wait" role="status">
          <span className="dict-spin" aria-hidden="true" />
          <T k="dict.loading" />
        </p>
      </div>
    );
  }
  return (
    <div className="lesson empty">
      <Busel mood={error ? 'sad' : 'happy'} size={110} />
      <p>
        <T k={error ? 'dict.error' : 'review.allDone'} />
      </p>
      <a className="btn btn-primary" href="#/study">
        <T k="study.title" />
      </a>
    </div>
  );
}
