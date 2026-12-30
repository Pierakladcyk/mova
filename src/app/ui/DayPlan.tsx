/** Главная: план на сегодня по размеру цели и три задания дня. */
import type { CSSProperties, ReactNode } from 'react';
import type { DayStat } from '../../core/progress/days.ts';
import { MISSION_XP, missionDone, type Mission, type MissionKind } from '../../core/progress/missions.ts';
import { planDone, type PlanKind, type PlanStep } from '../../core/progress/plan.ts';
import { T, TPlural } from '../i18n/i18n.tsx';
import type { Today } from '../state/progress.ts';
import { Icon } from './Icons.tsx';

const color = (c: string) => ({ '--c': c }) as CSSProperties;

export function MissionText({ m }: { m: Mission }) {
  return <T k={m.k === 'lesson' && m.n > 1 ? 'mission.lessons' : `mission.${m.k}`} params={{ n: m.n }} />;
}

const STEP: Record<PlanKind, { icon: ReactNode; color: string; title: string; href: string }> = {
  review: { icon: <Icon.review />, color: 'var(--lv-B)', title: 'plan.review', href: '#/practice/due' },
  lesson: { icon: <Icon.star />, color: 'var(--brand)', title: 'plan.lesson', href: '#/home' },
  words: { icon: <Icon.study />, color: 'var(--ok)', title: 'plan.words', href: '#/cards/today' },
  weak: { icon: <Icon.flag />, color: 'var(--accent)', title: 'plan.weak', href: '#/practice/weak' },
  text: { icon: <Icon.read />, color: 'var(--lv-C)', title: 'plan.text', href: '#/read' },
};
const unit: Partial<Record<PlanKind, string>> = { review: 'cards', words: 'words' };

function Step({ s, day, href, name, next }: { s: PlanStep; day: DayStat | undefined; href: string; name?: ReactNode; next: boolean }) {
  const x = STEP[s.k];
  const done = planDone(s, day);
  const ready = done >= s.n;
  return (
    <a className={`pl-step${ready ? ' done' : ''}${next ? ' next' : ''}`} href={href} style={color(x.color)}>
      <span className="pl-i">{ready ? <Icon.check /> : x.icon}</span>
      <span className="pl-t">
        <b>
          <T k={s.k === 'lesson' && s.n > 1 ? 'plan.lessons' : x.title} />
          {s.k === 'lesson' && s.n > 1 ? `: ${s.n}` : ''}
        </b>
        <small>
          {ready ? (
            <T k="plan.doneAt" />
          ) : (
            <>
              {name && <span className="pl-name">{name} · </span>}
              {unit[s.k] && (
                <>
                  <TPlural base={unit[s.k]!} n={s.n} /> ·{' '}
                </>
              )}
              ≈ <TPlural base="minutes" n={s.min} />
            </>
          )}
        </small>
        {!ready && done > 0 && (
          <span className="pl-bar">
            <i style={{ width: `${Math.round((done / s.n) * 100)}%` }} />
          </span>
        )}
      </span>
      {!ready && (
        <span className="pl-go" aria-hidden="true">
          →
        </span>
      )}
    </a>
  );
}

/** План: шаги по порядку, сделанные отмечены. lessonHref и lessonName — следующий урок курса. */
export function PlanList({ today, day, lessonHref, lessonName }: { today: Today; day: DayStat | undefined; lessonHref: string; lessonName: ReactNode }) {
  const next = today.plan.findIndex((s) => planDone(s, day) < s.n);
  if (!today.plan.length || next < 0) {
    return (
      <p className="pl-all">
        <span className="pl-i">
          <Icon.check />
        </span>
        <T k={today.plan.length ? 'plan.done' : 'review.allDone'} />
      </p>
    );
  }
  return (
    <div className="pl">
      {today.plan.map((s, i) => (
        <Step key={s.k} s={s} day={day} next={i === next} href={s.k === 'lesson' ? lessonHref : STEP[s.k].href} {...(s.k === 'lesson' && s.n === 1 ? { name: lessonName } : {})} />
      ))}
    </div>
  );
}

const MISSION_HREF: Partial<Record<MissionKind, string>> = {
  cards: '#/practice/due',
  words: '#/cards/today',
  quick: '#/practice/quick',
  text: '#/read',
  fixed: '#/practice/mistakes',
  weak: '#/practice/weak',
  own: '#/dictionary',
};

export function Missions({ today, day, lessonHref }: { today: Today; day: DayStat | undefined; lessonHref: string }) {
  const all = today.missions.length > 0 && today.missions.every((m) => today.done.includes(m.k));
  return (
    <section className="card missions">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={{ margin: 0 }}>
          <T k="mission.title" />
        </h2>
        <small className="muted">{all ? <T k="mission.allDone" /> : <T k="mission.about" params={{ n: MISSION_XP }} />}</small>
      </div>
      <ul>
        {today.missions.map((m) => {
          const ready = today.done.includes(m.k);
          const n = ready ? m.n : missionDone(m, day);
          return (
            <li key={m.k} className={ready ? 'done' : ''}>
              <a href={MISSION_HREF[m.k] ?? lessonHref}>
                <span className="ms-dot" aria-hidden="true">
                  {ready ? <Icon.check /> : <Icon.star />}
                </span>
                <span className="ms-t">
                  <MissionText m={m} />
                  <span className="ms-bar">
                    <i style={{ width: `${Math.round((n / m.n) * 100)}%` }} />
                  </span>
                </span>
                <small>
                  {n}/{m.n}
                </small>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
