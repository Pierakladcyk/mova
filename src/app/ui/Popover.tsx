/** Всплывающая подсказка у слова: под ним, а если снизу нет места — над ним. Закрывается нажатием мимо и клавишей Esc. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { takeFocus } from './focus.ts';

const WIDTH = 300;
const EDGE = 12;
const GAP = 8;

interface Props {
  /** Слово, у которого появляется подсказка. */
  el: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  label?: string;
}

export function Popover({ el, onClose, children, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; width: number; arrow: number; above: boolean } | null>(null);

  useLayoutEffect(() => {
    const put = () => {
      // слово из нескольких частей может перейти на другую строку — берём первую
      const r = el.getClientRects()[0];
      if (!r) return;
      const view = document.documentElement.clientWidth;
      const width = Math.min(WIDTH, view - 2 * EDGE);
      const mid = (r.left + r.right) / 2;
      const left = Math.min(Math.max(EDGE, mid - width / 2), view - width - EDGE);
      const h = box.current?.offsetHeight ?? 0;
      const above = r.bottom + GAP + h > window.innerHeight - 84 && r.top - GAP - h > 0;
      setPlace({ left: left + window.scrollX, top: (above ? r.top - GAP - h : r.bottom + GAP) + window.scrollY, width, arrow: Math.min(Math.max(16, mid - left), width - 16), above });
    };
    put();
    // содержимое приходит из словаря чуть позже — высота меняется
    const size = new ResizeObserver(put);
    if (box.current) size.observe(box.current);
    window.addEventListener('resize', put);
    return () => {
      size.disconnect();
      window.removeEventListener('resize', put);
    };
  }, [el]);

  // фокус — в подсказку, чтобы диктор её прочитал, а после закрытия — обратно на слово
  const shown = !!place;
  const back = useRef<Element | null>(null);
  useEffect(() => {
    if (!shown || box.current?.contains(document.activeElement)) return;
    back.current = document.activeElement;
    takeFocus(box.current);
  }, [shown]);
  useEffect(
    () => () => {
      if (document.activeElement === document.body && back.current?.isConnected) takeFocus(back.current as HTMLElement);
    },
    [],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !el.contains(t)) onClose();
    };
    // слово исчезло с экрана (следующее задание, другой раздел) — подсказка тоже
    const gone = new MutationObserver(() => {
      if (!el.isConnected) onClose();
    });
    gone.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away);
    return () => {
      gone.disconnect();
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', away);
    };
  }, [el, onClose]);

  return createPortal(
    <div
      ref={box}
      id="word-tip"
      className={`word-tip${place?.above ? ' above' : ''}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={place ? { left: place.left, top: place.top, width: place.width, ['--arrow' as string]: `${place.arrow}px` } : { visibility: 'hidden', left: 0, top: 0, width: WIDTH }}
    >
      {children}
    </div>,
    document.body,
  );
}
