/** Основные виды заданий: знакомство со словом, выбор, ввод, пары, сборка фразы, вставка, ударение, упражнения. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Task } from '../../../core/course/generate.ts';
import { checkBuild, isSpacingGap, isPunctGap, spacingSpan, spacingVariantBt } from '../../../core/course/generate.ts';
import type { Bi, CourseWord } from '../../../core/course/types.ts';
import { checkAnswer } from '../../../core/answer/check.ts';
import type { Hit } from '../../../core/dictionary/engine.ts';
import { isVowel } from '../../../core/text/normalize.ts';
import { dict } from '../../dict/client.ts';
import { T, TPrompt, TWith, translate } from '../../i18n/i18n.tsx';
import { PassageFold } from '../../ui/Passage.tsx';
import { Be } from '../../ui/Rich.tsx';
import { isNext } from '../../ui/focus.ts';
import { LearnWord } from '../../ui/Word.tsx';
import { MaybeRight } from '../../ui/WordParts.tsx';
import { BiPrompt, CheckButton, LetterField, Meaning, Options, Ru, Translation, expectedNode, optionNode, type Lang, type ViewProps } from './common.tsx';

/** Неразрывный пробел: пустой пропуск («без знака») сохраняет высоту строки. */
const NBSP = String.fromCharCode(0xa0);
/** Названия знаков для экранного диктора (§ 110). */
const PUNCT_NAME: Record<string, string> = { ',': 'comma', '.': 'period', ';': 'semicolon', ':': 'colon', '—': 'dash', '?': 'question', '!': 'exclamation' };

export function IntroView({ task, lang, onNext }: { task: Extract<Task, { kind: 'intro' }>; lang: Lang; onNext: () => void }) {
  const w = task.word;
  useEffect(() => {
    const on = (e: KeyboardEvent) => void (isNext(e) && onNext());
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onNext]);
  return (
    <>
      <div className="card task tap-ok intro">
        <span className="chip chip-new">
          <T k="task.intro" lang={lang} />
        </span>
        <div className="task-word">
          <Be v={w.be} className="learn-word" {...(w.homograph ? { stress: true } : {})} />
        </div>
        <div className="tr big">
          <Ru>{w.ru.join(', ')}</Ru>
        </div>
        {w.note && (
          <p className="note">
            <Be v={lang === 'ru' ? w.note.ru : w.note.be} lang={lang} />
          </p>
        )}
      </div>
      <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={onNext}>
        <T k="common.next" />
      </button>
    </>
  );
}

export function ChoiceView({ task, lang, locked, onAnswer }: ViewProps<'choice'>) {
  const [sel, setSel] = useState<number | null>(null);
  const beRu = task.mode === 'be-ru';
  const check = () => sel !== null && onAnswer({ verdict: sel === task.answer ? 'correct' : 'wrong', expected: expectedNode(task, lang) });
  return (
    <>
      <div className="card task">
        <TPrompt k={beRu ? 'task.meaning' : 'task.say'} lang={lang} />
        <div className="task-word">{beRu ? <Be v={task.word.be} className="learn-word" {...(task.word.homograph ? { stress: true } : {})} /> : <Ru>{task.word.ru[0]}</Ru>}</div>
        <Options items={task.options.map((o) => optionNode(o, lang))} sel={sel} setSel={setSel} locked={locked} answer={task.answer} />
      </div>
      <CheckButton ready={sel !== null} locked={locked} onCheck={check} />
    </>
  );
}

