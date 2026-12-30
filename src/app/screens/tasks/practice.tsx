/**
 * Экраны дополнительных видов: деление на склады и части, коски, сборка по порядку, группы, пары, таблица,
 * ввод формы, «знайдзі і выпраў памылку». Ответ проверяют функции из core — здесь только показ.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { checkOrder } from '../../../core/course/practice.ts';
import { checkAnswer } from '../../../core/answer/check.ts';
import { searchKey } from '../../../core/text/normalize.ts';
import type { Bt } from '../../../core/course/types.ts';
import { loadPractice, useData } from '../../data/course.ts';
import { T, TPrompt, translate } from '../../i18n/i18n.tsx';
import { Be } from '../../ui/Rich.tsx';
import { BiPrompt, CheckButton, LetterField, Meaning, Ru, Translation, expectedNode, useDigits, type Result, type ViewProps } from './common.tsx';

const TAPS_PROMPT = { syll: 'task.syll', parts: 'task.parts', prefix: 'task.prefix', compound: 'task.compound', pretonic: 'task.pretonic', comma: 'task.comma', proof: 'task.proof' } as const;
/** Режимы, где каждое нажатие ставит границу перед буквой. */
const CUTS = new Set(['syll', 'parts', 'prefix', 'compound']);

/** Нажимаем на буквы (границы частей, гласный) или на слова (коски, ошибки). */
export function TapsView({ task, lang, locked, onAnswer }: ViewProps<'taps'>) {
  const [sel, setSel] = useState<ReadonlySet<number>>(new Set());
  const single = task.mode === 'prefix' || task.mode === 'compound' || task.mode === 'pretonic';
  const cuts = CUTS.has(task.mode);
  const words = task.mode === 'comma' || task.mode === 'proof';
  const toggle = (i: number) => {
    const next = new Set(single ? [] : sel);
    if (sel.has(i)) next.delete(i);
    else next.add(i);
    setSel(next);
  };
  const right = new Set(task.answer);
  const ok = sel.size === right.size && [...sel].every((i) => right.has(i));
  const check = () => {
    const expected = expectedNode(task, lang);
    // «знайдзі ўсе памылкі»: правило — той ошибки, которую не нашли; если лишь нажали лишнее, правила нет
    const missed = task.answer.findIndex((i) => !sel.has(i));
    const rule = task.rules?.[ok ? 0 : missed];
    onAnswer({
      verdict: ok ? 'correct' : 'wrong',
      expected,
      ...(rule ? { rule } : {}),
      ...(ok && task.mode === 'proof' ? { note: <><T k="task.proofRight" lang={lang} /> {expected}</> } : {}),
    });
  };
  const cls = (i: number) => {
    if (locked) return right.has(i) ? ' ok' : sel.has(i) ? ' bad' : '';
    return sel.has(i) ? ' sel' : '';
  };
  return (
    <>
      <div className="card task">
        <TPrompt k={TAPS_PROMPT[task.mode]} params={{ n: task.n ?? 0 }} lang={lang} />
        <div className={words ? 'tap-line' : `tap-word${cuts ? ' tap-cuts' : ''}`} lang="be" role="group">
          {task.cells.map((c, i) => (
            <TapCell key={i} v={c} can={task.can[i]!} cut={cuts} cls={cls(i)} on={sel.has(i)} locked={locked} showStress={task.mode === 'pretonic'} comma={task.mode === 'comma'} onTap={() => toggle(i)} />
          ))}
        </div>
        {words ? <Meaning text={task.ru} /> : <Translation text={task.ru} lang={lang} />}
      </div>
      <CheckButton ready={sel.size > 0} locked={locked} onCheck={check} />
    </>
  );
}

function TapCell({ v, can, cut, cls, on, locked, showStress, comma, onTap }: { v: Bt; can: boolean; cut: boolean; cls: string; on: boolean; locked: boolean; showStress: boolean; comma: boolean; onTap: () => void }) {
  const body: ReactNode = <Be v={v} {...(showStress ? { stress: true } : {})} />;
  if (!can) return <span className="tap-fixed">{body}</span>;
  return (
    <button type="button" className={`tap${cut ? ' tap-cut' : ''}${cls}`} aria-pressed={on} disabled={locked} onClick={onTap}>
      {body}
      {comma && on && <b className="tap-comma">,</b>}
    </button>
  );
}

const ORDER_PROMPT = { be: 'task.toBe', ru: 'task.toRu', scheme: 'task.scheme', parts: 'task.wordBuild' } as const;

