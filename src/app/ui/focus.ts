/**
 * Фокус для клавиатуры и экранного диктора: новый раздел, новое задание, окно, итог.
 * Для мыши и пальца ничего не меняется: рамка фокуса видна только при работе с клавиатуры.
 */
const CAN = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

/** Поставить фокус, не прокручивая страницу; заголовок или блок для этого становится доступным для фокуса. */
export function takeFocus(el: HTMLElement | null): void {
  if (!el) return;
  if (!el.matches(CAN) && !el.hasAttribute('tabindex')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/** Открылся другой раздел или итоги: фокус на заголовок. Поле, которое уже взяло фокус само, не трогаем. */
export function focusScreen(): void {
  const main = document.querySelector('main');
  if (main && !main.contains(document.activeElement)) takeFocus(main.querySelector<HTMLElement>('h1') ?? main);
}

/** Из чего складывается вопрос: что сделать, слово или предложение, у нового слова — ещё и перевод. */
const QUESTION = ['.prompt, .chip-new', '.task-word, .task-sentence, .stress-word', '.tr.big'];

/**
 * Новое задание: блок называется своим вопросом, и диктор читает вопрос, даже если фокус сразу попал в поле ввода.
 */
export function focusTask(box: HTMLElement | null): void {
  if (!box) return;
  const ids = QUESTION.flatMap((sel, i) => {
    const el = box.querySelector(sel);
    if (!el) return [];
    el.id ||= `task-q${i}`;
    return [el.id];
  });
  if (ids.length) box.setAttribute('aria-labelledby', ids.join(' '));
  if (!box.contains(document.activeElement)) takeFocus(box);
}

/**
 * Enter как «Далей». Не срабатывает, пока открыто окно или подсказка, на другой кнопке (Enter нажмёт её саму)
 * и пока клавишу держат: иначе один долгий Enter пролистал бы несколько карточек.
 */
export function isNext(e: KeyboardEvent): boolean {
  if (e.key !== 'Enter' || e.defaultPrevented || document.querySelector('.modal, .word-tip')) return false;
  if (!e.repeat && e.target instanceof Element && e.target.closest('a, button, summary, textarea, [role="button"]')) return false;
  e.preventDefault();
  return !e.repeat;
}

/** Tab внутри окна ходит по кругу и не уходит на страницу под ним. */
export function keepInside(box: HTMLElement, e: KeyboardEvent): void {
  const items = [...box.querySelectorAll<HTMLElement>(CAN)].filter((x) => x.getClientRects().length > 0);
  const first = items[0];
  const last = items.at(-1);
  const cur = document.activeElement;
  if (!first || !last) return e.preventDefault();
  if (e.shiftKey ? cur === first || cur === box : cur === last || !box.contains(cur)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}
