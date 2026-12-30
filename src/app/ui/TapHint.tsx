/**
 * Подсказка по нажатию на любое беларусское слово: начальная форма, перевод, характеристика формы и «Усе формы».
 * Один обработчик на всё приложение: слова уже размечены (class «w», data-s — номер ударной гласной).
 * В задании до ответа подсказка не открывается — кроме слов самой формулировки: иначе она выдавала бы ответ.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Hit } from '../../core/dictionary/engine.ts';
import { gramKeys, posKey } from '../../core/lexicon/gram.ts';
import { dict, useWordCard, type Tip } from '../dict/client.ts';
import { T, useT } from '../i18n/i18n.tsx';
import { Modal } from './components.tsx';
import { Popover } from './Popover.tsx';
import { LearnWord } from './Word.tsx';
import { AllForms, WordButtons, WordChips } from './WordParts.tsx';
import { Characteristics, Meaning, wordHref } from './WordRow.tsx';

/** Сколько разных слов показать, если их пишут одинаково. */
const MAX_HITS = 3;

/** Можно ли показать подсказку у этого слова. */
function tappable(el: Element): boolean {
  if (el.matches('.alien, .part') || el.closest('button, a, summary, label, [role="button"], [role="radio"], .no-tip, .word-tip .wt-word')) return false;
  if (el.closest('[lang]')?.getAttribute('lang') !== 'be') return false;
  const task = el.closest('.task-anim');
  return !task || task.hasAttribute('data-done') || !!el.closest('.t, .tap-ok');
}

/** Слово с дефисом («па-беларуску») состоит из нескольких элементов: собираем его целиком. */
function wholeWord(el: Element): { word: string; at: number } {
  const word = (e: Node) => (e.textContent ?? '').trim();
  const step = (n: Node | null, dir: 'previousSibling' | 'nextSibling'): Element | null => {
    if (n?.nodeType !== Node.TEXT_NODE || n.textContent !== '-') return null;
    const next = n[dir];
    return next instanceof Element && next.classList.contains('w') ? next : null;
  };
  let text = word(el);
  let at = 0;
  for (let p = step(el.previousSibling, 'previousSibling'); p; p = step(p.previousSibling, 'previousSibling')) {
    text = `${word(p)}-${text}`;
    at += word(p).length + 1;
  }
  for (let n = step(el.nextSibling, 'nextSibling'); n; n = step(n.nextSibling, 'nextSibling')) text = `${text}-${word(n)}`;
  return { word: text, at };
}

interface Open {
  el: HTMLElement;
  word: string;
  stress: number;
  tip?: Tip;
  error?: boolean;
}

function HitLine({ h, stress, onForms }: { h: Hit; stress: number; onForms: (id: string) => void }) {
  const via = h.via;
  const same = !via || (via.f.toLowerCase() === h.lemma.toLowerCase() && (!via.s || !h.s || via.s === h.s));
  const known = via?.t.some((t) => gramKeys(h.pos, t).length);
  return (
    <div className="wt-hit">
      <div className="wt-main">
        <span className="wt-word">
          <LearnWord word={h.lemma} stress={h.s} />
        </span>{' '}
        — <Meaning hit={h} />
      </div>
      <div className="wt-pos">{h.pos === '?' ? <T k="card.posUnknown" /> : <T k={`drill.pos.${posKey(h.pos, h.ptag)}`} />}</div>
      {via && !same && known && (
        <div className="wt-form">
          <span className="wt-word">
            <LearnWord word={via.f} stress={via.s || stress} />
          </span>
          : <Characteristics pos={h.pos} tags={via.t} />
        </div>
      )}
      <button type="button" className="btn btn-ghost btn-small wt-forms" onClick={() => onForms(h.id)}>
        <T k="tip.forms" />
      </button>
    </div>
  );
}

let openPeek: ((id: string) => void) | null = null;
/** Окно «Усе формы» поверх любого экрана (урок при этом не закрывается). */
export function peekWord(id: string): void {
  openPeek?.(id);
}
/** То же по начальной форме: для слов текста, у которых перевод подобран вручную. */
export async function peekLemma(lemma: string, stress: number, pos: string): Promise<void> {
  const hits = await dict.lookup(lemma, stress, 12);
  const own = hits.filter((h) => h.lemma.toLowerCase() === lemma.toLowerCase());
  const hit = own.find((h) => posKey(h.pos, h.ptag) === pos) ?? own[0] ?? hits[0];
  if (hit) peekWord(hit.id);
}

