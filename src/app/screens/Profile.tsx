/** Профиль: звание, дни подряд, время, календарь занятий, точность по темам, слова и правила, прогноз, награды. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { heat, isActive, lastDays, monthGrid, shiftMonth, total, type DayLog, type DayStat } from '../../core/progress/days.ts';
import { AWARDS, RANKS, rankOf, type AwardId, type AwardStats } from '../../core/progress/awards.ts';
import { MAX_FREEZES } from '../../core/progress/streak.ts';
import { ruleProgress, topicStats } from '../../core/progress/topics.ts';
import { forecast, type Card } from '../../core/srs/fsrs.ts';
import type { AnswerEvent } from '../../core/srs/session.ts';
import { isWordCard, STATUSES, statusOf, type WordStatus } from '../../core/srs/status.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { eventsAll, srsAll } from '../state/db.ts';
import { awardStats, useProgress, type Progress } from '../state/progress.ts';
import { AwardBadge, AwardName, awardNumber, RankBadge } from '../ui/Badges.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Modal } from '../ui/components.tsx';
import { Forecast } from '../ui/Forecast.tsx';
import { Icon } from '../ui/Icons.tsx';
import { StatusBar } from '../ui/StatusBar.tsx';

/** Правил в курсе и справочнике. */
const RULES = 202;
const color = (c: string) => ({ '--c': c }) as CSSProperties;
/** Дни недели двумя буквами — сокращения, а не слова; полные названия читает экранный диктор. */
const WEEK = { be: ['пн', 'аў', 'ср', 'чц', 'пт', 'сб', 'нд'], ru: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'] } as const;
const weekday = (key: string) => (new Date(`${key}T12:00`).getDay() + 6) % 7;

function Head({ icon, c, k, side }: { icon: ReactNode; c: string; k: string; side?: ReactNode }) {
  return (
    <div className="row prof-h">
      <div className="icon-head" style={color(c)}>
        <span className="ih">{icon}</span>
        <h2>
          <T k={k} />
        </h2>
      </div>
      {side}
    </div>
  );
}

/** Минуты: до часа — «35 хвілінаў», дальше — часы и минуты двумя строками. */
function Time({ min }: { min: number }) {
  const h = Math.floor(min / 60);
  return (
    <>
      {h > 0 && (
        <span className="pt-time">
          <TPlural base="hours" n={h} />
        </span>
      )}
      {(h === 0 || min % 60 > 0) && (
        <span className={h ? 'pt-sub' : 'pt-time'}>
          <TPlural base="minutes" n={min % 60} />
        </span>
      )}
    </>
  );
}

function Tile({ icon, c, k, children, note }: { icon: ReactNode; c: string; k: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="card prof-tile" style={color(c)}>
      <span className="pt-i">{icon}</span>
      <span className="pt-l">
        <T k={k} />
      </span>
      <b>{children}</b>
      {note && <small>{note}</small>}
    </div>
  );
}

/** Подробности дня: «5 снежня: 12 хвілінаў · 35 адказаў · 90 % правільных». */
function DayLine({ date, day }: { date: string; day: DayStat | undefined }) {
  const n = day?.n ?? 0;
  return (
    <p className="cal-day" role="status">
      <b>
        {Number(date.slice(8))} <T k={`monthOf.${Number(date.slice(5, 7))}`} />
      </b>
      <span>
        {day?.frozen ? (
          <T k="cal.frozen" />
        ) : !isActive(day) ? (
          <T k="cal.none" />
        ) : (
          <>
            {day!.min ? (
              <>
                <TPlural base="minutes" n={day!.min} /> ·{' '}
              </>
            ) : null}
            <TPlural base="answers" n={n} />
            {n > 0 && (
              <>
                {' '}
                · <T k="cal.right" params={{ n: Math.round(((day!.ok ?? 0) / n) * 100) }} />
              </>
            )}
          </>
        )}
      </span>
    </p>
  );
}

function Calendar({ days, today, goal }: { days: DayLog; today: string; goal: number }) {
  const { t, plural, lang } = useT();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [sel, setSel] = useState(today);
  const first = Object.keys(days).sort()[0]?.slice(0, 7) ?? month;
  const step = (n: number) => {
    const m = shiftMonth(month, n);
    setMonth(m);
    setSel(m === today.slice(0, 7) ? today : `${m}-01`);
  };
  const about = (key: string, d: DayStat | undefined) =>
    `${Number(key.slice(8))} ${t(`monthOf.${Number(key.slice(5, 7))}`)}: ${d?.frozen ? t('cal.frozen') : isActive(d) ? (d!.min ? plural('minutes', d!.min) : plural('answers', d!.n ?? 0)) : t('cal.none')}`;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="cal-head">
        <button type="button" className="btn btn-ghost icon-btn" aria-label={t('cal.prev')} disabled={month <= first} onClick={() => step(-1)}>
          ‹
        </button>
        <b aria-live="polite">
          <T k={`month.${Number(month.slice(5))}`} /> {month.slice(0, 4)}
        </b>
        <button type="button" className="btn btn-ghost icon-btn" aria-label={t('cal.next')} disabled={month >= today.slice(0, 7)} onClick={() => step(1)}>
          ›
        </button>
      </div>
      <div className="cal" key={month}>
        {WEEK[lang].map((w, i) => (
          <span key={w} className="cal-w" title={t(`day.${i + 1}`)}>
            {w}
          </span>
        ))}
        {monthGrid(month)
          .flat()
          .map((key, i) =>
            key === null ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                type="button"
                className={`cal-c h${heat(days[key], goal)}${days[key]?.frozen ? ' frozen' : ''}${key === today ? ' today' : ''}`}
                aria-label={about(key, days[key])}
                aria-pressed={sel === key}
                disabled={key > today}
                onClick={() => setSel(key)}
              >
                {days[key]?.frozen ? <Icon.snow /> : Number(key.slice(8))}
              </button>
            ),
          )}
      </div>
      <DayLine date={sel} day={days[sel]} />
      <div className="cal-legend">
        <span>
          <T k="cal.less" />
        </span>
        {[1, 2, 3, 4].map((h) => (
          <i key={h} className={`cal-c h${h}`} />
        ))}
        <span>
          <T k="cal.more" />
        </span>
        <span className="cal-ice">
          <i className="cal-c frozen">
            <Icon.snow />
          </i>
          <T k="cal.frozenShort" />
        </span>
      </div>
    </div>
  );
}

