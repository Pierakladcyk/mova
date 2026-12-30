/** Текст для чтения: нажатие на слово открывает подсказку, кнопка RU в конце строки — перевод этой строки. */
import { Fragment, useCallback, useState, type KeyboardEvent } from 'react';
import type { Bt, ReadingText, WordGloss } from '../../core/course/types.ts';
import { sliceBt } from '../../core/course/reading.ts';
import { T, translate } from '../i18n/i18n.tsx';
import { useSettings } from '../state/settings.tsx';
import { Be } from './Rich.tsx';
import { WordTip, type TipData } from './WordTip.tsx';

function PassageWord({ form, w, onOpen }: { form: Bt; w: WordGloss; onOpen: (t: TipData) => void }) {
  const open = (el: HTMLElement) => onOpen({ el, form, l: w.l, ru: w.ru, pos: w.pos, g: w.g });
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open(e.currentTarget);
  };
  return (
    <span role="button" tabIndex={0} className="rd-word" onClick={(e) => open(e.currentTarget)} onKeyDown={onKeyDown}>
      <Be v={form} />
    </span>
  );
}

/** Строка текста: слова нажимаются, знаки между ними — обычный текст. */
function PassageLine({ v, words, onOpen }: { v: Bt; words: WordGloss[]; onOpen: (t: TipData) => void }) {
  const last = words[words.length - 1];
  return (
    <p lang="be">
      {words.map((w, i) => (
        <Fragment key={w.at[0]}>
          {v.t.slice(i ? words[i - 1]!.at[1] : 0, w.at[0])}
          <PassageWord form={sliceBt(v, w.at)} w={w} onOpen={onOpen} />
        </Fragment>
      ))}
      {v.t.slice(last ? last.at[1] : 0)}
    </p>
  );
}

export function Passage({ text, lang }: { text: ReadingText; lang: 'be' | 'ru' }) {
  const { settings } = useSettings();
  const [tip, setTip] = useState<TipData | null>(null);
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set(settings.translation === 'always' ? text.lines.map((_, i) => i) : []));
  const close = useCallback(() => setTip(null), []);
  // второе нажатие на то же слово закрывает подсказку
  const open = useCallback((t: TipData) => setTip((cur) => (cur?.el === t.el ? null : t)), []);
  const toggleLine = (i: number) => {
    const next = new Set(shown);
    if (!next.delete(i)) next.add(i);
    setShown(next);
  };
  return (
    <div className="passage">
      <div className="rd-title">
        <Be v={text.title.be} className="learn-word" />
        {lang === 'ru' && (
          <small lang="ru" className="muted">
            {text.title.ru.t}
          </small>
        )}
      </div>
      {text.lines.map((l, i) => (
        <div key={i} className="rd-line">
          <PassageLine v={l.v} words={l.words} onOpen={open} />
          {settings.translation !== 'never' && (
            <button type="button" className="rd-tr" aria-pressed={shown.has(i)} aria-label={translate(lang, 'read.lineRu')} title={translate(lang, 'read.lineRu')} onClick={() => toggleLine(i)}>
              RU
            </button>
          )}
          {shown.has(i) && (
            <p lang="ru" className="rd-ru">
              {l.ru}
            </p>
          )}
        </div>
      ))}
      {tip && <WordTip tip={tip} lang={lang} onClose={close} />}
    </div>
  );
}

/** Сам текст под вопросом: свёрнут, чтобы вопрос был на виду. */
export function PassageFold({ text, lang }: { text: ReadingText; lang: 'be' | 'ru' }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="rd-fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <T k="read.showText" lang={lang} />
      </summary>
      {open && <Passage text={text} lang={lang} />}
    </details>
  );
}
