/**
 * Плавная смена экрана: браузер сам накладывает старый кадр на новый (View Transitions). Где он этого не умеет
 * или анимации выключены, экран меняется сразу.
 */
import { flushSync } from 'react-dom';
import { isStill } from '../state/settings.tsx';

interface Transition {
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  finished: Promise<void>;
  skipTransition: () => void;
}
type Doc = Document & { startViewTransition?: (change: () => void) => Transition };

/** Дольше этого смены экрана не ждём: если браузер не рисует кадры (окно закрыто другим), раздел откроется без перехода. */
const LATE_MS = 350;
/** Сколько переходов с этим признаком ещё идёт. */
const running = new Map<string, number>();

/** mark — признак на корневом элементе на время перехода: по нему motion.css выбирает анимацию. */
function run(mark: string, change: () => void): void {
  const doc = document as Doc;
  if (!doc.startViewTransition || isStill() || document.visibilityState !== 'visible') return change();
  const root = document.documentElement;
  root.setAttribute(mark, '');
  running.set(mark, (running.get(mark) ?? 0) + 1);
  const t = doc.startViewTransition(() => flushSync(change));
  const late = setTimeout(() => t.skipTransition(), LATE_MS);
  void t.updateCallbackDone.finally(() => clearTimeout(late));
  // начался следующий переход — этот просто обрывается
  t.ready.catch(() => undefined);
  void t.finished.finally(() => {
    const left = running.get(mark)! - 1;
    running.set(mark, left);
    if (!left) root.removeAttribute(mark);
  });
}

/** Смена раздела. Поверх открытого окна переход не нужен. */
export function smooth(change: () => void): void {
  if (document.querySelector('.modal')) return change();
  run('data-vt', change);
}

/** Смена темы: новые цвета расходятся кругом от нажатой кнопки. */
export function reveal(from: HTMLElement, change: () => void): void {
  const root = document.documentElement;
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  root.style.setProperty('--rx', `${x}px`);
  root.style.setProperty('--ry', `${y}px`);
  root.style.setProperty('--rr', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  run('data-reveal', change);
}
