/**
 * Раскрывающийся блок: высота меняется плавно, закрытое содержимое убирается со страницы.
 * Без анимаций открывается и закрывается сразу.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isStill } from '../state/settings.tsx';

const MS = 320;

export function Collapse({ open, id, children }: { open: boolean; id: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(open);
  const first = useRef(true);
  if (open && !mounted) setMounted(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (first.current || !el) {
      first.current = false;
      return;
    }
    if (isStill()) {
      if (!open) setMounted(false);
      return;
    }
    const full = el.scrollHeight;
    const anim = el.animate(
      open
        ? [{ height: '0px', opacity: 0 }, { height: `${full}px`, opacity: 1 }]
        : [{ height: `${full}px`, opacity: 1 }, { height: '0px', opacity: 0 }],
      { duration: MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: open ? 'none' : 'forwards' },
    );
    el.style.overflow = 'hidden';
    anim.onfinish = () => {
      el.style.overflow = '';
      if (!open) setMounted(false);
    };
    return () => {
      anim.cancel();
      el.style.overflow = '';
    };
  }, [open]);
  return (
    <div ref={box} id={id} className="collapse" inert={!open}>
      {mounted && children}
    </div>
  );
}
