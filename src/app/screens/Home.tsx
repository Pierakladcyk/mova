/**
 * Главная: живая картинка с буслом и кнопкой следующего урока, план на сегодня и задания дня, слова дня, курс.
 * Курс — список разделов: раскрыт тот, где ученик сейчас, остальные открываются нажатием.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { CourseIndexEntry } from '../../core/course/types.ts';
import { sectionStars, starsFor } from '../../core/progress/awards.ts';
import { levelTestId } from '../../core/course/compose.ts';
import { levelReady } from '../../core/course/placement.ts';
import { currentLesson, loadIndex, reviewLessonId, useData } from '../data/course.ts';
import { useLearning, type Learning, type LessonMap } from '../state/learning.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { BeText } from '../ui/Word.tsx';
import { Be } from '../ui/Rich.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Icon } from '../ui/Icons.tsx';
import { calmDevice, isStill, useSettings } from '../state/settings.tsx';
import { EMPTY_PROFILE, type Profile } from '../state/profile.ts';
import { useProgress } from '../state/progress.ts';
import { Collapse } from '../ui/Collapse.tsx';
import { DayWord } from '../ui/DayWord.tsx';
import { Missions, PlanList } from '../ui/DayPlan.tsx';
import { SceneView } from '../ui/Scene.tsx';
import { dayPart } from '../../core/scene/look.ts';
import { textOpen } from './Reading.tsx';

const SHIFT = [0, -56, -84, -56, 0, 56, 84, 56];
const css = (v: Record<string, string>) => v as CSSProperties;
const levelColors = (lv: string) => css({ '--c1': `var(--lv-${lv})`, '--c2': `var(--lv-${lv}2)` });

interface Node {
  id: string;
  title: ReactNode;
  review: boolean;
}

function sectionNodes(s: CourseIndexEntry, lang: 'be' | 'ru'): Node[] {
  return [
    ...s.lessons.map((l) => ({ id: l.id, title: lang === 'ru' ? l.ru : <Be v={l.be} />, review: false })),
    { id: reviewLessonId(s.n), title: <T k="lesson.sectionReview" />, review: true },
  ];
}

/** Кольцо прогресса цели дня. */
function Ring({ pct, label }: { pct: number; label: ReactNode }) {
  const { t } = useT();
  const r = 38;
  const c = 2 * Math.PI * r;
  return (
    <div className={`ring${pct >= 100 ? ' full' : ''}`} role="progressbar" aria-label={t('settings.goal')} aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100}>
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="bg" cx="44" cy="44" r={r} />
        <circle className="fg" cx="44" cy="44" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, pct) / 100)} />
      </svg>
      <b>{label}</b>
    </div>
  );
}

/** Текст для чтения после раздела — по желанию, на прохождение раздела не влияет. */
function TextNode({ section, open, done, shift }: { section: CourseIndexEntry; open: boolean; done: boolean; shift: number }) {
  const { lang } = useT();
  const title = section.text!.title;
  const style = { transform: `translateX(calc(${shift}px * var(--sway, 1)))` };
  const inner = (
    <>
      <span className={`node-btn read${done ? ' done' : ''}`}>
        <span style={{ width: 30, height: 30, display: 'inline-flex' }}>{open ? <Icon.read /> : <Icon.lock />}</span>
      </span>
      <span className="node-label">
        <small className="node-skipped">
          <T k="read.title" />
        </small>
        {lang === 'ru' ? title.ru.t : <Be v={title.be} />}
      </span>
    </>
  );
  return open ? (
    <a className="node" style={style} href={`#/read/${section.n}`}>
      {inner}
    </a>
  ) : (
    <div className="node locked" style={style} aria-disabled="true">
      {inner}
    </div>
  );
}

/** Звёзды урока: те же, что в его итогах (Celebrate.tsx). */
function LessonStars({ best }: { best: number }) {
  const { t } = useT();
  const n = starsFor(best);
  return (
    <span className="node-stars" role="img" aria-label={t('home.stars', { n })}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''}>
          <Icon.star />
        </i>
      ))}
    </span>
  );
}