/** Собрать предложение или слово из плиток. */
export function OrderView({ task, lang, locked, onAnswer }: ViewProps<'order'>) {
  const [chosen, setChosen] = useState<number[]>([]);
  const text = (i: number) => task.tiles[i]!.be?.t ?? task.tiles[i]!.ru ?? '';
  const check = () => {
    const got = chosen.map(text);
    const v = checkOrder(got, task.answer, task.mode === 'be' || task.mode === 'ru');
    const expected = expectedNode(task, lang);
    onAnswer({
      verdict: v === 'wrong' ? 'wrong' : 'correct',
      expected,
      ...(v === 'other'
        ? {
            msg: 'lesson.otherOrder',
            note: (
              <>
                <T k="lesson.usualOrder" lang={lang} /> {expected}
              </>
            ),
          }
        : {}),
    });
  };
  const tile = (i: number) => {
    const t = task.tiles[i]!;
    return t.be ? <Be v={t.be} /> : <Ru>{t.ru}</Ru>;
  };
  return (
    <>
      <div className="card task">
        <TPrompt k={ORDER_PROMPT[task.mode]} lang={lang} />
        {task.slots && (
          <div className="scheme" role="group" aria-label={translate(lang, 'task.schemeLabel')}>
            {task.slots.map((p, i) => (
              <span key={i} className={`chip scheme-${p}`}>
                <T k={`drill.part.${p}`} lang={lang} />
              </span>
            ))}
          </div>
        )}
        <div className={task.mode === 'parts' ? 'task-word' : 'task-sentence'}>{task.source.be ? <Be v={task.source.be} className="learn-word" /> : <Ru>{task.source.ru}</Ru>}</div>
        <div className={`build-line${task.mode === 'parts' ? ' joined' : ''}`} aria-live="polite">
          {chosen.map((i) => (
            <button key={i} type="button" className="tile" disabled={locked} onClick={() => setChosen(chosen.filter((x) => x !== i))}>
              {tile(i)}
            </button>
          ))}
        </div>
        <div className="build-bank">
          {task.tiles.map((_, i) => (
            <button key={i} type="button" className="tile" disabled={locked || chosen.includes(i)} onClick={() => setChosen([...chosen, i])}>
              {tile(i)}
            </button>
          ))}
        </div>
      </div>
      <CheckButton ready={chosen.length > 0} locked={locked} onCheck={check} />
    </>
  );
}

