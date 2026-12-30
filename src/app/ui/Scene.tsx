/**
 * Живая картинка на главной: пейзаж по времени года и суток (рисует ui/scene). Пока баннер не виден или вкладка
 * скрыта, кадры не рисуются — батарея не тратится. Без анимаций картинка стоит: рисуется один раз.
 */
import { useEffect, useRef } from 'react';
import { lookAt, type Season } from '../../core/scene/look.ts';
import { useStill } from '../state/settings.tsx';
import { buildScene, type Scene } from './scene/live.ts';
import { makeFrame } from './scene/paint.ts';

/** Не чаще 30 кадров в секунду: для ветра и снега этого хватает. */
const FRAME_MS = 31;
/** Раз в несколько минут картинка перерисовывается: солнце идёт по небу, вечером загораются окна. */
const REFRESH_MS = 4 * 60_000;

export function SceneView({ season }: { season?: Season | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    let scene: Scene | null = null;
    let raf = 0;
    let last = 0;
    let shown = true;
    let width = 0;
    let height = 0;
    const t0 = performance.now();
    const paint = (now: number) => scene?.draw(c, still ? 0 : (now - t0) / 1000);
    const build = () => {
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      scene = buildScene(makeFrame(width, height, dpr), lookAt(new Date(), season));
      paint(performance.now());
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      last = now;
      paint(now);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (shown && !still) raf = requestAnimationFrame(loop);
    };
    const size = new ResizeObserver(() => {
      if (el.clientWidth === width && el.clientHeight === height) return;
      width = el.clientWidth;
      height = el.clientHeight;
      build();
    });
    size.observe(el);
    const view = new IntersectionObserver((list) => {
      shown = list.at(-1)!.isIntersecting;
      run();
    });
    view.observe(el);
    const timer = setInterval(build, REFRESH_MS);
    run();
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      size.disconnect();
      view.disconnect();
    };
  }, [still, season]);
  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