/** Минуты за семь дней: столбики и пунктир цели. */
function Week({ days, today, goal }: { days: DayLog; today: string; goal: number }) {
  const { t, plural, lang } = useT();
  const list = lastDays(days, 7, today).map(({ key, day }) => ({ key, min: day.min ?? 0 }));
  const max = Math.max(goal * 1.25, ...list.map((d) => d.min));
  const sum = list.reduce((s, d) => s + d.min, 0);
  return (
    <>
      <div className="week" role="img" aria-label={list.map((d) => `${t(`day.${weekday(d.key) + 1}`)}: ${plural('minutes', d.min)}`).join(', ')}>
        <span className="week-goal" style={{ bottom: `${(goal / max) * 100}%` }} />
        {list.map((d) => (
          <span key={d.key} className={`week-col${d.key === today ? ' today' : ''}`} title={plural('minutes', d.min)}>
            {d.min > 0 && (
              <i className={d.min >= goal ? 'full' : ''} style={{ height: `${Math.max(3, (d.min / max) * 100)}%` }}>
                <b>{d.min}</b>
              </i>
            )}
          </span>
        ))}
      </div>
      <div className="week-days" aria-hidden="true">
        {list.map((d) => (
          <span key={d.key} className={d.key === today ? 'today' : ''}>
            {WEEK[lang][weekday(d.key)]}
          </span>
        ))}
      </div>
      <p className="muted week-sum">
        <T k="week.sum" /> <TPlural base="minutes" n={sum} />
      </p>
    </>
  );
}

function Topics({ events }: { events: AnswerEvent[] }) {
  const { t } = useT();
  const list = useMemo(() => topicStats(events).sort((a, b) => a.acc - b.acc), [events]);
  const [all, setAll] = useState(false);
  if (!list.length) {
    return (
      <p className="muted" style={{ margin: 0 }}>
        <T k="profile.topicsNone" />
      </p>
    );
  }
  return (
    <>
      <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
        <T k="profile.topicsHint" />
      </p>
      <div className="topics">
        {(all ? list : list.slice(0, 6)).map((x) => (
          <a key={x.id} href={`#/practice/topic-${x.id}`} className="topic" aria-label={`${t(`topic.${x.id}`)}: ${x.acc}%`}>
            <span>
              <T k={`topic.${x.id}`} />
            </span>
            <span className="topic-bar">
              <i style={{ width: `${Math.max(2, x.acc)}%` }} />
            </span>
            <b>{x.acc}%</b>
          </a>
        ))}
      </div>
      {list.length > 6 && (
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setAll(!all)}>
          <T k={all ? 'profile.topicsLess' : 'profile.topicsAll'} />
        </button>
      )}
    </>
  );
}