/** «Раскладзі па групах»: слова по одному, поставленное можно забрать назад; проверка — когда разложены все. */
export function SortView({ task, lang, locked, onAnswer }: ViewProps<'sort'>) {
  const [placed, setPlaced] = useState<Array<{ i: number; c: number }>>([]);
  const waiting = task.show.filter((i) => !placed.some((p) => p.i === i));
  const cur = waiting[0];
  const put = (c: number) => {
    if (cur !== undefined && !locked) setPlaced([...placed, { i: cur, c }]);
  };
  useDigits(task.item.cols.length, locked || cur === undefined, put);
  const items = task.item.items;
  const check = () => {
    const wrong = placed.filter((p) => items[p.i]!.c !== p.c).length;
    const almost = wrong === 1 && placed.length >= 6;
    onAnswer({ verdict: wrong === 0 ? 'correct' : almost ? 'typo' : 'wrong', expected: expectedNode(task, lang), ...(almost ? { msg: 'lesson.oneMistake' } : {}) });
  };
  const node = (i: number) => <Be v={items[i]!.v} {...(items[i]!.at ? { mark: items[i]!.at! } : {})} {...(task.item.hideStress && !locked ? { stress: false } : {})} />;
  // после проверки слова стоят на своих местах: ошибочные — красным
  const inCol = (c: number) => (locked ? task.show.filter((i) => items[i]!.c === c).map((i) => ({ i, bad: placed.some((p) => p.i === i && p.c !== c) || !placed.some((p) => p.i === i) })) : placed.filter((p) => p.c === c).map((p) => ({ i: p.i, bad: false })));
  return (
    <>
      <div className="card task">
        <BiPrompt v={task.item.q} lang={lang} />
        {!locked && (
          <div className="sort-now" aria-live="polite">
            {cur !== undefined ? (
              <span key={cur} className="task-word">
                {node(cur)}
              </span>
            ) : (
              <span className="muted">
                <T k="task.sortDone" lang={lang} />
              </span>
            )}
          </div>
        )}
        <div className="sort-cols" style={{ gridTemplateColumns: `repeat(${task.item.cols.length}, minmax(0, 1fr))` }}>
          {task.item.cols.map((col, c) => (
            <div key={c} className="sort-col">
              <button type="button" className="opt sort-head" disabled={locked || cur === undefined} onClick={() => put(c)}>
                <span className="opt-t">
                  <Be v={col[lang]} lang={lang} />
                </span>
              </button>
              <div className="sort-list">
                {inCol(c).map(({ i, bad }) => (
                  <button
                    key={i}
                    type="button"
                    className={`tile sort-tile${locked ? (bad ? ' bad' : ' ok') : ''}`}
                    disabled={locked}
                    title={locked ? undefined : translate(lang, 'task.sortBack')}
                    onClick={() => setPlaced(placed.filter((p) => p.i !== i))}
                  >
                    {node(i)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {!locked && cur !== undefined && (
          <div className="muted sort-left">
            <T k="task.sortLeft" params={{ n: waiting.length }} lang={lang} />
          </div>
        )}
      </div>
      <CheckButton ready={cur === undefined} locked={locked} onCheck={check} />
    </>
  );
}

/** Пары «беларусское — беларусское»: антонимы, термины и примеры. */
export function MatchView({ task, lang, locked, onAnswer }: ViewProps<'match'>) {
  const idx = useMemo(() => task.pairs.map((_, i) => i), [task]);
  const [left] = useState(() => [...idx].sort(() => Math.random() - 0.5));
  const [right] = useState(() => [...idx].sort(() => Math.random() - 0.5));
  const [selL, setSelL] = useState<number | null>(null);
  const [selR, setSelR] = useState<number | null>(null);
  /** Что с чем соединено: слева → справа. */
  const [done, setDone] = useState<ReadonlyMap<number, number>>(new Map());
  const [bad, setBad] = useState<[number, number] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  useEffect(() => {
    if (selL === null || selR === null) return;
    // одинаковый текст справа у двух пар — подходит любая из них
    if (task.pairs[selL]![1].t === task.pairs[selR]![1].t) {
      const next = new Map(done).set(selL, selR);
      setDone(next);
      setSelL(null);
      setSelR(null);
      if (next.size === task.pairs.length) onAnswer(mistakes > 0 ? { verdict: 'typo', msg: 'lesson.pairsMistakes' } : { verdict: 'correct' });
      return;
    }
    setBad([selL, selR]);
    setMistakes((m) => m + 1);
    const t = setTimeout(() => {
      setBad(null);
      setSelL(null);
      setSelR(null);
    }, 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selL, selR]);
  const doneR = new Set(done.values());
  const cls = (i: number, side: 0 | 1) => {
    if (side === 0 ? done.has(i) : doneR.has(i)) return 'opt ok';
    if (bad?.[side] === i) return 'opt bad';
    return (side === 0 ? selL : selR) === i ? 'opt sel' : 'opt';
  };
  const col = (list: number[], side: 0 | 1) => (
    <div className="options">
      {list.map((i) => (
        <button key={i} type="button" aria-pressed={(side === 0 ? selL : selR) === i} className={cls(i, side)} disabled={locked || !!bad || (side === 0 ? done.has(i) : doneR.has(i))} onClick={() => (side === 0 ? setSelL(i) : setSelR(i))}>
          <span className="opt-t">
            <Be v={task.pairs[i]![side]} />
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="card task">
      {task.q ? <BiPrompt v={task.q} lang={lang} /> : <TPrompt k={task.prompt ?? 'task.pairs'} lang={lang} />}
      <div className="pairs">
        {col(left, 0)}
        {col(right, 1)}
      </div>
    </div>
  );
}

/** Таблица форм: три пустые клетки, формы — на плитках. */
export function TableView({ task, lang, locked, onAnswer }: ViewProps<'table'>) {
  /** Клетка (номер строки) → плитка. */
  const [fill, setFill] = useState<ReadonlyMap<number, number>>(new Map());
  const [active, setActive] = useState<number | null>(null);
  const empty = task.blanks.filter((b) => !fill.has(b));
  const target = active !== null && !fill.has(active) ? active : (empty[0] ?? null);
  const used = new Set(fill.values());
  const put = (k: number) => {
    if (target === null || used.has(k)) return;
    setFill(new Map(fill).set(target, k));
    setActive(null);
  };
  useDigits(task.tiles.length, locked, put);
  const take = (row: number) => {
    const next = new Map(fill);
    next.delete(row);
    setFill(next);
    setActive(row);
  };
  const okAt = (row: number) => {
    const k = fill.get(row);
    return k !== undefined && task.tiles[k]!.t === task.item.rows[row]!.v.t;
  };
  const check = () => onAnswer({ verdict: task.blanks.every(okAt) ? 'correct' : 'wrong', expected: expectedNode(task, lang) });
  return (
    <>
      <div className="card task">
        <TPrompt k="task.table" lang={lang} />
        <div className="task-word">
          <Be v={task.item.base} className="learn-word" />
        </div>
        <Translation text={task.item.ru} lang={lang} />
        <table className="forms-table">
          <tbody>
            {task.item.rows.map((row, i) => {
              const blank = task.blanks.includes(i);
              const k = fill.get(i);
              return (
                <tr key={i}>
                  <th scope="row">
                    <Be v={row.l[lang]} lang={lang} />
                  </th>
                  <td>
                    {!blank ? (
                      <Be v={row.v} className="learn-word" />
                    ) : locked ? (
                      <span className={`cell ${okAt(i) ? 'ok' : 'bad'}`}>
                        <Be v={row.v} className="learn-word" />
                      </span>
                    ) : (
                      <button type="button" className={`cell${k === undefined ? ' empty' : ''}${target === i ? ' sel' : ''}`} aria-label={k === undefined ? translate(lang, 'task.tableEmpty') : undefined} onClick={() => (k === undefined ? setActive(i) : take(i))}>
                        {k === undefined ? ' ' : <Be v={task.tiles[k]!} />}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!locked && (
          <div className="build-bank">
            {task.tiles.map((b, k) => (
              <button key={k} type="button" className="tile" disabled={used.has(k)} onClick={() => put(k)}>
                <Be v={b} />
              </button>
            ))}
          </div>
        )}
      </div>
      <CheckButton ready={empty.length === 0} locked={locked} onCheck={check} />
    </>
  );
}

/** Ответ, который был верным в 1918 г.: не ошибка, а пометка. */
function useOldForms(): (input: string) => boolean {
  const { data } = useData(loadPractice, []);
  const old = useMemo(() => new Set((data?.old ?? []).map(searchKey)), [data]);
  return (input) => old.has(searchKey(input));
}

/** Проверка впечатанной формы; старая форма (1918 г.) — «почти верно» с пояснением. */
function typedResult(input: string, accepted: string[], isOld: boolean, expected: ReactNode): Result {
  const r = checkAnswer(input, accepted);
  if (r.verdict === 'wrong' && isOld) return { verdict: 'typo', msg: 'lesson.oldForm', expected };
  return { verdict: r.verdict, expected, ...(r.rule ? { rule: r.rule } : {}) };
}

/** Вписать форму слова (в предложение или отдельно) или образовать слово по образцу. */
export function TypeView({ task, lang, locked, onAnswer }: ViewProps<'type'>) {
  const [input, setInput] = useState('');
  const isOld = useOldForms();
  const check = () => input.trim() && onAnswer(typedResult(input, task.accepted, isOld(input), expectedNode(task, lang)));
  return (
    <>
      <div className="card task">
        {task.q ? <BiPrompt v={task.q} lang={lang} /> : <TPrompt k={task.prompt} lang={lang} />}
        {task.model && (
          <div className="model muted">
            <Be v={task.model[0]} /> → <Be v={task.model[1]} />
          </div>
        )}
        <div className="task-word">
          <Be v={task.target} className="learn-word" {...(task.gap ? { gap: { at: task.gap, content: input.trim() || '?' } } : {})} />
          {task.mode === 'derive' && <span aria-hidden="true"> → ?</span>}
        </div>
        {task.hint && (
          <div className="hint-word muted">
            (<Be v={task.hint} />)
          </div>
        )}
        <Meaning text={task.ru} />
        <LetterField value={input} setValue={setInput} locked={locked} lang={lang} />
      </div>
      <CheckButton ready={!!input.trim()} locked={locked} onCheck={check} />
    </>
  );
}

const PUNCT_END = /[.,!?;:]+$/;

/** Найти слово с ошибкой и написать его правильно. */
export function FixView({ task, lang, locked, onAnswer }: ViewProps<'fix'>) {
  const [sel, setSel] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const isOld = useOldForms();
  const choose = (i: number) => {
    setSel(i);
    setInput(task.cells[i]!.t.replace(PUNCT_END, ''));
  };
  const check = () => {
    if (sel === null || !input.trim()) return;
    const expected = expectedNode(task, lang);
    onAnswer(sel === task.wrong ? typedResult(input, task.accepted, isOld(input), expected) : { verdict: 'wrong', expected });
  };
  return (
    <>
      <div className="card task">
        <TPrompt k="task.fix" lang={lang} />
        <div className="tap-line" lang="be" role="group">
          {task.cells.map((c, i) => (
            <button key={i} type="button" className={`tap${locked ? (i === task.wrong ? ' ok' : i === sel ? ' bad' : '') : i === sel ? ' sel' : ''}`} aria-pressed={sel === i} disabled={locked} onClick={() => choose(i)}>
              <Be v={c} stress={false} />
            </button>
          ))}
        </div>
        <Meaning text={task.ru} />
        {sel !== null && (
          <div className="fix-field" key={sel}>
            <LetterField value={input} setValue={setInput} locked={locked} lang={lang} />
          </div>
        )}
      </div>
      <CheckButton ready={sel !== null && !!input.trim()} locked={locked} onCheck={check} />
    </>
  );
}
