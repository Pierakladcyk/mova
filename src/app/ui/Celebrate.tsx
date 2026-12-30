/** Праздник в конце урока: конфетти, звёзды по точности, числа «набегают». */
import { useEffect, useState, type CSSProperties } from 'react';
import { starsFor } from '../../core/progress/awards.ts';
import { isStill } from '../state/settings.tsx';
import { Icon } from './Icons.tsx';

const COLORS = ['var(--lv-A)', 'var(--gold)', 'var(--lv-B)', 'var(--lv-C)', '#ffffff', 'var(--accent)'];

/** Формы конфетти: прямоугольник, кружок, лента, звёздочка. */
const SHAPES = ['rect', 'round', 'ribbon', 'star'] as const;

export function Confetti({ count = 90 }: { count?: number }) {
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      dx: `${(Math.random() - 0.5) * 34}vw`,
      rot: `${Math.round((Math.random() - 0.5) * 1440)}deg`,
      t: `${2.2 + Math.random() * 2}s`,
      d: `${Math.random() * 0.7}s`,
      color: COLORS[i % COLORS.length]!,
      shape: SHAPES[Math.floor(Math.random() * SHAPES.length)]!,
      scale: 0.7 + Math.random() * 0.7,
    })),
  );
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 4800);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          className={`cf-${p.shape}`}
          style={{ left: `${p.left}%`, background: p.color, '--dx': p.dx, '--rot': p.rot, '--t': p.t, '--d': p.d, '--k': p.scale } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** Искорки, которые мерцают на баннере (позиции случайные, но постоянные для экрана). */
export function Sparkles({ count = 9 }: { count?: number }) {
  const [items] = useState(() =>
    Array.from({ length: count }, () => ({
      left: `${5 + Math.random() * 90}%`,
      top: `${8 + Math.random() * 80}%`,
      s: `${5 + Math.random() * 7}px`,
      t: `${2.4 + Math.random() * 2.4}s`,
      d: `${Math.random() * 2.5}s`,
    })),
  );
  return (
    <span className="sparkles" aria-hidden="true">
      {items.map((it, i) => (
        <i key={i} style={{ left: it.left, top: it.top, '--s': it.s, '--t': it.t, '--d': it.d } as CSSProperties} />
      ))}
    </span>
  );
}

/** Звёзды: 3 — от 90 %, 2 — от 70 %, 1 — за пройденный урок. */
export function Stars({ accuracy }: { accuracy: number }) {
  const n = starsFor(accuracy);
  return (
    <div className="result-stars" role="img" aria-label={`${n} / 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? 'on' : ''}>
          <Icon.star />
        </span>
      ))}
    </div>
  );
}

/** Число, которое плавно набегает от 0. */
export function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (isStill()) {
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v}</>;
}
