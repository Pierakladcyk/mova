/** Радостные сообщения поверх экрана: задания дня, награды, звания, счёт дней. По одному, сами исчезают. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { onReward, type Reward } from '../state/rewards.ts';
import { useSettings } from '../state/settings.tsx';
import { AwardBadge, AwardName, awardNumber, RankBadge } from './Badges.tsx';
import { MissionText } from './DayPlan.tsx';
import { Icon } from './Icons.tsx';
import { playSound } from './sound.ts';

const SHOW_MS = 3200;
/** Если ждут ещё несколько, каждое показывается короче. */
const SHORT_MS = 2300;
/** Больше пяти сообщений подряд утомляют: остальные награды — одной строкой. */
const MAX = 5;

function Body({ r }: { r: Reward | { t: 'more'; n: number } }) {
  const line = (icon: ReactNode, head: string, text: ReactNode, xp?: number) => (
    <>
      <span className="rw-icon">{icon}</span>
      <span className="rw-text">
        <b>
          <T k={head} />
        </b>
        <span>{text}</span>
      </span>
      {xp ? <span className="rw-xp">+{xp}</span> : null}
    </>
  );
  const round = (icon: ReactNode, cls: string) => <span className={`rw-round ${cls}`}>{icon}</span>;
  switch (r.t) {
    case 'mission':
      return line(round(<Icon.check />, 'ok'), 'reward.mission', <MissionText m={r.mission} />, r.xp);
    case 'award':
      return line(
        <AwardBadge id={r.id} level={r.level} size={56} />,
        'reward.award',
        <>
          <AwardName id={r.id} /> · <T k={`award.${r.id}.goal`} params={{ n: awardNumber(r.id, r.step) }} />
        </>,
      );
    case 'rank':
      return line(<RankBadge id={r.id} size={56} />, 'reward.rank', <T k={`rank.${r.id}`} />);
    case 'streak':
      return line(round(<Icon.fire />, 'fire'), 'reward.streak', <TPlural base="home.streak" n={r.n} />);
    case 'goal':
      return line(round(<Icon.star />, 'gold'), 'reward.goal', <TPlural base="minutes" n={r.n} />);
    case 'freezeUsed':
      return line(round(<Icon.snow />, 'snow'), 'reward.freezeUsed', <TPlural base="days" n={r.n} />);
    case 'freezeGained':
      return line(round(<Icon.snow />, 'snow'), 'reward.freezeGained', <T k="profile.freezes" params={{ n: '+1' }} />);
    case 'more':
      return line(round(<Icon.star />, 'gold'), 'reward.award', <T k="reward.more" params={{ n: r.n }} />);
  }
}

export function RewardLayer() {
  const { t } = useT();
  const { settings } = useSettings();
  const [queue, setQueue] = useState<Array<Reward | { t: 'more'; n: number }>>([]);
  const [hold, setHold] = useState(false);
  const sound = useRef(settings.sound);
  sound.current = settings.sound;
  useEffect(
    () =>
      onReward((list) => {
        const shown = list.length > MAX ? [...list.slice(0, MAX - 1), { t: 'more' as const, n: list.length - MAX + 1 }] : list;
        setQueue((q) => [...q, ...shown]);
      }),
    [],
  );
  const cur = queue[0];
  useEffect(() => {
    if (!cur) return;
    // звук итогов занятия уже звучит: первое сообщение появляется чуть позже него
    if (sound.current && cur.t !== 'mission') playSound('award');
  }, [cur]);
  useEffect(() => {
    if (!cur || hold) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), queue.length > 2 ? SHORT_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [cur, hold, queue.length]);
  return (
    <div className="rewards" role="status" aria-live="polite">
      {cur && (
        <button
          key={`${queue.length}-${cur.t}`}
          type="button"
          className={`reward rw-${cur.t}`}
          title={t('common.close')}
          onClick={() => setQueue((q) => q.slice(1))}
          onPointerEnter={() => setHold(true)}
          onPointerLeave={() => setHold(false)}
        >
          <Body r={cur} />
        </button>
      )}
    </div>
  );
}
