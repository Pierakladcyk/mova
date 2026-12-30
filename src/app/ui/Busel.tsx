/** Талисман — живой бусел. Рисует его код проекта (core/stork), картинок-файлов нет. Настроение задаёт позу и повадки:
 *  calm — чистит перья и клекочет; happy — держит василёк; sad — опустил голову; think — стоит на одной ноге, над ним
 *  «мысли»; celebrate — машет крыльями и подпрыгивает. На нажатие отзывается. Без анимаций стоит неподвижно. */
import { useEffect, useRef } from 'react';
import { bird, poke, stillBird, wake } from '../../core/stork/acts.ts';
import { BOX, frame, type Bird, type Mood } from '../../core/stork/rig.ts';
import { useT } from '../i18n/i18n.tsx';
import { useStill } from '../state/settings.tsx';
import { paint } from './stork/paint.ts';

export type { Mood };
/** Холст шире самой птицы, чтобы крылья, прыжок и поклон не обрезались. */
const FULL = { w: BOX.w + BOX.left + BOX.right, h: BOX.h + BOX.top + BOX.bottom };
const pc = (v: number, of: number) => `${(v / of) * 100}%`;
const PLACE = { left: pc(-BOX.left, BOX.w), top: pc(-BOX.top, BOX.h), width: pc(FULL.w, BOX.w), height: pc(FULL.h, BOX.h) };

export function Busel({ mood = 'calm', size = 120 }: { mood?: Mood; size?: number }) {
  const { t } = useT();
  const still = useStill();
  const canvas = useRef<HTMLCanvasElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const live = useRef<Bird | null>(null);
  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    // холст вдвое плотнее экрана: мелкие перья и глаз остаются чёткими
    const k = (size / BOX.w) * Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.5));
    el.width = Math.round(FULL.w * k);
    el.height = Math.round(FULL.h * k);
    c.lineCap = c.lineJoin = 'round';
    const b = still ? stillBird(mood) : bird(mood);
    live.current = still ? null : b;
    const show = () => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, el.width, el.height);
      c.setTransform(k, 0, 0, k, BOX.left * k, BOX.top * k);
      paint(c, frame(b), k);
      // в прыжке тень под лапами меньше и бледнее
      if (shadow.current) {
        const up = Math.min(1, b.lift / 60);
        shadow.current.style.transform = up ? `scale(${1 - 0.35 * up})` : '';
        shadow.current.style.opacity = up ? String(1 - 0.5 * up) : '';
      }
    };
    show();
    if (still) return;
    wake(b);
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? (now - last) / 1000 : 0.016;
      // не чаще 60 кадров в секунду, даже если экран быстрее
      if (dt < 0.012) return;
      last = now;
      b.step(Math.min(dt, 0.05));
      show();
    };
    const view = new IntersectionObserver((list) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (list.at(-1)!.isIntersecting) raf = requestAnimationFrame(loop);
    });
    view.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      view.disconnect();
      live.current = null;
    };
  }, [mood, size, still]);

  return (
    <span className={`busel busel-${mood}`} style={{ width: size, height: Math.round((size * BOX.h) / BOX.w) }} role="img" aria-label={t('app.busel')} onPointerDown={() => live.current && poke(live.current)}>
      <span className="busel-shadow" ref={shadow} aria-hidden="true" />
      <canvas className="busel-bird" ref={canvas} style={PLACE} aria-hidden="true" />
      {mood === 'think' && (
        <span className="busel-thought" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {mood === 'celebrate' && (
        <span className="busel-sparks" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </span>
  );
}