/** Звёзды за раздел: по самому слабому уроку. */
function SectionStars({ n }: { n: number }) {
  const { t } = useT();
  return (
    <span className="sb-stars" role="img" aria-label={t('home.stars', { n })} title={n < 3 ? t('home.starsHint') : t('home.stars', { n })}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''}>
          <Icon.star />
        </i>
      ))}
    </span>
  );
}

/** Какие разделы ученик раскрыл или закрыл сам: помнится, пока приложение открыто. */
const toggled = new Map<number, boolean>();

/** Раздел курса: баннер с прогрессом, по нажатию — дорожка уроков. */
function Section({ s, learning, profile, current, anyDone }: { s: CourseIndexEntry; learning: Learning | null; profile: Profile; current: string | null | undefined; anyDone: boolean }) {
  const { lang, t } = useT();
  const done: LessonMap = learning?.lessons ?? {};
  const nodes = sectionNodes(s, lang);
  const doneN = nodes.filter((n) => done[n.id]).length;
  const curIdx = nodes.findIndex((n) => n.id === current);
  const stars = sectionStars(nodes.map((n) => n.id), done);
  const [own, setOwn] = useState(() => toggled.get(s.n));
  const open = own ?? curIdx >= 0;
  const passed = profile.completedSections.includes(s.n);
  const kind = curIdx >= 0 ? ' now' : passed ? ' passed' : doneN ? '' : ' ahead';
  const box = `section-${s.n}`;
  return (
    <div className={`section-block${open ? ' open' : ''}`} style={levelColors(s.level)}>
      <button
        type="button"
        className={`section-banner${kind}`}
        aria-expanded={open}
        aria-controls={box}
        onClick={() => {
          toggled.set(s.n, !open);
          setOwn(!open);
        }}
      >
        <span className="sb-n">{passed ? <Icon.check /> : s.n}</span>
        <span className="sb-t">
          <b>{lang === 'ru' ? s.ru : <BeText text={s.be} />}</b>
          <small>
            <T k="home.lessonsDone" params={{ done: doneN, n: nodes.length }} />
          </small>
          {doneN > 0 && (
            <span className="sb-bar" aria-hidden="true">
              <i style={{ width: `${Math.round((doneN / nodes.length) * 100)}%` }} />
            </span>
          )}
        </span>
        {stars > 0 && <SectionStars n={stars} />}
        <span className="sb-arrow" aria-hidden="true">
          <Icon.down />
        </span>
      </button>
      <Collapse open={open} id={box}>
        <div className="sec-nodes">
          {curIdx >= 0 && (
            <a className="btn btn-ghost btn-small skip-section" href={`#/skip/${s.n}`}>
              <T k="skip.button" />
            </a>
          )}
          {nodes.map((n, i) => {
            const isDone = !!done[n.id];
            const skipped = !!done[n.id]?.skipped;
            const isCur = n.id === current;
            const can = isDone || isCur || (curIdx < 0 && passed);
            const shift = { transform: `translateX(calc(${SHIFT[i % SHIFT.length]}px * var(--sway, 1)))` };
            const icon = isDone ? <Icon.check /> : n.review ? <Icon.star /> : !can ? <Icon.lock /> : null;
            const inner = (
              <>
                {isCur && (
                  <span className="node-tip">
                    <T k={anyDone ? 'home.continue' : 'common.start'} />
                  </span>
                )}
                <span className={`node-btn${isDone ? ' done' : ''}${skipped ? ' skipped' : ''}${isCur ? ' current' : ''}`}>
                  {icon ? <span style={{ width: 30, height: 30, display: 'inline-flex' }}>{icon}</span> : i + 1}
                </span>
                {isCur && (
                  <span className="node-busel" aria-hidden="true">
                    <Busel mood="happy" size={46} />
                  </span>
                )}
                <span className="node-label">
                  {isDone && !skipped && <LessonStars best={done[n.id]!.best} />}
                  {n.title}
                  {skipped && (
                    <small className="node-skipped">
                      <T k="home.skipped" />
                    </small>
                  )}
                </span>
              </>
            );
            return can ? (
              <a key={n.id} className="node" style={shift} href={`#/lesson/${n.id}`} {...(isCur ? { id: NOW } : {})}>
                {inner}
              </a>
            ) : (
              <div key={n.id} className="node locked" style={shift} aria-disabled="true" title={t('home.locked')}>
                {inner}
              </div>
            );
          })}
          {s.text && <TextNode section={s} open={textOpen(s, profile)} done={!!learning?.texts[s.text.id]} shift={SHIFT[nodes.length % SHIFT.length]!} />}
        </div>
      </Collapse>
    </div>
  );
}