export function InputView({ task, lang, locked, onAnswer }: ViewProps<'input'>) {
  const [input, setInput] = useState('');
  const [twin, setTwin] = useState<Hit | null>(null);
  const busy = useRef(false);
  const check = async () => {
    if (!input.trim() || busy.current) return;
    const r = checkAnswer(input, task.accepted);
    if (r.verdict === 'wrong') {
      // другое слово с тем же переводом — не ошибка: просим вспомнить ещё одно; словарь ждём недолго
      busy.current = true;
      const wait = new Promise<undefined>((ok) => setTimeout(ok, 1500));
      const also = await Promise.race([dict.alsoMeans(input, task.word.ru[0]!).catch(() => undefined), wait]);
      busy.current = false;
      if (also) {
        setTwin(also);
        setInput('');
        return;
      }
    }
    setTwin(null);
    // верно, но другим словом: «ма́тка» вместо «ма́ці» — засчитываем и напоминаем, какое слово учит курс
    const other = r.verdict === 'correct' && checkAnswer(input, [task.word.be.t, ...task.word.alt]).verdict !== 'correct';
    const note =
      r.verdict === 'wrong' ? (
        <MaybeRight typed={input} target={task.word.be.t} lang={lang} />
      ) : other ? (
        <TWith k="lesson.alsoRight" parts={{ w: <Be v={task.word.be} className="learn-word" /> }} lang={lang} />
      ) : undefined;
    onAnswer({ verdict: r.verdict, expected: expectedNode(task, lang), ...(r.rule ? { rule: r.rule } : {}), note });
  };
  return (
    <>
      <div className="card task">
        <TPrompt k="task.write" lang={lang} />
        <div className="task-word">
          <Ru>{task.word.ru[0]}</Ru>
        </div>
        <LetterField value={input} setValue={setInput} locked={locked} lang={lang} />
        {twin && !locked && (
          <p className="hint" role="status" style={{ margin: '10px 0 0' }}>
            <TWith k="study.other" parts={{ w: <LearnWord word={twin.lemma} stress={twin.s} /> }} lang={lang} />
          </p>
        )}
      </div>
      <CheckButton ready={!!input.trim()} locked={locked} onCheck={() => void check()} />
    </>
  );
}

