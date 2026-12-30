/**
 * Подсказка к слову в тексте для чтения: начальная форма, перевод, часть речи и характеристика нажатой формы
 * («вёскі — родны склон, адзіночны лік»). Значение подобрано вручную: в тексте известно, какое именно это слово.
 */
import type { Bt } from '../../core/course/types.ts';
import { countVowels } from '../../core/text/normalize.ts';
import { T } from '../i18n/i18n.tsx';
import { Popover } from './Popover.tsx';
import { Be } from './Rich.tsx';
import { peekLemma } from './TapHint.tsx';

export interface TipData {
  /** Слово, на которое нажали. */
  el: HTMLElement;
  form: Bt;
  l: Bt;
  ru: string;
  pos: string;
  /** Ключи строк gram.*: склон, лік, час… */
  g: string[];
}

export function WordTip({ tip, lang, onClose }: { tip: TipData; lang: 'be' | 'ru'; onClose: () => void }) {
  const at = tip.l.s[0];
  return (
    <Popover el={tip.el} onClose={onClose} label={tip.form.t}>
      <div className="wt-main">
        <Be v={tip.l} className="learn-word" /> — <span lang="ru">{tip.ru}</span>
      </div>
      <div className="wt-pos">
        <T k={`drill.pos.${tip.pos}`} lang={lang} />
      </div>
      {tip.g.length > 0 && (
        <div className="wt-form">
          <Be v={tip.form} className="learn-word" />:{' '}
          {tip.g.map((k, i) => (
            <span key={k}>
              {i > 0 && ', '}
              <T k={`gram.${k}`} lang={lang} />
            </span>
          ))}
        </div>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-small wt-forms"
        onClick={() => {
          onClose();
          void peekLemma(tip.l.t, at === undefined ? 0 : countVowels(tip.l.t.slice(0, at + 1)), tip.pos);
        }}
      >
        <T k="tip.forms" lang={lang} />
      </button>
    </Popover>
  );
}
