/** Значки: знак награды (восьмиконечная звезда из вышиванки) и звание — птица. */
import type { CSSProperties, ReactNode } from 'react';
import { AWARDS, RANKS, type AwardId, type RankId } from '../../core/progress/awards.ts';
import { T } from '../i18n/i18n.tsx';
import { Icon } from './Icons.tsx';

const AWARD_ICON: Record<AwardId, { icon: () => ReactNode; color: string }> = {
  streak: { icon: Icon.fire, color: '#e0661a' },
  words: { icon: Icon.dictionary, color: 'var(--lv-B)' },
  rules: { icon: Icon.rules, color: 'var(--lv-C)' },
  sections: { icon: Icon.road, color: 'var(--ok)' },
  minutes: { icon: Icon.clock, color: '#b9820a' },
  perfect: { icon: Icon.star, color: 'var(--brand)' },
  missions: { icon: Icon.target, color: '#0f7f8c' },
  fixed: { icon: Icon.pencil, color: '#a0447a' },
  texts: { icon: Icon.read, color: '#4b7a2a' },
  quick: { icon: Icon.bolt, color: '#c25a00' },
  own: { icon: Icon.addWord, color: '#5a63c8' },
};

/** Восьмиконечная звезда: два квадрата, повёрнутые друг к другу. */
const STAR = 'M50 3 L63.8 16.7 H83.3 V36.2 L97 50 L83.3 63.8 V83.3 H63.8 L50 97 L36.2 83.3 H16.7 V63.8 L3 50 L16.7 36.2 V16.7 H36.2 Z';

/** Знак награды. level 0 — ещё не получена: серый контур. */
export function AwardBadge({ id, level, size = 72 }: { id: AwardId; level: number; size?: number }) {
  const { icon, color } = AWARD_ICON[id];
  const max = AWARDS.find((a) => a.id === id)!.steps.length;
  return (
    <span className={`badge${level ? '' : ' off'}${level >= max ? ' full' : ''}`} style={{ '--c': color, width: size, height: size } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path className="b-star" d={STAR} />
        <path className="b-line" d={STAR} transform="translate(50 50) scale(0.84) translate(-50 -50)" />
      </svg>
      <span className="b-icon">{icon()}</span>
    </span>
  );
}

const RANK_COLOR: Record<RankId, string> = {
  ptushania: '#d9a21b',
  verabej: '#8a6a4a',
  sinica: '#2f7fbf',
  shpak: '#4a4f63',
  lastauka: '#27568f',
  salavej: '#a5662c',
  zhorau: '#6b7a8c',
  busel: '#c3192d',
};

/** Звание: птица в круге. Цвет у каждой птицы свой; точки по кругу показывают, какое это звание по счёту. */
export function RankBadge({ id, size = 84 }: { id: RankId; size?: number }) {
  const i = RANKS.findIndex((r) => r.id === id);
  return (
    <span className="rank-badge" style={{ '--c': RANK_COLOR[id], width: size, height: size } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="r-bg" cx="50" cy="50" r="40" />
        {RANKS.map((r, k) => {
          const a = (k / RANKS.length) * 2 * Math.PI - Math.PI / 2;
          return <circle key={r.id} className={k <= i ? 'r-dot on' : 'r-dot'} cx={50 + 46 * Math.cos(a)} cy={50 + 46 * Math.sin(a)} r="3.4" />;
        })}
        {/* птица в полёте */}
        <path
          className="r-bird"
          d="M22 47c9-3 16-1 22 5 2-13 10-23 25-27-4 7-6 14-6 21 6 0 11 2 15 6l-8 2c-3 11-12 18-24 18-8 0-14-3-18-8 5 0 9-1 12-4-8-2-14-6-18-13z"
        />
        <circle className="r-eye" cx="67" cy="50" r="1.6" />
      </svg>
    </span>
  );
}

export const AwardName = ({ id }: { id: AwardId }) => <T k={`award.${id}`} />;
/** Для времени ступени хранятся в минутах, а показываются в часах. */
export const awardNumber = (id: AwardId, n: number): number => (id === 'minutes' ? Math.floor(n / 60) : n);
