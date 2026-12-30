/** Общие части экранов заданий: кнопка «Праверыць», варианты ответа, перевод, поле ввода с беларусскими буквами. */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import type { Task, ChoiceOption } from '../../../core/course/generate.ts';
import type { Bi } from '../../../core/course/types.ts';
import { letterHints, type Verdict } from '../../../core/answer/check.ts';
import { KEYS, LETTERS } from '../../../core/answer/keyboard.ts';
import { T, translate } from '../../i18n/i18n.tsx';
import { Icon } from '../../ui/Icons.tsx';
import { Be } from '../../ui/Rich.tsx';
import { useSettings } from '../../state/settings.tsx';

export type Lang = 'be' | 'ru';
export interface Result {
  verdict: Verdict;
  expected?: ReactNode;
  rule?: string;
  /** Свой текст вместо «Правільна!» / «Памылка.». */
  msg?: string;
  /** Пояснение под итогом — показывается и при верном ответе. */
  note?: ReactNode;
  /** Нажали «Ня ведаю»: считается ошибкой, но без звука ошибки и тряски. */
  gaveUp?: boolean;
}
export interface ViewProps<K extends Task['kind']> {
  task: Extract<Task, { kind: K }>;
  lang: Lang;
  locked: boolean;
  onAnswer: (r: Result) => void;
}