export function PairsView({ task, lang, locked, onAnswer }: ViewProps<'pairs'>) {
  const [left] = useState(() => [...task.words].sort(() => Math.random() - 0.5));
  const [right] = useState(() => [...task.words].sort(() => Math.random() - 0.5));
  const [selL, setSelL] = useState<string | null>(null);
  const [selR, setSelR] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [bad, setBad] = useState<[string, string] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  useEffect(() => {
    if (!selL || !selR) return;
    if (selL === selR) {
      const next = new Set(done).add(selL);
      setDone(next);
      setSelL(null);
      setSelR(null);
      if (next.size === task.words.length) onAnswer(mistakes > 0 ? { verdict: 'typo', msg: 'lesson.pairsMistakes' } : { verdict: 'correct' });
    } else {
      setBad([selL, selR]);
      setMistakes((m) => m + 1);
      const t = setTimeout(() => {
        setBad(null);
        setSelL(null);
        setSelR(null);
      }, 650);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selL, selR]);
  const cls = (w: CourseWord, side: 'l' | 'r') => {
    if (done.has(w.id)) return 'opt ok';
    if (bad && bad[side === 'l' ? 0 : 1] === w.id) return 'opt bad';
    return (side === 'l' ? selL : selR) === w.id ? 'opt sel' : 'opt';
  };
  return (
    <div className="card task">
      <TPrompt k="task.pairs" lang={lang} />
      <div className="pairs">
        <div className="options">
          {left.map((w) => (
            <button key={w.id} type="button" aria-pressed={selL === w.id} className={cls(w, 'l')} disabled={locked || done.has(w.id) || !!bad} onClick={() => setSelL(w.id)}>
              <span className="opt-t">
                <Be v={w.be} {...(w.homograph ? { stress: true } : {})} />
              </span>
            </button>
          ))}
        </div>
        <div className="options">
          {right.map((w) => (
            <button key={w.id} type="button" aria-pressed={selR === w.id} className={cls(w, 'r')} disabled={locked || done.has(w.id) || !!bad} onClick={() => setSelR(w.id)}>
              <span className="opt-t">
                <Ru>{w.ru[0]}</Ru>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BuildView({ task, lang, locked, onAnswer }: ViewProps<'build'>) {
  const [chosen, setChosen] = useState<number[]>([]);
  const check = () => {
    const v = checkBuild(chosen.map((i) => task.tiles[i]!.t), task.word);
    const expected = expectedNode(task, lang);
    onAnswer({
      verdict: v === 'wrong' ? 'wrong' : 'correct',
      expected,
      ...(v === 'order'
        ? {
            msg: 'lesson.otherOrder',
            note: (
              <>
                <T k="lesson.usualOrder" lang={lang} /> {expected}
              </>
            ),
          }
        : v === 'synonym'
          ? { note: <TWith k="lesson.alsoRight" parts={{ w: expected }} lang={lang} /> }
          : {}),
    });
  };
  return (
    <>
      <div className="card task">
        <TPrompt k="task.build" lang={lang} />
        <div className="task-word">
          <Ru>{task.word.ru[0]}</Ru>
        </div>
        <div className="build-line" aria-live="polite">
          {chosen.map((i) => (
            <button key={i} type="button" className="tile" disabled={locked} onClick={() => setChosen(chosen.filter((x) => x !== i))}>
              <Be v={task.tiles[i]!} />
            </button>
          ))}
        </div>
        <div className="build-bank">
          {task.tiles.map((b, i) => (
            <button key={i} type="button" className="tile" disabled={locked || chosen.includes(i)} onClick={() => setChosen([...chosen, i])}>
              <Be v={b} />
            </button>
          ))}
        </div>
      </div>
      <CheckButton ready={chosen.length > 0} locked={locked} onCheck={check} />
    </>
  );
}

export function GapView({ task, lang, locked, onAnswer }: ViewProps<'gap'>) {
  const [sel, setSel] = useState<number | null>(null);
  const g = task.gap;
  // «разам, асобна ці праз злучок»: пропуск закрывает слова целиком, варианты — написания («уперад», «у перад»)
  const spacing = isSpacingGap(task.options);
  // знак препинания (§ 110): «без знака» — словами (прочерк спутали бы с працяжнікам), перевод — после ответа
  const punct = isPunctGap(task.options);
  const span = spacing ? spacingSpan(g.text.t, g.at) : g.at;
  const label = (o: string): ReactNode => (spacing ? <Be v={spacingVariantBt(g.text, g.at, o)} /> : o === '' ? (punct ? NBSP : '—') : o);
  // пока ничего не выбрано — пустая клетка; «?» здесь спутали бы с пытальнікам среди вариантов
  const shown = locked ? label(task.options[task.answer]!) : sel === null ? (punct ? NBSP : '?') : label(task.options[sel]!);
  const check = () => sel !== null && onAnswer({ verdict: sel === task.answer ? 'correct' : 'wrong', expected: expectedNode(task, lang), rule: g.rule });
  return (
    <>
      <div className="card task">
        <TPrompt k={spacing ? 'task.gapSpacing' : punct ? 'task.gapPunct' : 'task.gap'} lang={lang} />
        <div className="task-word">
          <Be v={g.text} className="learn-word" gap={{ at: span, content: shown }} />
        </div>
        {(!punct || locked) && <Translation text={g.ru} lang={lang} />}
        <Options
          items={task.options.map((o) =>
            punct && o === '' ? (
              <span className="opt-spelling">
                <T k="lesson.noMark" lang={lang} />
              </span>
            ) : (
              <span lang="be" className={spacing ? 'opt-spelling' : 'opt-letter'} aria-label={!spacing && o === '' ? translate(lang, 'lesson.noLetter') : punct ? translate(lang, `punct.${PUNCT_NAME[o]}`) : undefined}>
                {label(o)}
              </span>
            ),
          )}
          sel={sel}
          setSel={setSel}
          locked={locked}
          answer={task.answer}
          wide
        />
      </div>
      <CheckButton ready={sel !== null} locked={locked} onCheck={check} />
    </>
  );
}

export function StressView({ task, lang, locked, onAnswer }: ViewProps<'stress'>) {
  const [sel, setSel] = useState<number | null>(null);
  const t = task.word.be.t;
  const check = () => sel !== null && onAnswer({ verdict: sel === task.answer ? 'correct' : 'wrong', expected: expectedNode(task, lang) });
  return (
    <>
      <div className="card task">
        <TPrompt k="task.stress" lang={lang} />
        <div className="stress-word" lang="be">
          {[...t].map((ch, i) =>
            isVowel(ch) ? (
              <button
                key={i}
                type="button"
                className={`sv-btn${locked ? (i === task.answer ? ' ok' : i === sel ? ' bad' : '') : i === sel ? ' sel' : ''}`}
                aria-pressed={sel === i}
                disabled={locked}
                onClick={() => setSel(i)}
              >
                {ch}
              </button>
            ) : (
              <span key={i}>{ch}</span>
            ),
          )}
        </div>
        {task.word.homograph ? (
          <div className="tr">
            <Ru>{task.word.ru[0]}</Ru>
          </div>
        ) : (
          <Translation text={task.word.ru[0]} lang={lang} />
        )}
      </div>
      <CheckButton ready={sel !== null} locked={locked} onCheck={check} />
    </>
  );
}

/** Короткие варианты (буква, число, одно слово) — в ряд; правила, примеры и названия — столбиком. */
const isShort = (t: Extract<Task, { kind: 'drill' }>) => !t.options.some((o) => o.key || o.bi || o.be?.t.includes(' ')) && t.drill !== 'example';

/** «Лишняе слова»: чем связаны остальные. */
function OddNote({ v, lang }: { v: Bi; lang: Lang }) {
  return (
    <>
      <T k="task.oddRest" lang={lang} /> <Be v={v[lang]} lang={lang} />
    </>
  );
}

export function DrillView({ task, lang, locked, onAnswer }: ViewProps<'drill'>) {
  const [sel, setSel] = useState<number | null>(null);
  const check = () => sel !== null && onAnswer({ verdict: sel === task.answer ? 'correct' : 'wrong', expected: expectedNode(task, lang), ...(task.note ? { note: <OddNote v={task.note} lang={lang} /> } : {}) });
  return (
    <>
      <div className="card task">
        {task.passage && <PassageFold text={task.passage} lang={lang} />}
        {task.q ? <BiPrompt v={task.q} lang={lang} /> : <TPrompt k={task.prompt} params={task.params} lang={lang} />}
        {task.sign && (
          <div className={task.drill === 'emoji' ? 'task-pic' : 'task-word'} {...(task.drill === 'emoji' ? { 'aria-hidden': true } : { lang: 'be' })}>
            {task.sign}
          </div>
        )}
        {task.title && (
          <div className="task-title">
            <Be v={task.title[lang]} lang={lang} />
          </div>
        )}
        {task.target && (
          <div className="task-word">
            <Be
              v={task.target}
              className="learn-word"
              {...(task.forceStress && !task.gap ? { stress: true } : {})}
              {...(task.mark ? { mark: task.mark } : {})}
              {...(task.gap ? { gap: { at: task.gap, content: locked ? task.options[task.answer]!.text : sel === null ? '?' : task.options[sel]!.text } } : {})}
            />
          </div>
        )}
        {task.hint && (
          <div className="hint-word muted">
            (<Be v={task.hint} {...(task.forceStress ? { stress: true } : {})} />)
          </div>
        )}
        {task.showRu ? <Meaning text={task.ru} /> : <Translation text={task.ru} lang={lang} />}
        <Options items={task.options.map((o) => optionNode(o, lang))} sel={sel} setSel={setSel} locked={locked} answer={task.answer} wide={isShort(task)} />
      </div>
      <CheckButton ready={sel !== null} locked={locked} onCheck={check} />
    </>
  );
}
