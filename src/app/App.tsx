/** Корень приложения: настройки → знакомство (первый запуск) → экраны по маршруту. */
import { useEffect, useRef, type ReactElement } from 'react';
import { useT } from './i18n/i18n.tsx';
import { SettingsProvider, useSettings } from './state/settings.tsx';
import { useRoute } from './router.ts';
import { Layout } from './ui/Layout.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { Home } from './screens/Home.tsx';
import { Lesson } from './screens/Lesson.tsx';
import { Placement } from './screens/Placement.tsx';
import { Practice } from './screens/Practice.tsx';
import { Reading, ReadingList } from './screens/Reading.tsx';
import { Review } from './screens/Review.tsx';
import { Rules } from './screens/Rules.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { SkipSection } from './screens/SkipSection.tsx';
import { Dictionary } from './screens/Dictionary.tsx';
import { WordCard } from './screens/WordCard.tsx';
import { ProfileScreen } from './screens/Profile.tsx';
import { Study } from './screens/Study.tsx';
import { StudyRun } from './screens/StudyRun.tsx';
import { RewardLayer } from './ui/Rewards.tsx';
import { TapHint } from './ui/TapHint.tsx';
import { focusScreen } from './ui/focus.ts';
import { useReminder } from './state/reminder.ts';

/** Раздел в заголовке вкладки и окна; на Галоўнай, в уроках и тестах — просто название приложения. */
const TITLE: Record<string, string> = {
  review: 'nav.review',
  practice: 'nav.review',
  dictionary: 'nav.dictionary',
  word: 'nav.dictionary',
  study: 'nav.study',
  cards: 'nav.study',
  rules: 'nav.rules',
  read: 'read.title',
  profile: 'nav.profile',
  settings: 'nav.settings',
};

function Screens() {
  const { settings, ready } = useSettings();
  useReminder();
  const route = useRoute();
  const { t } = useT();
  const part = TITLE[route.name];
  const title = part ? `${t('app.name')} · ${t(part)}` : t('app.name');
  useEffect(() => {
    document.title = title;
  }, [title]);
  const path = `${route.name}/${route.param ?? ''}`;
  const seen = useRef(path);
  useEffect(() => {
    if (seen.current === path) return;
    seen.current = path;
    focusScreen();
  }, [path]);
  if (!ready) return null;
  if (!settings.onboarded) {
    return (
      <Layout current="onboarding" bare>
        <Onboarding />
      </Layout>
    );
  }
  // уроки и занятия — во весь экран, без меню
  if (route.name === 'lesson') {
    const id = route.param ?? '1-1';
    return (
      <Layout current="lesson" bare>
        <Lesson key={id} id={id} />
      </Layout>
    );
  }
  if (route.name === 'placement') {
    return (
      <Layout current="placement" bare>
        <Placement />
      </Layout>
    );
  }
  if (route.name === 'skip') {
    const n = Number(route.param) || 1;
    return (
      <Layout current="skip" bare>
        <SkipSection key={n} n={n} />
      </Layout>
    );
  }
  if (route.name === 'practice') {
    const mode = route.param ?? 'due';
    return (
      <Layout current="review" bare>
        <Practice key={mode} mode={mode} />
      </Layout>
    );
  }
  if (route.name === 'read' && route.param) {
    const n = Number(route.param);
    return (
      <Layout current="lesson" bare>
        <Reading key={n} section={n} />
      </Layout>
    );
  }
  if (route.name === 'cards') {
    const deck = route.param ?? 'today';
    return (
      <Layout current="study" bare>
        <StudyRun key={deck} deck={deck} />
      </Layout>
    );
  }
  if (route.name === 'word' && route.param) {
    return (
      <Layout current="dictionary">
        <WordCard key={route.param} id={route.param} />
      </Layout>
    );
  }
  const screens: Record<string, ReactElement> = {
    home: <Home />,
    review: <Review />,
    read: <ReadingList />,
    dictionary: <Dictionary />,
    study: <Study deck={route.param} />,
    rules: <Rules group={route.param} />,
    profile: <ProfileScreen />,
    settings: <SettingsScreen />,
  };
  const name = route.name in screens ? route.name : 'home';
  return <Layout current={name}>{screens[name]}</Layout>;
}

export function App() {
  return (
    <SettingsProvider>
      <Screens />
      <TapHint />
      <RewardLayer />
    </SettingsProvider>
  );
}