export function CheckButton({ ready, locked, onCheck }: { ready: boolean; locked: boolean; onCheck: () => void }) {
  useEffect(() => {
    if (locked || !ready) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && !e.defaultPrevented && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        onCheck();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [ready, locked, onCheck]);
  if (locked) return null;
  return (
    <button type="button" className="btn btn-primary btn-block" disabled={!ready} onClick={onCheck} style={{ marginTop: 16 }}>
      <T k="common.check" />
    </button>
  );
}

/** Нажатия цифр 1…n, пока задание открыто. */
export function useDigits(n: number, locked: boolean, on: (i: number) => void) {
  const live = useRef(on);
  live.current = on;
  useEffect(() => {
    if (locked) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const d = Number(e.key);
      if (d >= 1 && d <= n) live.current(d - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [locked, n]);
}

/** Стрелками — от варианта к варианту; выбор — пробелом или Enter. */
function walkOptions(e: ReactKeyboardEvent<HTMLDivElement>): void {
  const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  const all = [...e.currentTarget.querySelectorAll('button')];
  all[(all.indexOf(document.activeElement as HTMLButtonElement) + d + all.length) % all.length]?.focus();
}

/** Варианты ответа: выбор кнопкой или цифрой 1…9; после проверки — правильный зелёный, ошибочный красный. */
export function Options({ items, sel, setSel, locked, answer, wide }: { items: ReactNode[]; sel: number | null; setSel: (i: number) => void; locked: boolean; answer: number; wide?: boolean }) {
  useDigits(items.length, locked, setSel);
  return (
    <div className={wide ? 'options options-wide' : 'options'} role="radiogroup" onKeyDown={walkOptions}>
      {items.map((node, i) => {
        const state = locked ? (i === answer ? ' ok' : i === sel ? ' bad' : '') : i === sel ? ' sel' : '';
        return (
          <button key={i} type="button" role="radio" aria-checked={sel === i} className={`opt${state}`} disabled={locked} onClick={() => setSel(i)}>
            <span className="opt-n" aria-hidden="true">
              {i + 1}
            </span>
            <span className="opt-t">{node}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Ru({ children }: { children: ReactNode }) {
  return (
    <span lang="ru" className="ru-text">
      {children}
    </span>
  );
}

/** Строка из данных на языке задания; в двуязычном режиме под беларусской — мелко русская. */
export function BiPrompt({ v, lang }: { v: Bi; lang: Lang }) {
  const { settings } = useSettings();
  return (
    <span className="prompt">
      <Be v={v[lang]} lang={lang} />
      {settings.uiLang === 'bi' && lang === 'be' && (
        <small className="prompt-ru">
          <Be v={v.ru} lang="ru" />
        </small>
      )}
    </span>
  );
}

/** Перевод по настройке: всегда / по нажатию / никогда. */
export function Translation({ text, lang }: { text?: string | undefined; lang: Lang }) {
  const { settings } = useSettings();
  const [shown, setShown] = useState(settings.translation === 'always');
  if (!text || settings.translation === 'never') return null;
  if (!shown)
    return (
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setShown(true)}>
        <T k="lesson.translation" lang={lang} />
      </button>
    );
  return (
    <div className="tr">
      <Ru>{text}</Ru>
    </div>
  );
}

/** Перевод, без которого задание неоднозначно, — показываем при любой настройке. */
export function Meaning({ text }: { text?: string | undefined }) {
  return text ? (
    <div className="tr">
      <Ru>{text}</Ru>
    </div>
  ) : null;
}

export function optionNode(o: ChoiceOption, lang: Lang): ReactNode {
  if (o.be) return <Be v={o.be} {...(o.stress ? { stress: true } : {})} {...(o.mark ? { mark: o.mark } : {})} />;
  if (o.bi) return <Be v={o.bi[lang]} lang={lang} />;
  if (o.ru !== undefined) return <Ru>{o.ru}</Ru>;
  if (o.key) return <T k={o.key} params={o.params} lang={lang} />;
  return (
    <span lang="be" className="opt-letter">
      {o.text}
    </span>
  );
}

/** Правильный ответ для разбора — с ударением. */
export function expectedNode(t: Task, lang: Lang): ReactNode {
  switch (t.kind) {
    case 'choice':
      return optionNode(t.options[t.answer]!, lang);
    case 'input':
    case 'build':
      return <Be v={t.word.be} className="learn-word" />;
    case 'gap':
      return <Be v={t.gap.text} className="learn-word" />;
    case 'stress':
      return <Be v={t.word.be} stress className="learn-word" />;
    case 'drill':
      return t.expected ? <Be v={t.expected} className="learn-word" /> : optionNode(t.options[t.answer]!, lang);
    case 'taps':
    case 'fix':
      return <Be v={t.expected} className="learn-word" />;
    case 'type':
      return <Be v={t.expected} className="learn-word" {...(t.gap ? { mark: t.gap } : {})} />;
    case 'order':
      return t.expected.be ? <Be v={t.expected.be} className="learn-word" /> : <Ru>{t.expected.ru}</Ru>;
    case 'table':
      return (
        <span className="learn-word">
          {t.blanks.map((i, k) => (
            <span key={i}>
              {k > 0 && ', '}
              <Be v={t.item.rows[i]!.v} />
            </span>
          ))}
        </span>
      );
    case 'sort':
      // верная раскладка видна в самом задании: слова уже стоят в своих группах
      return <T k="task.sortShown" lang={lang} />;
    default:
      // пары показывают правильный ответ прямо в задании
      return undefined;
  }
}

/** Поле ввода с буквами, которых нет в русской раскладке, и подсказками про и, щ, ъ. */
export function LetterField({ value, setValue, locked, lang, focus = true }: { value: string; setValue: (v: string) => void; locked: boolean; lang: Lang; focus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const { settings } = useSettings();
  const screen = settings.keyboard === 'screen';
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  const hints = letterHints(value);
  /** Вставить букву на место курсора; пустая строка — стереть букву перед ним или выделенное. */
  const insert = (ch: string) => {
    const el = ref.current;
    if (!el) return setValue(value + ch);
    const e = el.selectionEnd ?? value.length;
    const from = el.selectionStart ?? value.length;
    const s = !ch && from === e ? Math.max(0, from - 1) : from;
    setValue(value.slice(0, s) + ch + value.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + ch.length, s + ch.length);
    });
  };
  return (
    <>
      <input
        ref={ref}
        className="field"
        lang="be"
        value={value}
        disabled={locked}
        {...(screen ? { inputMode: 'none' as const } : {})}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={translate(lang, 'lesson.placeholder')}
        placeholder={translate(lang, 'lesson.placeholder')}
        onChange={(e) => setValue(e.target.value)}
      />
      {screen ? (
        <div className="kbd" role="group" aria-label={translate(lang, 'lesson.keyboard')}>
          {KEYS.map((row, i) => (
            <div key={row} className="kbd-row">
              {[...row].map((l) => (
                <button key={l} type="button" disabled={locked} onClick={() => insert(l)}>
                  {l}
                </button>
              ))}
              {i === 2 && (
                <button type="button" className="kbd-wide" disabled={locked} aria-label={translate(lang, 'lesson.erase')} onClick={() => insert('')}>
                  <Icon.erase />
                </button>
              )}
            </div>
          ))}
          <div className="kbd-row">
            <button type="button" className="kbd-space" disabled={locked} aria-label={translate(lang, 'lesson.space')} onClick={() => insert(' ')} />
          </div>
        </div>
      ) : (
        <div className="letters" role="group" aria-label={translate(lang, 'lesson.letters')}>
          {LETTERS.map((l) => (
            <button key={l} type="button" disabled={locked} onClick={() => insert(l)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {hints.length > 0 && (
        <div className="hint" style={{ marginTop: 10 }} role="status">
          {hints.map((h) => (
            <div key={h}>
              <T k={`lesson.hint.${h}`} lang={lang} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