function AwardGrid({ log, stats }: { log: Progress['awards']; stats: AwardStats }) {
  const { t } = useT();
  const [open, setOpen] = useState<AwardId | null>(null);
  const view = (id: AwardId) => {
    const { steps } = AWARDS.find((a) => a.id === id)!;
    const level = log[id]?.length ?? 0;
    const next = steps[level] ?? null;
    return { steps, level, next, value: Math.min(stats[id], next ?? Infinity) };
  };
  const dots = (id: AwardId) => {
    const { steps, level } = view(id);
    return (
      <span className="aw-dots" role="img" aria-label={t('award.level', { n: level, m: steps.length })}>
        {steps.map((_, i) => (
          <i key={i} className={i < level ? 'on' : ''} />
        ))}
      </span>
    );
  };
  const cur = open ? view(open) : null;
  return (
    <>
      <div className="awards">
        {AWARDS.map(({ id }) => {
          const v = view(id);
          return (
            <button key={id} type="button" className="award" onClick={() => setOpen(id)}>
              <AwardBadge id={id} level={v.level} />
              <b>
                <AwardName id={id} />
              </b>
              {dots(id)}
              <small>{v.next === null ? <T k="award.max" /> : `${awardNumber(id, v.value)} / ${awardNumber(id, v.next)}`}</small>
            </button>
          );
        })}
      </div>
      <Modal open={!!open} onClose={() => setOpen(null)} label={open ? t(`award.${open}`) : ''}>
        {open && cur && (
          <div className="stack aw-more">
            <AwardBadge id={open} level={cur.level} size={132} />
            <h2>
              <AwardName id={open} />
            </h2>
            {dots(open)}
            <ul>
              {cur.steps.map((s, i) => (
                <li key={s} className={i < cur.level ? 'on' : ''}>
                  <span className="ms-dot" aria-hidden="true">
                    {i < cur.level ? <Icon.check /> : <Icon.lock />}
                  </span>
                  <span>
                    <T k={`award.${open}.goal`} params={{ n: awardNumber(open, s) }} />
                  </span>
                  {i < cur.level && <small className="muted">{log[open]![i]!.split('-').reverse().join('.')}</small>}
                  {i === cur.level && (
                    <small className="muted">
                      {awardNumber(open, cur.value)} / {awardNumber(open, s)}
                    </small>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(null)}>
              <T k="common.close" />
            </button>
          </div>
        )}
      </Modal>
    </>
  );
}

interface Stats {
  cards: Card[];
  events: AnswerEvent[];
  awards: AwardStats;
}

export function ProfileScreen() {
  const { t } = useT();
  const { data: p } = useProgress();
  const [s, setS] = useState<Stats | null>(null);
  const [ask, setAsk] = useState<'freeze' | 'ranks' | null>(null);
  useEffect(() => {
    if (!p) return;
    let alive = true;
    void Promise.all([srsAll(), eventsAll(), awardStats(p.days, p.profile)]).then(([cards, events, awards]) => alive && setS({ cards, events, awards }));
    return () => {
      alive = false;
    };
  }, [p]);
  const rules = useMemo(() => (s ? ruleProgress(s.events) : { known: [], learning: [] }), [s]);
  if (!p || !s) return <div className="prof-wait" aria-busy="true" />;
  const { profile, days, today, streak } = p;
  const rank = rankOf(profile.xp);
  const words = s.cards.filter((c) => isWordCard(c.id));
  const counts = Object.fromEntries(STATUSES.map((x) => [x, 0])) as Record<WordStatus, number>;
  for (const c of words) counts[statusOf(c)]++;
  const got = AWARDS.reduce((n, a) => n + (p.awards[a.id]?.length ?? 0), 0);
  const allSteps = AWARDS.reduce((n, a) => n + a.steps.length, 0);
  return (
    <div className="stack profile">
      <section className="card prof-head">
        <button type="button" className="prof-rank" onClick={() => setAsk('ranks')} aria-label={t('rank.all')} title={t('rank.all')}>
          <RankBadge id={rank.id} size={104} />
        </button>
        <div className="prof-who">
          <h1>
            <T k={`rank.${rank.id}`} />
          </h1>
          <p className="prof-xp">
            <Icon.star /> <b>{profile.xp}</b>{' '}
            <span>
              <TPlural base="points" n={profile.xp} />
            </span>
          </p>
          <span className="prof-bar" role="progressbar" aria-valuemin={rank.from} aria-valuemax={rank.to ?? profile.xp} aria-valuenow={profile.xp} aria-label={t('profile.xp')}>
            <i style={{ width: `${rank.to ? Math.max(3, Math.round(((profile.xp - rank.from) / (rank.to - rank.from)) * 100)) : 100}%` }} />
          </span>
          <small className="muted">{rank.to ? <T k="rank.next" params={{ n: rank.to - profile.xp }} /> : <T k="rank.top" />}</small>
        </div>
        <Busel mood={streak.state === 'done' ? 'celebrate' : 'happy'} size={96} />
      </section>

      <div className="prof-tiles">
        <Tile
          icon={<Icon.fire />}
          c="#e0661a"
          k="profile.streak"
          note={
            <>
              <T k="profile.best" params={{ n: profile.bestStreak }} />
              <button type="button" className="ice-btn" onClick={() => setAsk('freeze')} aria-label={`${t('profile.freezes', { n: profile.freezes })}. ${t('common.details')}`}>
                <Icon.snow /> {profile.freezes}
              </button>
            </>
          }
        >
          {streak.n}
        </Tile>
        <Tile icon={<Icon.clock />} c="#b9820a" k="profile.time" note={<TPlural base="activeDays" n={Object.values(days).filter(isActive).length} />}>
          <Time min={total(days, 'min')} />
        </Tile>
        <Tile icon={<Icon.dictionary />} c="var(--lv-B)" k="profile.wordsKnown" note={<T k="profile.wordsAll" params={{ n: words.length }} />}>
          {counts.known + counts.learned}
        </Tile>
        <Tile icon={<Icon.rules />} c="var(--lv-C)" k="profile.rulesKnown" note={<T k="profile.rulesWork" params={{ n: rules.learning.length }} />}>
          {rules.known.length} <span className="pt-of">/ {RULES}</span>
        </Tile>
      </div>

      <div className="grid2">
        <section className="card stack" style={{ gap: 12 }}>
          <Head icon={<Icon.calendar />} c="var(--ok)" k="profile.calendar" />
          <Calendar days={days} today={today.date} goal={today.goal} />
        </section>
        <section className="card stack" style={{ gap: 12 }}>
          <Head
            icon={<Icon.chart />}
            c="#b9820a"
            k="profile.week"
            side={
              <span className="chip goal-key">
                <T k="week.goal" params={{ n: today.goal }} />
              </span>
            }
          />
          <Week days={days} today={today.date} goal={today.goal} />
        </section>
      </div>

      <section className="card stack" style={{ gap: 12 }}>
        <Head icon={<Icon.target />} c="var(--brand)" k="profile.topics" />
        <Topics events={s.events} />
      </section>

      <div className="grid2">
        <section className="card stack" style={{ gap: 12 }}>
          <Head icon={<Icon.dictionary />} c="var(--lv-B)" k="profile.words" side={<span className="chip">{words.length}</span>} />
          <StatusBar counts={counts} />
          <a className="btn btn-secondary btn-small" href="#/study">
            <T k="nav.study" />
          </a>
        </section>
        <section className="card stack" style={{ gap: 12 }}>
          <Head icon={<Icon.review />} c="var(--lv-C)" k="profile.forecast" side={<span className="chip">{s.cards.length}</span>} />
          <Forecast data={forecast(s.cards, 7, Date.now())} />
        </section>
      </div>

      <section className="card stack" style={{ gap: 14 }}>
        <Head
          icon={<Icon.star />}
          c="var(--gold-2)"
          k="profile.awardsTitle"
          side={
            <span className="chip">
              {got} / {allSteps}
            </span>
          }
        />
        <AwardGrid log={p.awards} stats={s.awards} />
      </section>

      <Modal open={!!ask} onClose={() => setAsk(null)} label={t(ask === 'ranks' ? 'rank.all' : 'freeze.title')}>
        {ask === 'freeze' && (
          <div className="stack aw-more">
            <span className="ice-big">
              <Icon.snow />
            </span>
            <h2>
              <T k="freeze.title" />
            </h2>
            <p>
              <T k="profile.freezeAbout" />
            </p>
            <p className="muted">
              <T k="freeze.have" params={{ n: profile.freezes, m: MAX_FREEZES }} />
            </p>
          </div>
        )}
        {ask === 'ranks' && (
          <div className="stack aw-more">
            <h2>
              <T k="rank.all" />
            </h2>
            <ul className="ranks">
              {RANKS.map((r, i) => (
                <li key={r.id} className={i <= rank.i ? 'on' : ''} aria-current={i === rank.i ? 'true' : undefined}>
                  <RankBadge id={r.id} size={52} />
                  <span>
                    <T k={`rank.${r.id}`} />
                  </span>
                  <small className="muted">{r.xp}</small>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="button" className="btn btn-secondary btn-block" onClick={() => setAsk(null)}>
          <T k="common.close" />
        </button>
      </Modal>
    </div>
  );
}