/** Узел следующего урока — к нему ведёт плавающая кнопка. */
const NOW = 'now';

/** Кнопка «К моему уроку»: появляется, когда листают курс, а следующий урок ушёл с экрана. */
function ToCurrent() {
  const [side, setSide] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    const on = () => {
      const node = document.getElementById(NOW);
      const path = node?.closest('.path');
      if (!node || !path || path.getBoundingClientRect().top > window.innerHeight / 2) return setSide(null);
      const r = node.getBoundingClientRect();
      setSide(r.bottom < 80 ? 'up' : r.top > window.innerHeight - 100 ? 'down' : null);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  if (!side) return null;
  return (
    <button type="button" className={`to-now ${side}`} onClick={() => document.getElementById(NOW)?.scrollIntoView({ block: 'center', behavior: isStill() ? 'auto' : 'smooth' })}>
      <Icon.down />
      <T k="home.toCurrent" />
    </button>
  );
}

/** На устройстве анимации выключены: один раз предлагаем включить их в приложении. */
function MotionCard() {
  const { settings, update } = useSettings();
  if (settings.motion !== 'system' || settings.motionAsked || !calmDevice().matches) return null;
  return (
    <section className="card motion-card">
      <Busel mood="think" size={64} />
      <div>
        <h2>
          <T k="motion.title" />
        </h2>
        <p className="muted">
          <T k="motion.text" />
        </p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => update({ motion: 'on', motionAsked: true })}>
            <T k="motion.on" />
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => update({ motionAsked: true })}>
            <T k="motion.no" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const { lang, t } = useT();
  const { settings } = useSettings();
  const { data: pr } = useProgress();
  const { data: index } = useData(loadIndex, []);
  const { data: learning } = useLearning();
  const profile = pr?.profile ?? EMPTY_PROFILE;
  const streak = pr?.streak ?? { n: 0, state: 'none', use: 0 };
  const day = pr?.days[pr.today.date];
  const minutesToday = day?.min ?? 0;
  const goal = settings.goalMinutes;
  const pct = Math.min(100, Math.round((minutesToday / goal) * 100));
  const done = learning?.lessons ?? {};
  const sections = index?.sections ?? [];
  const current = currentLesson(sections, done, profile.completedSections);
  const lessonHref = current ? `#/lesson/${current}` : '#/review';
  const anyDone = Object.keys(done).length > 0;
  // всё пройдено или засчитано: дальше — повторение
  const courseDone = !current && sections.length > 0 && sections.every((s) => s.ready && profile.completedSections.includes(s.n));
  const currentTitle = (() => {
    if (!current) return null;
    if (/^[ABC]-T$/.test(current)) return <T k="test.title" params={{ lv: current[0]! }} />;
    const s = sections.find((x) => x.n === Number(current.split('-')[0]));
    const l = s?.lessons.find((x) => x.id === current);
    if (!l) return <T k="lesson.sectionReview" />;
    return lang === 'ru' ? l.ru : <Be v={l.be} />;
  })();

  return (
    <div className="stack">
      <section className="card hero-banner scene-banner">
        <SceneView {...(settings.scene === 'auto' ? {} : { season: settings.scene })} />
        <div className="scene-text">
          <h1>
            <T k={`home.greet.${dayPart(new Date().getHours())}`} />
          </h1>
          {currentTitle && (
            <p className="hero-sub">
              <T k={anyDone ? 'home.continueTo' : 'home.startWith'} /> {currentTitle}
            </p>
          )}
          {courseDone && (
            <p className="hero-sub">
              <T k="home.courseDone" />
            </p>
          )}
          {streak.state === 'frozen' && (
            <p className="hero-sub">
              <T k="home.frozen" />
            </p>
          )}
          <div className="row" style={{ gap: 8 }}>
            <span className="chip">
              <span className="flame">
                <Icon.fire />
              </span>
              <TPlural base="home.streak" n={streak.n} />
            </span>
            <a className="chip" href="#/profile" title={t('profile.freezes', { n: profile.freezes })} aria-label={t('profile.freezes', { n: profile.freezes })}>
              <span style={{ width: 16, height: 16, display: 'inline-flex' }}>
                <Icon.snow />
              </span>
              {profile.freezes}
            </a>
            <span className="chip">
              <span style={{ width: 16, height: 16, display: 'inline-flex', color: 'var(--gold)' }}>
                <Icon.star />
              </span>
              {profile.xp}
            </span>
          </div>
        </div>
        <div className="scene-ground">
          <Busel mood={streak.n > 0 ? 'happy' : 'calm'} size={96} />
          {current && (
            <a className="btn hero-cta" href={`#/lesson/${current}`}>
              <T k={anyDone ? 'home.continue' : 'common.start'} />
            </a>
          )}
          {courseDone && (
            <a className="btn hero-cta" href="#/review">
              <T k="review.title" />
            </a>
          )}
        </div>
      </section>
      <MotionCard />

      <div className="grid2">
        <section className="card today-card">
          <div className="goal">
            <Ring pct={pct} label={`${pct}%`} />
            <div>
              <h2 style={{ marginBottom: 4 }}>
                <T k="home.plan" />
              </h2>
              <p className="muted" style={{ margin: 0 }}>
                <T k="home.goalProgress" params={{ done: minutesToday, goal }} /> <TPlural base="min" n={goal} />
              </p>
            </div>
          </div>
          {pr && <PlanList today={pr.today} day={day} lessonHref={lessonHref} lessonName={currentTitle} />}
        </section>
        {pr && <Missions today={pr.today} day={day} lessonHref={lessonHref} />}
      </div>
      <DayWord />

      <h2 style={{ marginTop: 8 }}>
        <T k="home.course" />
      </h2>
      <div className="path">
        {(['A', 'B', 'C'] as const).map((lv) => (
          <div key={lv} style={{ display: 'contents' }}>
            <div className="level-title">
              {lv} · <T k={`home.level.${lv}`} />
            </div>
            {sections
              .filter((s) => s.level === lv)
              .map((s) => {
                if (!s.ready) {
                  return (
                    <div key={s.n} className="section-soon" aria-disabled="true">
                      <span className="section-n">{s.n}</span>
                      <span className="node-label">{lang === 'ru' ? s.ru : <BeText text={s.be} />}</span>
                      <span className="chip">
                        <T k="home.soon" />
                      </span>
                    </div>
                  );
                }
                return <Section key={s.n} s={s} learning={learning} profile={profile} current={current} anyDone={anyDone} />;
              })}
            {levelReady(sections, lv) &&
              (() => {
                const id = levelTestId(lv);
                const isDone = !!done[id];
                const isCur = id === current;
                const inner = (
                  <>
                    {isCur && (
                      <span className="node-tip">
                        <T k="common.start" />
                      </span>
                    )}
                    <span className={`node-btn test${isDone ? ' done' : ''}${isCur ? ' current' : ''}`}>
                      <span style={{ width: 34, height: 34, display: 'inline-flex' }}>{isDone ? <Icon.check /> : isCur ? <Icon.star /> : <Icon.lock />}</span>
                    </span>
                    <span className="node-label">
                      <T k="test.title" params={{ lv }} />
                    </span>
                  </>
                );
                return (
                  <div className="section-block level-test" style={levelColors(lv)}>
                    {isDone || isCur ? (
                      <a className="node" href={`#/lesson/${id}`} {...(isCur ? { id: NOW } : {})}>
                        {inner}
                      </a>
                    ) : (
                      <div className="node locked" aria-disabled="true">
                        {inner}
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        ))}
      </div>
      <ToCurrent />
    </div>
  );
}