function Peek({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useWordCard(id);
  const { t } = useT();
  const h = data?.variants[0]?.hit;
  // во время урока ссылка увела бы с него, и ответы пропали бы
  const busy = !!document.querySelector('.lesson');
  return (
    <Modal open onClose={onClose} label={h?.lemma ?? t('tip.forms')}>
      <div className="peek stack">
        {h && data ? (
          <>
            <div className="peek-head">
              <h2>
                <LearnWord word={h.lemma} stress={h.s} />
              </h2>
              <p className="wc-ru">
                <Meaning hit={h} />
              </p>
              <WordChips hit={h} links={!busy} />
            </div>
            <AllForms variants={data.variants} />
            <WordButtons hit={h}>
              {!busy && (
                <a className="btn btn-ghost" href={wordHref(h.id)} onClick={onClose}>
                  <T k="tip.card" />
                </a>
              )}
            </WordButtons>
          </>
        ) : (
          <p className="muted dict-wait" role="status">
            {!error && <span className="dict-spin" aria-hidden="true" />}
            <T k={error ? 'dict.error' : 'dict.loading'} />
          </p>
        )}
        <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
          <T k="common.close" />
        </button>
      </div>
    </Modal>
  );
}

export function TapHint() {
  const [open, setOpen] = useState<Open | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    openPeek = setPeek;
    const target = (e: Event): HTMLElement | null => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.w') : null;
      return el && tappable(el) ? el : null;
    };
    const click = (e: MouseEvent) => {
      const el = target(e);
      // выделение текста мышью — не нажатие на слово
      if (!el || e.defaultPrevented || e.button !== 0 || String(window.getSelection() ?? '')) return;
      const { word, at } = wholeWord(el);
      const own = Number(el.dataset.s ?? 0);
      const before = (word.slice(0, at).match(/[аеёіоуыэюя]/gi) ?? []).length;
      const stress = own ? own + before : 0;
      setOpen((cur) => (cur?.el === el ? null : { el, word, stress }));
      dict.tip(word, stress).then(
        (tip) => setOpen((cur) => (cur?.el === el ? { ...cur, tip } : cur)),
        () => setOpen((cur) => (cur?.el === el ? { ...cur, error: true } : cur)),
      );
    };
    // мышью видно, что слово нажимается: класс ставится только там, где подсказка действительно откроется
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') target(e)?.classList.add('tap');
    };
    const out = (e: PointerEvent) => {
      if (e.target instanceof Element) e.target.closest('.w')?.classList.remove('tap');
    };
    document.addEventListener('click', click);
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    // другой экран (кнопка «назад» на телефоне) — и подсказка, и окно закрываются
    const leave = () => {
      setOpen(null);
      setPeek(null);
    };
    window.addEventListener('hashchange', leave);
    return () => {
      openPeek = null;
      document.removeEventListener('click', click);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      window.removeEventListener('hashchange', leave);
    };
  }, []);

  const forms = (id: string) => {
    close();
    setPeek(id);
  };
  const tip = open?.tip;
  const list = tip?.hits ?? [];
  // если у части одинаковых по написанию слов есть перевод, остальные — редкие и только мешают
  const shown = (list.some((h) => h.info) ? list.filter((h) => h.info) : list.some((h) => h.ru) ? list.filter((h) => h.ru) : list).slice(0, MAX_HITS);
  return (
    <>
      {open && (
        <Popover el={open.el} onClose={close} label={open.word}>
          {shown.map((h) => (
            <HitLine key={h.id} h={h} stress={open.stress} onForms={forms} />
          ))}
          {tip?.term && (
            <div className="wt-hit">
              <div className="wt-main">
                <b lang="be">{open.word.toLowerCase()}</b> — <span lang="ru">{tip.term.ru}</span>
              </div>
              <div className="wt-pos">
                <T k="tip.term" params={{ par: tip.term.par }} />
              </div>
            </div>
          )}
          {!tip && !open.error && (
            <p className="muted dict-wait" role="status">
              <span className="dict-spin" aria-hidden="true" />
              <T k="dict.loading" />
            </p>
          )}
          {(open.error || (tip && !shown.length && !tip.term)) && (
            <p className="muted wt-none">
              <T k={open.error ? 'dict.error' : 'tip.none'} />
            </p>
          )}
        </Popover>
      )}
      {peek && <Peek key={peek} id={peek} onClose={() => setPeek(null)} />}
    </>
  );
}
